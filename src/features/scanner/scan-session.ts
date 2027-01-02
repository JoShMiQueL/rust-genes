import {
  isSupportedChestKind,
  GENE_BAND_OCR_SCALE,
  initialScanStabilityState,
  locateGeneBandCrop,
  locateQuantityCrop,
  observeScanReading,
  parseScanText,
  QUANTITY_OCR_SCALE,
  SCAN_STABILITY_TICKS,
  type FrameStructure,
  type PixelFrame,
  type PixelRect,
  type ScanEvent,
  type ScanReading,
} from './model'
import { cropPixelFrame, resizeRgbaBilinear } from './ocr/preprocessing'

// Minimal OCR surface the scan pump needs. ScannerOcrClient satisfies it
// structurally; tests inject fakes.
export interface ScanOcrEngine {
  recognize(
    frame: PixelFrame,
    crop: PixelRect,
  ): Promise<{ readonly text: string }>
}

export interface ScanSessionState {
  readonly reading: ScanReading | null
  readonly pendingKey: string | null
  readonly pendingCount: number
  readonly requiredTicks: number
  readonly acceptedKeys: ReadonlySet<string>
  readonly events: readonly ScanEvent[]
  readonly lastGeneText: string | null
  readonly lastQuantityText: string | null
  readonly ocrBusy: boolean
  readonly scanError: string | null
}

export const initialScanSessionState: ScanSessionState = {
  reading: null,
  pendingKey: null,
  pendingCount: 0,
  requiredTicks: SCAN_STABILITY_TICKS,
  acceptedKeys: new Set<string>(),
  events: [],
  lastGeneText: null,
  lastQuantityText: null,
  ocrBusy: false,
  scanError: null,
}

type Listener = (state: ScanSessionState) => void

// Minimum structural lattice confidence required before a grid may START an
// OCR cycle. This gate applies to OCR initiation only: once a validated
// reading exists, subsequent structural ticks feed the stability machine
// without re-checking confidence, because the reading already originated
// from a gated OCR cycle and the lattice-evidence rejection is the primary
// defense against false geometry.
// Data-backed choice: all 29 local verified training
// captures measure 0.99-1.0, while the fabricated-lattice false positive
// class (vertical-only structure, no horizontal evidence) measured ~0.015.
// 0.4 sits far above the false-positive band and far below every observed
// real capture; lattice-evidence rejection in detectChestGrid remains the
// primary defense and this gate is defense in depth against weak partial
// detections. Configurable for tests.
export const SCAN_MIN_GRID_CONFIDENCE = 0.4

export interface ScanSessionOptions {
  readonly ocr: ScanOcrEngine
  readonly onEvent?: (event: ScanEvent) => void
  readonly minGridConfidence?: number
}

interface ReadingProvenance {
  readonly row: number
  readonly col: number
  // Continuous-sighting epoch in which the OCR evidence for this reading
  // was produced. A reading whose epoch differs from the current sighting
  // epoch is stale: inventory contents may have changed during the
  // interruption, so it must never feed stability, acceptance, duplicate
  // events or the validated scan state again.
  readonly epoch: number
}

// Scan-session orchestration: connects structural scanning, the OCR worker,
// the parsers and the stability/dedup state machine into one reading pump.
//
// Invariants:
// - At most one OCR cycle (gene band, then quantity) is in flight. Structure
//   ticks are never blocked by OCR; ticks that arrive mid-cycle skip starting
//   a new one and there is no queue.
// - OCR results are validated on return: they are discarded when the scan
//   session was reset, the capture generation changed through a source
//   start/stop/loss/switch, or the continuous sighting of the selected cell
//   was interrupted since the request was issued. Interruption is tracked
//   with a sighting epoch that increments on every visibility transition
//   (cell lost, cell moved, grid lost, explicit source-loss observation,
//   sighting resumed), so a result is discarded even when the same row/col
//   is visible again by the time OCR resolves: the captured frame may no
//   longer correspond to the current inventory contents.
// - Completed readings are bound to the sighting epoch in which their OCR
//   evidence was produced. Once the sighting is interrupted, the reading is
//   permanently stale: it never feeds stability, acceptance, duplicate
//   events or the exposed current reading again, even when the same row/col
//   returns. Only a fresh OCR cycle inside the new sighting can validate.
// - Blank gene bands (no "Genetics" label, no parseable genes) clear the
//   current reading so the stability machine resets instead of dragging the
//   previous plant along.
//
// Stability semantics: the SCAN_STABILITY_TICKS (3-tick) stability machine
// confirms the continuous structural presence of the latest validated
// reading at the same cell. It is NOT three independent OCR recognitions:
// after one OCR cycle writes the reading, subsequent structural ticks feed
// that same reading into the machine. This is intentional for M4.4 — the
// lattice-evidence rejection and the confidence gate are the defenses
// against false geometry, not repeated inference.
export class ScanSession {
  private state: ScanSessionState = initialScanSessionState
  private readonly listeners = new Set<Listener>()
  private readonly ocr: ScanOcrEngine
  private readonly onEvent: ((event: ScanEvent) => void) | undefined
  private readonly minGridConfidence: number
  private stability = initialScanStabilityState()
  private generation = 0
  private lastCaptureGeneration: number | null = null
  private ocrCycleActive = false
  private reading: ScanReading | null = null
  private readingProvenance: ReadingProvenance | null = null
  private cellProvenance: {
    readonly row: number
    readonly col: number
  } | null = null
  private sightingEpoch = 0
  private sightingKey: string | null = null
  private readonly idleResolvers: (() => void)[] = []
  private disposed = false

