import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
} from 'react'
import {
  DisplayCaptureFrameSource,
  SimulationFrameSource,
  UploadedImageFrameSource,
} from '../frame-source'
import {
  ScannerController,
  type ScannerControllerState,
} from '../scanner-controller'
import { ScannerOcrClient } from '../ocr/ocr-client'
import { ScanSession } from '../scan-session'
import { connectScanSessionToController } from '../scan-session-wiring'
import { ScanAudioFeedback } from '../scan-audio'
import { latestVerifiedScanReadingStore } from '../scan-reading-store'
import '../scanner.css'

function phaseLabel(state: ScannerControllerState): string {
  switch (state.phase) {
    case 'idle':
      return 'Idle'
    case 'requesting-permission':
      return 'Waiting for permission'
    case 'capture-active':
      return state.sourceKind === 'upload' ? 'Image active' : 'Capture active'
    case 'scanning':
      return 'Scanning'
    case 'simulation':
      return 'Simulation active'
    case 'error':
      return 'Error'
  }
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`
}

function debugSnapshot(state: ScannerControllerState): string {
  const snapshot = {
    phase: state.phase,
    sourceKind: state.sourceKind,
    scanning: state.scanning,
    error: state.error,
    counters: {
      frames: state.frameCount,
      scans: state.scanCount,
      emptyFrames: state.emptyFrameCount,
      lastScanDurationMs: state.lastScanDurationMs,
    },
    frame: state.frame
      ? { width: state.frame.width, height: state.frame.height }
      : null,
    structure: state.structure,
  }
  return JSON.stringify(snapshot, null, 2)
}

interface ScannerInstances {
  readonly controller: ScannerController
  readonly ocrClient: ScannerOcrClient
  readonly audio: ScanAudioFeedback
  readonly session: ScanSession
}

// Instances are owned by the mount effect, not useMemo, on purpose: react
// fast-refresh re-runs effects on hot updates but preserves memoized values,
// which left a disposed session/controller wired to the UI. Owning creation
// and disposal in the same effect keeps them consistent through HMR remounts
// and real unmounts alike.
export function ScannerPage() {
  const [instances, setInstances] = useState<ScannerInstances | null>(null)

  useEffect(() => {
    const controller = new ScannerController({ cadenceMs: 125 })
    const ocrClient = new ScannerOcrClient()
    const audio = new ScanAudioFeedback()
    const session = new ScanSession({
      ocr: ocrClient,
      onEvent: (event) => {
        if (event.type === 'accepted') {
          audio.playAccepted()
          // Publish the stability-verified reading for the planner pool
          // control. In-memory only: never persisted, cleared on reload.
          if (event.reading.genes !== null) {
            latestVerifiedScanReadingStore.publish({
              genes: event.reading.genes,
              quantity: event.reading.quantity ?? null,
            })
          }
        } else {
          audio.playDuplicate()
        }
      },
    })
    setInstances({ controller, ocrClient, audio, session })
    return () => {
      void controller.stop()
      session.dispose()
      audio.dispose()
      ocrClient.dispose()
    }
  }, [])

  if (instances === null) return null
  return (
    <ScannerView
      controller={instances.controller}
      ocrClient={instances.ocrClient}
      audio={instances.audio}
      session={instances.session}
    />
  )
}

function ScannerView({
  controller,
  ocrClient,
  audio,
  session,
}: ScannerInstances) {
  const state = useSyncExternalStore(
    (listener) => controller.subscribe(listener),
    () => controller.getState(),
    () => controller.getState(),
  )
  const ocrState = useSyncExternalStore(
    (listener) => ocrClient.subscribe(listener),
    () => ocrClient.getState(),
    () => ocrClient.getState(),
  )
  const scan = useSyncExternalStore(
    (listener) => session.subscribe(listener),
    () => session.getState(),
    () => session.getState(),
  )
  const [debugVisible, setDebugVisible] = useState(true)
  const [muted, setMuted] = useState(false)
  const [ocrActionError, setOcrActionError] = useState<string | null>(null)
  const previewRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    audio.setMuted(muted)
  }, [audio, muted])

  // Feed completed structural scans and source-loss interruptions into the
  // scan-reading pump through the production wiring helper.
  useEffect(
    () => connectScanSessionToController(controller, session),
    [controller, session],
  )

  useEffect(() => {
    const canvas = previewRef.current
    const frame = state.frame
    if (canvas === null || frame === null) return
    if (canvas.width !== frame.width) canvas.width = frame.width
    if (canvas.height !== frame.height) canvas.height = frame.height
    const context = canvas.getContext('2d')
    if (context === null) return
    const image = new ImageData(frame.width, frame.height)
    image.data.set(frame.data)
    context.putImageData(image, 0, 0)
  }, [state.frame])

  const running = state.sourceKind !== null
  const busy = state.phase === 'requesting-permission'
  const grid = state.structure?.grid ?? null
  const selectedCell = state.structure?.selectedCell ?? null
  const ocrProgressRatio =
    ocrState.progress.totalBytes === 0
      ? 0
      : Math.min(
          1,
          ocrState.progress.loadedBytes / ocrState.progress.totalBytes,
        )
  const acceptedScans = scan.events.filter((event) => event.type === 'accepted')
  const duplicateCount = scan.events.length - acceptedScans.length

  function startCapture() {
    void controller.start(new DisplayCaptureFrameSource({ frameRate: 8 }))
  }

  function startSimulation() {
    void controller.start(new SimulationFrameSource())
  }

  function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file === undefined) return
    void controller.start(new UploadedImageFrameSource(file))
  }

  function startOcrEngine() {
    setOcrActionError(null)
    void ocrClient.initialize().catch((error: unknown) => {
      setOcrActionError(error instanceof Error ? error.message : String(error))
    })
  }

  return (
    <section className="scanner-page" aria-labelledby="scanner-title">
      <header className="scanner-intro">
        <p className="eyebrow">Local scanner</p>
        <h1 id="scanner-title">Scanner</h1>
        <p className="lead">
          Capture a Rust inventory screen, verify an uploaded image, or run the
          deterministic simulation. Structural scanning and OCR run locally in
          your browser; accepted scans feed the planner pool only through an
          explicit planner control and are never persisted.
        </p>
      </header>

      <div className="scanner-layout">
        <section
          className="scanner-panel"
          aria-labelledby="scanner-controls-title"
        >
          <div className="scanner-panel__heading">
            <div>
              <h2 id="scanner-controls-title">Capture controls</h2>
              <p>
                Processing is local-only. Frames are never uploaded, persisted,
                or sent to a remote service.
              </p>
            </div>
            <span className={`scanner-status scanner-status--${state.phase}`}>
              {phaseLabel(state)}
            </span>
          </div>

          <div
            className="scanner-controls"
            aria-label="Scanner source controls"
          >
            <button
              type="button"
              className="button button--primary"
              onClick={startCapture}
              disabled={busy}
            >
              Start screen capture
            </button>
            <button
              type="button"
              className="button"
              onClick={startSimulation}
              disabled={busy}
            >
              Start simulation
            </button>
            <label className="scanner-upload">
              <span className="button">Upload image</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUpload}
                disabled={busy}
                aria-label="Upload an image for local scanner verification"
              />
            </label>
            <button
              type="button"
              className="button button--subtle"
              onClick={() => void controller.stop()}
              disabled={!running}
            >
              Stop
            </button>
            <button
              type="button"
              className="button button--subtle"
              onClick={() => void controller.reset()}
            >
              Reset debug state
            </button>
          </div>

          <div
            className={
              state.phase === 'error'
                ? 'status-banner status-banner--warn scanner-banner'
                : 'scanner-banner'
            }
            role={state.phase === 'error' ? 'alert' : undefined}
          >
            {state.phase === 'error' ? <span className="status-dot" /> : null}
            <div>
              <strong>{state.error ?? state.notice}</strong>
              <p>
                Source: {state.sourceLabel ?? 'none'} · frames{' '}
                {state.frameCount} · scans {state.scanCount}
              </p>
            </div>
          </div>
        </section>

        <section
          className="scanner-panel scanner-preview-panel"
          aria-labelledby="scanner-preview-title"
        >
          <div className="scanner-panel__heading">
            <div>
              <h2 id="scanner-preview-title">Preview</h2>
              <p>
                Raw source preview with structural measurements. Scan results
                are session-only and discarded on reset.
              </p>
            </div>
            <label className="scanner-debug-toggle">
              <input
                type="checkbox"
                checked={debugVisible}
                onChange={(event) =>
                  setDebugVisible(event.currentTarget.checked)
                }
              />
              Debug overlay
            </label>
          </div>

          <div className="scanner-preview" data-empty={state.frame === null}>
            {state.frame === null ? (
              <div className="scanner-preview__empty">
                <strong>No frame yet</strong>
                <span>
                  Start capture, upload an image, or start simulation to inspect
                  scanner structure locally.
                </span>
              </div>
            ) : (
              <>
                <canvas
                  ref={previewRef}
                  className="scanner-preview__canvas"
                  aria-label="Current scanner source frame"
                />
                {debugVisible ? (
                  <svg
                    className="scanner-preview__overlay"
                    viewBox={`0 0 ${state.frame.width} ${state.frame.height}`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {grid === null ? null : (
                      <>
                        <rect
                          x={grid.bounds.x0}
                          y={grid.bounds.y0}
                          width={grid.bounds.x1 - grid.bounds.x0}
                          height={grid.bounds.y1 - grid.bounds.y0}
                          className="scanner-overlay-grid"
                        />
                        {grid.xLines.map((x) => (
                          <line
                            key={`x-${x}`}
                            x1={x}
                            x2={x}
                            y1={grid.bounds.y0}
                            y2={grid.bounds.y1}
                            className="scanner-overlay-line"
                          />
                        ))}
                        {grid.yLines.map((y) => (
                          <line
                            key={`y-${y}`}
                            x1={grid.bounds.x0}
                            x2={grid.bounds.x1}
                            y1={y}
                            y2={y}
                            className="scanner-overlay-line"
                          />
                        ))}
                      </>
                    )}
                    {selectedCell === null ? null : (
                      <rect
                        x={selectedCell.bounds.x}
                        y={selectedCell.bounds.y}
                        width={selectedCell.bounds.width}
                        height={selectedCell.bounds.height}
                        className="scanner-overlay-cell"
                      />
                    )}
                  </svg>
                ) : null}
              </>
            )}
          </div>
        </section>
      </div>

      <section
        className="scanner-panel"
        aria-labelledby="scanner-session-title"
      >
        <div className="scanner-panel__heading">
          <div>
            <h2 id="scanner-session-title">Scan session</h2>
            <p>
              End-to-end reading: structure, gene-band OCR, quantity OCR and the
              stability state machine. Accepted scans can be added to the
              planner pool from the planner page; scan readings are never
              persisted.
            </p>
          </div>
          <div className="scanner-session-actions">
            <label className="scanner-debug-toggle">
              <input
                type="checkbox"
                checked={muted}
                onChange={(event) => setMuted(event.currentTarget.checked)}
              />
              Mute scan sounds
            </label>
            <button
              type="button"
              className="button button--subtle"
              onClick={() => session.reset()}
            >
              Reset scan session
            </button>
          </div>
        </div>

        <dl className="scanner-metrics">
          <div>
            <dt>Current reading</dt>
            <dd>
              {scan.reading === null || scan.reading.genes === null
                ? 'none'
                : scan.reading.genes}
            </dd>
          </div>
          <div>
            <dt>Cell</dt>
            <dd>
              {scan.reading === null ||
              scan.reading.row === null ||
              scan.reading.col === null
                ? 'n/a'
                : `row ${scan.reading.row}, col ${scan.reading.col}`}
            </dd>
          </div>
          <div>
            <dt>Quantity</dt>
            <dd>
              {scan.reading?.quantity === null ||
              scan.reading?.quantity === undefined
                ? 'n/a'
                : `x${scan.reading.quantity}`}
            </dd>
          </div>
          <div>
            <dt>Stability</dt>
            <dd>
              {scan.pendingKey === null
                ? 'no pending reading'
                : `${Math.min(scan.pendingCount, scan.requiredTicks)}/${scan.requiredTicks} stable ticks`}
            </dd>
          </div>
          <div>
            <dt>OCR pump</dt>
            <dd>{scan.ocrBusy ? 'recognizing' : 'idle'}</dd>
          </div>
          <div>
            <dt>Accepted</dt>
            <dd>
              {acceptedScans.length}
              {duplicateCount > 0 ? ` · ${duplicateCount} duplicate` : ''}
            </dd>
          </div>
        </dl>

        {scan.scanError !== null ? (
          <div
            className="status-banner status-banner--warn scanner-banner"
            role="alert"
          >
            <span className="status-dot" />
            <div>
              <strong>Scan reading error: {scan.scanError}</strong>
              <p>
                Scan/OCR pump errors are separate from capture source errors;
                the pump retries automatically on the next frames.
              </p>
            </div>
          </div>
        ) : null}

        {acceptedScans.length === 0 ? (
          <p className="scanner-empty-inline">
            No accepted scans yet. Hold a plant selected in a chest inventory
            for three stable ticks to accept a reading.
          </p>
        ) : (
          <ul className="scanner-accepted-list" aria-label="Accepted scans">
            {acceptedScans.map((event) => (
              <li key={event.key}>
                <strong>{event.reading.genes}</strong>
                <span>
                  row {event.reading.row}, col {event.reading.col}
                  {event.reading.quantity === null ||
                  event.reading.quantity === undefined
                    ? ''
                    : ` · x${event.reading.quantity}`}
                </span>
              </li>
            ))}
          </ul>
        )}

        <details className="scanner-raw">
          <summary>Raw OCR debug output</summary>
          <pre>
            {JSON.stringify(
              {
                geneBandText: scan.lastGeneText,
                quantityText: scan.lastQuantityText,
                pendingKey: scan.pendingKey,
                pendingCount: scan.pendingCount,
                acceptedKeys: [...scan.acceptedKeys],
              },
              null,
              2,
            )}
          </pre>
        </details>
        <div className="scanner-live" aria-live="polite" aria-atomic="true">
          {scan.events.length === 0
            ? 'Scan session idle.'
            : `Latest scan event: ${scan.events[scan.events.length - 1]?.type ?? ''} ${scan.events[scan.events.length - 1]?.key ?? ''}`}
        </div>
      </section>

      <section
        className="scanner-panel scanner-ocr-panel"
        aria-labelledby="scanner-ocr-title"
      >
        <div className="scanner-panel__heading">
          <div>
            <h2 id="scanner-ocr-title">OCR engine</h2>
            <p>
              PP-OCRv6 tiny engine in a Web Worker. The scan pump drives
              recognition automatically while a source is active; inference is
              local-only and frames never leave the browser.
            </p>
          </div>
          <span
            className={`scanner-status scanner-status--ocr-${ocrState.phase}`}
          >
            {ocrState.phase === 'ready'
              ? `Ready · ${ocrState.backend ?? 'unknown'}`
              : ocrState.phase}
          </span>
        </div>

        <div className="scanner-ocr-actions">
          <button
            type="button"
            className="button button--primary"
            onClick={startOcrEngine}
            disabled={
              ocrState.phase === 'loading' ||
              ocrState.phase === 'ready' ||
              ocrState.phase === 'disposed'
            }
          >
            {ocrState.phase === 'error'
              ? 'Retry OCR engine'
              : 'Load OCR engine'}
          </button>
          <span className="scanner-ocr-privacy">
            6.3 MB of bundled Apache-2.0 model artifacts are checksum-verified
            before inference.
          </span>
        </div>

        {ocrState.phase === 'loading' || ocrState.progress.loadedBytes > 0 ? (
          <div className="scanner-ocr-progress">
            <progress value={ocrProgressRatio} max={1}>
              {Math.round(ocrProgressRatio * 100)}%
            </progress>
            <span>
              {ocrState.progress.message} {Math.round(ocrProgressRatio * 100)}%
            </span>
          </div>
        ) : null}

        {ocrState.error !== null || ocrActionError !== null ? (
          <div
            className="status-banner status-banner--warn scanner-banner"
            role="alert"
          >
            <span className="status-dot" />
            <div>
              <strong>
                OCR engine error: {ocrActionError ?? ocrState.error}
              </strong>
              <p>
                Use Retry OCR engine to reload the local model artifacts with a
                fresh worker.
              </p>
            </div>
          </div>
        ) : null}
        <div className="scanner-live" aria-live="polite" aria-atomic="true">
          {/* OCR errors are announced by the role="alert" banner above; the
              polite region only repeats progress messages to avoid double
              announcement of the same error text. */}
          {ocrState.error === null ? ocrState.progress.message : null}
        </div>
      </section>

      <section className="scanner-panel" aria-labelledby="scanner-debug-title">
        <div className="scanner-panel__heading">
          <div>
            <h2 id="scanner-debug-title">Structure debug</h2>
            <p>
              Lattice, selection and occupancy measurements for future corpus
              triage.
            </p>
          </div>
        </div>
        {grid === null ? (
          <p className="scanner-empty-inline">
            No chest lattice detected in the latest scanned frame.
          </p>
        ) : (
          <dl className="scanner-metrics">
            <div>
              <dt>Chest</dt>
              <dd>
                {grid.kind} · {grid.format}
              </dd>
            </div>
            <div>
              <dt>Confidence</dt>
              <dd>{percent(grid.confidence)}</dd>
            </div>
            <div>
              <dt>Pitch</dt>
              <dd>
                {grid.pitchX.toFixed(1)} × {grid.pitchY.toFixed(1)} px
              </dd>
            </div>
            <div>
              <dt>Selected cell</dt>
              <dd>
                {selectedCell === null
                  ? 'none'
                  : `row ${selectedCell.row}, col ${selectedCell.col}`}
              </dd>
            </div>
            <div>
              <dt>Occupancy</dt>
              <dd>
                {selectedCell === null
                  ? 'n/a'
                  : `${selectedCell.occupancy.occupied ? 'occupied' : 'empty'} · fill ${percent(
                      selectedCell.occupancy.fillRatio,
                    )}`}
              </dd>
            </div>
            <div>
              <dt>Scan cost</dt>
              <dd>
                {state.lastScanDurationMs === null
                  ? 'n/a'
                  : `${state.lastScanDurationMs.toFixed(1)} ms`}
              </dd>
            </div>
          </dl>
        )}
        {debugVisible ? (
          <details className="scanner-raw" open>
            <summary>Raw controller and structure state</summary>
            <pre>{debugSnapshot(state)}</pre>
          </details>
        ) : null}
      </section>

      <div className="scanner-live" aria-live="polite" aria-atomic="true">
        {/* In the error phase the role="alert" banner already announces the
            failure message (fail() mirrors it into notice); the polite region
            stays silent to avoid double announcement. */}
        {state.phase === 'error' ? null : state.notice}
      </div>
    </section>
  )
}
