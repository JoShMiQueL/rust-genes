import {
  useEffect,
  useMemo,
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

export function ScannerPage() {
  const controller = useMemo(
    () => new ScannerController({ cadenceMs: 125 }),
    [],
  )
  const state = useSyncExternalStore(
    (listener) => controller.subscribe(listener),
    () => controller.getState(),
    () => controller.getState(),
  )
  const [debugVisible, setDebugVisible] = useState(true)
  const previewRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    return () => {
      void controller.stop()
    }
  }, [controller])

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

  return (
    <section className="scanner-page" aria-labelledby="scanner-title">
      <header className="scanner-intro">
        <p className="eyebrow">Local scanner shell</p>
        <h1 id="scanner-title">Scanner</h1>
        <p className="lead">
          Capture a Rust inventory screen, verify an uploaded image, or run the
          deterministic simulation. Structural scanning is measured locally in
          your browser; OCR and planner acceptance are intentionally not part of
          this slice.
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
                Raw source preview with structural measurements. No scan results
                are stored or accepted yet.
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

      <section className="scanner-panel" aria-labelledby="scanner-debug-title">
        <div className="scanner-panel__heading">
          <div>
            <h2 id="scanner-debug-title">Structure debug</h2>
            <p>
              Lattice, selection and occupancy measurements for future corpus
              triage. Text parsing and OCR are not running.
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
        {state.notice}
      </div>
    </section>
  )
}