  constructor(options: ScanSessionOptions) {
    this.ocr = options.ocr
    this.onEvent = options.onEvent
    this.minGridConfidence =
      options.minGridConfidence ?? SCAN_MIN_GRID_CONFIDENCE
  }

  getState(): ScanSessionState {
    return this.state
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    listener(this.state)
    return () => {
      this.listeners.delete(listener)
    }
  }

  observeFrame(
    frame: PixelFrame | null,
    structure: FrameStructure | null,
    captureGeneration = 0,
  ): void {
    if (this.disposed) return
    if (this.lastCaptureGeneration !== captureGeneration) {
      const first = this.lastCaptureGeneration === null
      this.lastCaptureGeneration = captureGeneration
      if (!first) this.invalidateCapture()
    }

    const cell = structure?.selectedCell ?? null
    // Continuous-sighting versioning: any visibility transition of the
    // selected cell (appearing, moving, disappearing, or the grid being
    // lost) bumps the epoch, so an OCR cycle started in an earlier sighting
    // can never validate against a later one, even at the same row/col.
    const sightingKey =
      structure !== null && structure.grid !== null && cell !== null
        ? `${cell.row},${cell.col}`
        : null
    if (sightingKey !== this.sightingKey) {
      this.sightingEpoch += 1
      this.sightingKey = sightingKey
    }
    this.cellProvenance =
      cell === null ? null : { row: cell.row, col: cell.col }
    const validReading = this.validatedReading(cell)
    const outcome = observeScanReading(this.stability, validReading)
    this.stability = outcome.state
    if (outcome.event !== null) {
      this.setState({
        ...this.derivedState(),
        events: [...this.state.events, outcome.event],
      })
      this.onEvent?.(outcome.event)
    } else {
      this.setState(this.derivedState())
    }

    if (
      !this.ocrCycleActive &&
      frame !== null &&
      structure !== null &&
      structure.grid !== null &&
      // Unknown/unsupported lattices never start OCR: their row count is
      // outside the game container catalog, so crop geometry and reading
      // semantics are undefined for them even when the lattice itself is
      // confidently measured.
      isSupportedChestKind(structure.grid.kind) &&
      structure.grid.confidence >= this.minGridConfidence &&
      cell !== null
    ) {
      this.startOcrCycle(frame, cell.row, cell.col, this.sightingEpoch, {
        bounds: cell.bounds,
        occupied: cell.occupancy.occupied,
      })
    }
  }

  // Full session reset: clears pending stability, accepted keys and scan
  // events, and invalidates any in-flight OCR. acceptedKeys are
  // session-scoped by design: after a reset the same plant can be accepted
  // again, because the user explicitly started a new scanning session.
  reset(): void {
    this.generation += 1
    this.stability = initialScanStabilityState()
    this.reading = null
    this.readingProvenance = null
    this.setState({
      ...initialScanSessionState,
      ocrBusy: this.ocrCycleActive,
    })
  }

  dispose(): void {
    this.disposed = true
    this.generation += 1
    this.listeners.clear()
    this.idleResolvers.length = 0
  }

  whenIdle(): Promise<void> {
    if (!this.ocrCycleActive) return Promise.resolve()
    return new Promise((resolve) => {
      this.idleResolvers.push(resolve)
    })
  }

  // Capture lifecycle changes (start, stop, source loss and source switch)
  // invalidate in-flight OCR and reset pending stability, but accepted keys
  // and events survive: they are the user's session haul, not a property of
  // one capture source.
  private invalidateCapture(): void {
    this.generation += 1
    this.reading = null
    this.readingProvenance = null
    this.stability = {
      ...this.stability,
      pendingKey: null,
      pendingCount: 0,
    }
  }

  private validatedReading(
    cell: { readonly row: number; readonly col: number } | null,
  ): ScanReading | null {
    if (this.reading === null || this.readingProvenance === null) return null
    if (cell === null) return null
    if (
      cell.row !== this.readingProvenance.row ||
      cell.col !== this.readingProvenance.col
    ) {
      return null
    }
    // Freshness invariant: the reading is only valid inside the continuous
    // sighting in which its OCR evidence was produced. Any interruption
    // (deselect, move, grid loss, source loss) bumps the sighting epoch and
    // permanently retires the reading, even when the same row/col returns.
    if (this.readingProvenance.epoch !== this.sightingEpoch) return null
    return this.reading
  }

