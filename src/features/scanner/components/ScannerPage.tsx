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
import { ScannerOcrClient } from '../ocr/ocr-client'
import type { OcrRecognitionResult } from '../ocr/protocol'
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
  const ocrClient = useMemo(() => new ScannerOcrClient(), [])
  const ocrState = useSyncExternalStore(
    (listener) => ocrClient.subscribe(listener),
    () => ocrClient.getState(),
    () => ocrClient.getState(),
  )
  const [debugVisible, setDebugVisible] = useState(true)
  const [cropInput, setCropInput] = useState({
    x: 0,
    y: 0,
    width: 320,
    height: 96,
  })
  const [ocrResult, setOcrResult] = useState<OcrRecognitionResult | null>(null)
  const [ocrActionError, setOcrActionError] = useState<string | null>(null)
  const previewRef = useRef<HTMLCanvasElement | null>(null)
  const lifecycleRef = useRef(0)

  useEffect(() => {
    lifecycleRef.current += 1
    const generation = lifecycleRef.current
    return () => {
      void controller.stop()
      queueMicrotask(() => {
        if (lifecycleRef.current === generation) ocrClient.dispose()
      })
    }
  }, [controller, ocrClient])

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
  const manualCrop = {
    x: Math.max(0, Math.floor(cropInput.x)),
    y: Math.max(0, Math.floor(cropInput.y)),
    width: Math.max(1, Math.floor(cropInput.width)),
    height: Math.max(1, Math.floor(cropInput.height)),
  }
  const ocrProgressRatio =
    ocrState.progress.totalBytes === 0
      ? 0
      : Math.min(
          1,
          ocrState.progress.loadedBytes / ocrState.progress.totalBytes,
        )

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

  function updateCrop(field: 'x' | 'y' | 'width' | 'height', value: number) {
    setCropInput((current) => ({
      ...current,
      [field]: Number.isFinite(value) ? value : 0,
    }))
  }

  function useCenterCrop() {
    const frame = state.frame
    if (frame === null) return
    const width = Math.max(32, Math.min(640, Math.floor(frame.width * 0.5)))
    const height = Math.max(32, Math.min(160, Math.floor(frame.height * 0.2)))
    setCropInput({
      x: Math.max(0, Math.floor((frame.width - width) / 2)),
      y: Math.max(0, Math.floor((frame.height - height) / 2)),
      width,
      height,
    })
  }

  function startOcrEngine() {
    setOcrActionError(null)
    void ocrClient.initialize().catch((error: unknown) => {
      setOcrActionError(error instanceof Error ? error.message : String(error))
    })
  }

  function runDiagnosticOcr() {
    const frame = state.frame
    if (frame === null) return
    setOcrActionError(null)
    void ocrClient
      .recognize(frame, manualCrop)
      .then((result) => {
        setOcrResult(result)
      })
      .catch((error: unknown) => {
        setOcrResult(null)
        setOcrActionError(
          error instanceof Error ? error.message : String(error),
        )
      })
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
                    <rect
                      x={manualCrop.x}
                      y={manualCrop.y}
                      width={manualCrop.width}
                      height={manualCrop.height}
                      className="scanner-overlay-crop"
                    />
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
        className="scanner-panel scanner-ocr-panel"
        aria-labelledby="scanner-ocr-title"
      >
        <div className="scanner-panel__heading">
          <div>
            <h2 id="scanner-ocr-title">OCR engine diagnostics</h2>
            <p>
              Experimental PP-OCRv6 tiny engine harness. Model inference is
              local-only in a Web Worker; frames and OCR results are never
              uploaded or persisted.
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
          <button
            type="button"
            className="button button--subtle"
            onClick={() => ocrClient.cancelRecognition()}
            disabled={!ocrState.recognizing}
          >
            Cancel OCR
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
              <strong>{ocrActionError ?? ocrState.error}</strong>
              <p>Use Retry OCR engine to reload the local model artifacts.</p>
            </div>
          </div>
        ) : null}

        <fieldset className="scanner-crop-controls">
          <legend>Manual diagnostic crop in source pixels</legend>
          <label>
            X
            <input
              type="number"
              min={0}
              value={cropInput.x}
              onChange={(event) =>
                updateCrop('x', event.currentTarget.valueAsNumber)
              }
            />
          </label>
          <label>
            Y
            <input
              type="number"
              min={0}
              value={cropInput.y}
              onChange={(event) =>
                updateCrop('y', event.currentTarget.valueAsNumber)
              }
            />
          </label>
          <label>
            Width
            <input
              type="number"
              min={1}
              value={cropInput.width}
              onChange={(event) =>
                updateCrop('width', event.currentTarget.valueAsNumber)
              }
            />
          </label>
          <label>
            Height
            <input
              type="number"
              min={1}
              value={cropInput.height}
              onChange={(event) =>
                updateCrop('height', event.currentTarget.valueAsNumber)
              }
            />
          </label>
        </fieldset>

        <div className="scanner-ocr-actions">
          <button
            type="button"
            className="button button--subtle"
            onClick={useCenterCrop}
            disabled={state.frame === null}
          >
            Use central crop
          </button>
          <button
            type="button"
            className="button"
            onClick={runDiagnosticOcr}
            disabled={
              state.frame === null ||
              ocrState.phase !== 'ready' ||
              ocrState.recognizing
            }
          >
            {ocrState.recognizing ? 'Running OCR…' : 'Run diagnostic OCR'}
          </button>
        </div>

        {ocrResult === null ? (
          <p className="scanner-empty-inline">
            No diagnostic OCR result yet. This harness does not locate gene
            bands, parse genes, deduplicate scans, or feed the planner.
          </p>
        ) : (
          <div className="scanner-ocr-result">
            <h3>Raw OCR output</h3>
            <p className="scanner-ocr-text">
              {ocrResult.text.length === 0
                ? 'No text detected.'
                : ocrResult.text}
            </p>
            <dl className="scanner-metrics scanner-metrics--ocr">
              <div>
                <dt>Backend</dt>
                <dd>{ocrResult.backend}</dd>
              </div>
              <div>
                <dt>Regions</dt>
                <dd>{ocrResult.regions.length}</dd>
              </div>
              <div>
                <dt>Confidence</dt>
                <dd>{percent(ocrResult.confidence)}</dd>
              </div>
              <div>
                <dt>Total time</dt>
                <dd>{ocrResult.timings.totalMs.toFixed(1)} ms</dd>
              </div>
            </dl>
            <details className="scanner-raw">
              <summary>Raw OCR regions and timings</summary>
              <pre>{JSON.stringify(ocrResult, null, 2)}</pre>
            </details>
          </div>
        )}
        <div className="scanner-live" aria-live="polite" aria-atomic="true">
          {ocrState.error ?? ocrState.progress.message}
        </div>
      </section>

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
