import {
  scanFrameStructure,
  type FrameStructure,
  type PixelFrame,
} from './model'
import type { ScannerFrameSource, ScannerSourceKind } from './frame-source'

export const SCANNER_CONTROLLER_PHASES = [
  'idle',
  'requesting-permission',
  'capture-active',
  'scanning',
  'simulation',
  'error',
] as const
export type ScannerControllerPhase = (typeof SCANNER_CONTROLLER_PHASES)[number]

export interface ScannerControllerState {
  readonly phase: ScannerControllerPhase
  readonly sourceKind: ScannerSourceKind | null
  readonly sourceLabel: string | null
  readonly scanning: boolean
  readonly error: string | null
  readonly frame: PixelFrame | null
  readonly structure: FrameStructure | null
  readonly frameCount: number
  readonly scanCount: number
  readonly emptyFrameCount: number
  readonly lastScanDurationMs: number | null
  readonly captureGeneration: number
  readonly notice: string
}

export const initialScannerControllerState: ScannerControllerState = {
  phase: 'idle',
  sourceKind: null,
  sourceLabel: null,
  scanning: false,
  error: null,
  frame: null,
  structure: null,
  frameCount: 0,
  scanCount: 0,
  emptyFrameCount: 0,
  lastScanDurationMs: null,
  captureGeneration: 0,
  notice: 'Scanner idle.',
}

type StructureScanner = (
  frame: PixelFrame,
) => FrameStructure | Promise<FrameStructure>
type Listener = (state: ScannerControllerState) => void

export interface ScannerControllerOptions {
  readonly cadenceMs?: number
  readonly scanStructure?: StructureScanner
  readonly now?: () => number
  readonly setInterval?: (callback: () => void, intervalMs: number) => unknown
  readonly clearInterval?: (handle: unknown) => void
}

export class ScannerController {
  private state: ScannerControllerState = initialScannerControllerState
  private readonly listeners = new Set<Listener>()
  private source: ScannerFrameSource | null = null
  private timer: unknown = null
  private scanInFlight = false
  private disposed = false
  private generation = 0
  private readonly cadenceMs: number
  private readonly scanStructure: StructureScanner
  private readonly now: () => number
  private readonly setIntervalImpl: NonNullable<
    ScannerControllerOptions['setInterval']
  >
  private readonly clearIntervalImpl: NonNullable<
    ScannerControllerOptions['clearInterval']
  >

  constructor(options: ScannerControllerOptions = {}) {
    this.cadenceMs = options.cadenceMs ?? 125
    this.scanStructure = options.scanStructure ?? scanFrameStructure
    this.now = options.now ?? (() => performance.now())
    this.setIntervalImpl =
      options.setInterval ??
      ((callback, intervalMs) => window.setInterval(callback, intervalMs))
    this.clearIntervalImpl =
      options.clearInterval ??
      ((handle) => window.clearInterval(handle as number))
  }