  private startOcrCycle(
    frame: PixelFrame,
    row: number,
    col: number,
    sightingEpoch: number,
    cell: {
      readonly bounds: PixelRect
      readonly occupied: boolean
    },
  ): void {
    const generation = this.generation
    this.ocrCycleActive = true
    this.setState({ ...this.derivedState(), ocrBusy: true })
    void this.runOcrCycle(
      frame,
      row,
      col,
      cell,
      generation,
      sightingEpoch,
    ).finally(() => {
      this.ocrCycleActive = false
      if (!this.disposed) {
        this.setState({ ...this.derivedState(), ocrBusy: false })
      }
      const resolvers = this.idleResolvers.splice(0)
      for (const resolve of resolvers) resolve()
    })
  }

  private async runOcrCycle(
    frame: PixelFrame,
    row: number,
    col: number,
    cell: {
      readonly bounds: PixelRect
      readonly occupied: boolean
    },
    generation: number,
    sightingEpoch: number,
  ): Promise<void> {
    const stillCurrent = (): boolean => {
      if (this.disposed || this.generation !== generation) return false
      if (this.sightingEpoch !== sightingEpoch) return false
      const provenance = this.cellProvenance
      return (
        provenance !== null && provenance.row === row && provenance.col === col
      )
    }

    let geneText: string
    try {
      const geneFrame = upscaleCrop(
        frame,
        locateGeneBandCrop(frame.width, frame.height),
        GENE_BAND_OCR_SCALE,
      )
      const geneResult = await this.ocr.recognize(
        geneFrame,
        fullRect(geneFrame),
      )
      if (!stillCurrent()) return
      geneText = geneResult.text
    } catch (error) {
      if (stillCurrent()) this.recordError(error)
      return
    }

    const parsed = parseScanText(geneText)
    if (!parsed.present || parsed.genes === null) {
      this.reading = null
      this.readingProvenance = null
      this.setState({
        ...this.derivedState(),
        lastGeneText: geneText,
        scanError: null,
      })
      return
    }

    let quantity: number | null = null
    let quantityText: string | null = null
    if (cell.occupied) {
      try {
        const quantityFrame = upscaleCrop(
          frame,
          locateQuantityCrop(cell.bounds),
          QUANTITY_OCR_SCALE,
        )
        const quantityResult = await this.ocr.recognize(
          quantityFrame,
          fullRect(quantityFrame),
        )
        if (!stillCurrent()) return
        quantityText = quantityResult.text
        quantity = parseScanText('', quantityResult.text).quantity
      } catch (error) {
        if (stillCurrent()) this.recordError(error)
        return
      }
      // Oracle behavior: an occupied cell with no readable quantity is a
      // single stack; the game hides the x1 badge.
      if (quantity === null) quantity = 1
    }

    this.reading = { genes: parsed.genes, row, col, quantity }
    // stillCurrent() above guarantees the sighting epoch is unchanged since
    // the OCR evidence was captured, so binding the reading to the request
    // epoch binds it to the continuous sighting that produced it.
    this.readingProvenance = { row, col, epoch: sightingEpoch }
    this.setState({
      ...this.derivedState(),
      lastGeneText: geneText,
      lastQuantityText: quantityText,
      scanError: null,
    })
  }

  private recordError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error)
    this.setState({ ...this.derivedState(), scanError: message })
  }

  private derivedState(): ScanSessionState {
    return {
      ...this.state,
      // Only a reading that is valid for the current continuous sighting is
      // exposed as the current reading. Stale readings (interrupted
      // sighting, cell moved away, cell lost) are never presented as
      // validated scan state; the raw lastGeneText/lastQuantityText remain
      // available as diagnostic OCR output.
      reading: this.validatedReading(this.cellProvenance),
      pendingKey: this.stability.pendingKey,
      pendingCount: this.stability.pendingCount,
      acceptedKeys: this.stability.acceptedKeys,
      ocrBusy: this.ocrCycleActive,
    }
  }

  private setState(state: ScanSessionState): void {
    this.state = state
    for (const listener of this.listeners) listener(state)
  }
}

function fullRect(frame: PixelFrame): PixelRect {
  return { x: 0, y: 0, width: frame.width, height: frame.height }
}

function upscaleCrop(
  frame: PixelFrame,
  crop: PixelRect,
  scale: number,
): PixelFrame {
  const cropped = cropPixelFrame(frame, crop)
  if (scale <= 1) return cropped
  const width = Math.max(1, Math.round(cropped.width * scale))
  const height = Math.max(1, Math.round(cropped.height * scale))
  return {
    width,
    height,
    data: resizeRgbaBilinear(
      cropped.data,
      cropped.width,
      cropped.height,
      width,
      height,
    ),
  }
}