  getState(): ScannerControllerState {
    return this.state
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    listener(this.state)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async start(source: ScannerFrameSource): Promise<void> {
    if (this.disposed) return
    await this.stopActiveSource('idle')
    const generation = (this.generation += 1)
    const captureGeneration = this.state.captureGeneration + 1
    this.source = source
    source.setEventHandler({
      ended: () => void this.handleSourceEnded(source, generation),
      error: (message) => this.handleSourceError(source, generation, message),
    })
    this.setState({
      ...this.state,
      phase:
        source.kind === 'display'
          ? 'requesting-permission'
          : activePhase(source),
      sourceKind: source.kind,
      sourceLabel: source.label,
      error: null,
      frame: null,
      structure: null,
      frameCount: 0,
      scanCount: 0,
      emptyFrameCount: 0,
      lastScanDurationMs: null,
      captureGeneration,
      notice:
        source.kind === 'display'
          ? 'Requesting screen capture permission.'
          : `${source.label} starting.`,
    })

    try {
      await source.start()
    } catch (error) {
      if (this.generation !== generation || this.source !== source) return
      this.source = null
      source.setEventHandler(null)
      const message = error instanceof Error ? error.message : String(error)
      this.fail(message)
      return
    }
    if (
      this.generation !== generation ||
      this.source !== source ||
      this.disposed
    ) {
      await source.stop()
      return
    }

    this.setState({
      ...this.state,
      phase: activePhase(source),
      notice: `${source.label} active.`,
    })
    this.timer = this.setIntervalImpl(() => void this.tick(), this.cadenceMs)
  }

  async stop(): Promise<void> {
    const hadSource = this.source !== null
    await this.stopActiveSource(
      'idle',
      hadSource ? 'Scanner stopped.' : 'Scanner idle.',
    )
  }

  reset(): Promise<void> {
    const orphanedError = this.source === null && this.state.phase === 'error'
    this.setState({
      ...this.state,
      phase: orphanedError ? 'idle' : this.state.phase,
      frame: null,
      structure: null,
      frameCount: 0,
      scanCount: 0,
      emptyFrameCount: 0,
      lastScanDurationMs: null,
      error: null,
      notice:
        this.source === null ? 'Scanner reset.' : 'Scanner debug state reset.',
    })
    return Promise.resolve()
  }

  async dispose(): Promise<void> {
    this.disposed = true
    await this.stopActiveSource('idle')
    this.listeners.clear()
  }

  private activeBasePhase(): ScannerControllerPhase {
    return this.source === null ? 'idle' : activePhase(this.source)
  }

  private async tick(): Promise<void> {
    const source = this.source
    if (
      source === null ||
      this.scanInFlight ||
      this.disposed ||
      this.state.phase === 'error' ||
      this.state.phase === 'requesting-permission'
    ) {
      return
    }
    this.scanInFlight = true
    this.setState({
      ...this.state,
      phase: 'scanning',
      scanning: true,
    })
    try {
      const frame = source.readFrame()
      if (frame === null) {
        this.setState({
          ...this.state,
          phase: this.activeBasePhase(),
          scanning: false,
          emptyFrameCount: this.state.emptyFrameCount + 1,
          notice: 'Waiting for the first frame.',
        })
        return
      }
      const started = this.now()
      const structure = await this.scanStructure(frame)
      if (this.source !== source || this.disposed) return
      const duration = Math.max(0, this.now() - started)
      const detected = structure.grid !== null
      this.setState({
        ...this.state,
        phase: this.activeBasePhase(),
        scanning: false,
        frame,
        structure,
        frameCount: this.state.frameCount + 1,
        scanCount: this.state.scanCount + 1,
        lastScanDurationMs: duration,
        notice: detected
          ? `Structure detected: ${structure.grid.format}, confidence ${Math.round(
              structure.grid.confidence * 100,
            )}%.`
          : 'No chest structure detected in the current frame.',
      })
    } catch (error) {
      if (this.source !== source || this.disposed) return
      const message = error instanceof Error ? error.message : String(error)
      this.fail(`Scan failed: ${message}`)
    } finally {
      this.scanInFlight = false
    }
  }

  private async handleSourceEnded(
    source: ScannerFrameSource,
    generation: number,
  ): Promise<void> {
    if (this.source !== source || generation !== this.generation) return
    await this.stopActiveSource(
      'idle',
      'Capture ended because the source stream stopped.',
    )
  }

  private handleSourceError(
    source: ScannerFrameSource,
    generation: number,
    message: string,
  ): void {
    if (this.source !== source || generation !== this.generation) return
    this.fail(`Capture source error: ${message}`)
  }

  private fail(message: string): void {
    this.stopTimer()
    const source = this.source
    if (source !== null) {
      source.setEventHandler(null)
      void source.stop()
    }
    this.source = null
    this.setState({
      ...this.state,
      phase: 'error',
      sourceKind: null,
      sourceLabel: null,
      scanning: false,
      error: message,
      captureGeneration:
        source === null
          ? this.state.captureGeneration
          : this.state.captureGeneration + 1,
      notice: message,
    })
  }

  private async stopActiveSource(
    phase: 'idle',
    notice = 'Scanner idle.',
  ): Promise<void> {
    this.generation += 1
    this.stopTimer()
    const source = this.source
    this.source = null
    if (source !== null) source.setEventHandler(null)
    // Publish source cessation before awaiting the source's asynchronous
    // stop: listeners must be able to invalidate in-flight scan/OCR work
    // immediately, not only after the capture device finishes tearing down.
    this.setState({
      ...this.state,
      phase,
      sourceKind: null,
      sourceLabel: null,
      scanning: false,
      captureGeneration:
        source === null
          ? this.state.captureGeneration
          : this.state.captureGeneration + 1,
      notice,
    })
    if (source !== null) await source.stop()
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      this.clearIntervalImpl(this.timer)
      this.timer = null
    }
  }

  private setState(state: ScannerControllerState): void {
    this.state = state
    for (const listener of this.listeners) listener(state)
  }
}

function activePhase(source: ScannerFrameSource): ScannerControllerPhase {
  return source.kind === 'simulation' ? 'simulation' : 'capture-active'
}
