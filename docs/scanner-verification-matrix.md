# Scanner verification matrix (M4.7)

Status notes for the M4.7 polish/hardening slice: the manual verification
matrix, performance profiling results, the accessibility audit outcome and
the M5 CSP/asset notes. Automated checks run in CI
(`.github/workflows/ci.yml`); manual checks need the owner's machine, the
owner-local corpus and real browser captures.

## 1. Verification matrix

### 1.1 Automated coverage (CI)

| Area                  | Test file                                                                          | Coverage                                                                                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Structure model       | `src/features/scanner/model/scanner-model.test.ts`                                 | OCR text parsers, chest lattice detection, negative-space / staggered-edge / fabricated-line / sublattice rejection, blue selection and occupancy, scan stability state machine |
| Controller            | `src/features/scanner/scanner-controller.test.ts`                                  | Phase transitions, tick scanning, source stop/loss handling, capture-generation invalidation                                                                                    |
| Frame sources         | `src/features/scanner/frame-source.test.ts`                                        | Display/upload/simulation sources, deterministic synthetic frames                                                                                                               |
| Scan session          | `src/features/scanner/scan-session.test.ts`                                        | OCR gating by grid confidence, one-in-flight OCR cycle, stale-result discard after stop/loss/switch/reset                                                                       |
| Session wiring        | `src/features/scanner/scan-session-wiring.test.ts`                                 | Synchronous source-cessation publish, explicit null observation forwarding                                                                                                      |
| Reading store         | `src/features/scanner/scan-reading-store.test.ts`                                  | In-memory bridge semantics, session scope                                                                                                                                       |
| OCR preprocessing     | `src/features/scanner/ocr/preprocessing.test.ts`                                   | Detector/recognition input dimensions, crop and bilinear resize                                                                                                                 |
| OCR protocol / decode | `src/features/scanner/ocr/protocol.test.ts`, `ctc.test.ts`, `text-regions.test.ts` | Worker message shapes, CTC greedy decode, text-region extraction                                                                                                                |
| Model manifest        | `src/features/scanner/ocr/ocr-model-manifest.test.ts`                              | Committed artifact byte sizes and SHA-256 digests, runtime manifest agrees with the public manifest                                                                             |
| Corpus                | `src/features/scanner/corpus/corpus.test.ts`                                       | Owner-local; auto-skips in normal CI when the gitignored corpus is absent, fails under `SCANNER_CORPUS_REQUIRED=1`                                                              |
| Planner integration   | `src/features/planner/model/planner-reducer.test.ts`                               | `addScannedGene` pool insertion, duplicate info notice, result invalidation                                                                                                     |

### 1.2 Capture sources and controller phases

`SCANNER_CONTROLLER_PHASES`: `idle`, `requesting-permission`,
`capture-active`, `scanning`, `simulation`, `error`. Tick cadence is 125 ms
(`ScannerController({ cadenceMs: 125 })`).

| Phase                   | Trigger                                           | Expected UI                                                   |
| ----------------------- | ------------------------------------------------- | ------------------------------------------------------------- |
| `idle`                  | Initial state, Stop, source stream ended          | Notice "Scanner idle."; Stop disabled                         |
| `requesting-permission` | Display capture start                             | Notice "Requesting screen capture permission."                |
| `capture-active`        | Display or upload source running                  | Notice "<label> active."; frame/scan counters advance         |
| `scanning`              | Transient while a tick structure scan runs        | Structure metrics update; scan cost shown in debug panel      |
| `simulation`            | Deterministic simulation source                   | Synthetic frames cycle through variants                       |
| `error`                 | Permission denial, source failure, scan exception | `role="alert"` banner with the error; recover via Start/Reset |

Manual steps per source:

- **Display capture**: grant permission, confirm the preview shows the live
  frame and the lattice overlay; revoke/stop the stream and confirm the
  source-cessation notice and in-flight OCR invalidation.
- **Upload image**: load a PNG/JPEG/WebP chest screenshot, confirm structure
  detection and that the frame persists while idle (no live stream).
- **Simulation**: confirm deterministic frames produce expected structure
  states and scan events (the simulation source is the CI-friendly end-to-end
  path; there is no Playwright harness in this repo, so replay verification is
  manual/browser-based).

### 1.3 OCR engine states

`OCR_CLIENT_PHASES`: `idle`, `loading`, `ready`, `error`, `disposed`.
Progress phases: `download` → `verify` → `compile`. Backends: `webgpu`
preferred, `wasm` fallback when WebGPU is unavailable or rejected. Retry
after an error recreates the worker (a failed worker is never reused).
Artifacts are fetched from `/models/`, checksum-verified (byte size +
SHA-256) before first inference.

### 1.4 Scan session states

- OCR starts only for grids with confidence ≥ `SCAN_MIN_GRID_CONFIDENCE`
  (0.4; corpus positives measure ≥ 0.97, the vertical-only false-positive
  class measured ~0.015). Injectable via `ScanSessionOptions.minGridConfidence`.
- Stability machine: 3 consecutive ticks (`SCAN_STABILITY_TICKS`) of the same
  reading key (`genes@row,col`); it confirms continuous structural presence
  of the latest validated reading, not three independent OCR recognitions.
- Events: `accepted` (new key) and `duplicate` (key already accepted in this
  session). Blanks clear the reading.
- Stale results are discarded after source stop/loss/switch, cell movement,
  grid loss or session reset; `captureGeneration` increments and interrupted
  sightings/in-flight OCR are invalidated even when no further frames arrive.
- Scan/OCR pump errors are reported separately from capture source errors.

### 1.5 Planner integration

- Accepted scans are session-scoped and display-only: `acceptedKeys` reset
  with the scan session, nothing is persisted, and there is no automatic pool
  insertion.
- The planner "Add latest scan reading" button enables only when the
  in-memory store holds a stability-verified reading; adding it changes the
  pool, clears previous results and reports duplicates as an info notice.
- After a page reload the store is empty and the button disables itself.

### 1.6 Manual resolution/browser matrix (owner)

From the research plan (section 10): {720p, 1080p, 1440p, 4K} × {UI scale
small/default/large} × {Chrome/Edge WebGPU, Firefox WASM, Safari WASM} ×
{fullscreen, windowed}. Reminder: the gene-band crop geometry is
PROVISIONAL reference-proportional 1920×1080 geometry until varied-resolution
corpus validation (M4.5) exists, so off-reference resolutions must be
re-measured before sign-off.

## 2. Performance profiling

Method: throwaway Bun script (outside the repo, not committed) driving the
pure scanner code (`locateGeneBandCrop`/`locateQuantityCrop`,
`cropPixelFrame`, `resizeRgbaBilinear`) on a 1920×1080 frame, 200 runs after
warmup:

| Path                                           | Result       |
| ---------------------------------------------- | ------------ |
| Gene band crop (310×42) + upscale ×3 (930×126) | 4.117 ms/run |
| Quantity crop (33.6×24) + upscale ×5 (168×120) | 0.786 ms/run |

Both crop+upscale paths run inside the OCR worker (`recognizeWithEngine`),
which also reports `cropMs`, `detectionMs`, `recognitionMs` and `totalMs`
timings per recognition. Reference GPU-EP spike numbers
(`research/m4-gpu-ep-research.md`): WebGPU det ~14.8 ms / rec ~5.1 ms; WASM
det ~164.8 ms / rec ~10.8 ms. Input caps keep tensors bounded: detector max
side 960 px, recognition height 48 px and max width 320 px.

Conclusion: the crop/upscale path is negligible (<5 ms) compared with
inference, and structure ticks (main thread) are never blocked by OCR (one
async cycle in flight, worker-side work). **No worker split is needed now.**
If future profiling shows main-thread contention or slow WASM detection, the
documented options are: (a) enable threaded WASM via cross-origin isolation
(blocker B5, COOP/COEP, currently `numThreads = 1`), or (b) split detection
and recognition into separate workers. Neither is implemented in this slice.

## 3. Accessibility audit

Checked in `ScannerPage.tsx` (and the scan-reading control in `PoolPanel.tsx`):
keyboard accessibility (native buttons/checkboxes/file input, no custom
widgets, no focus traps), labels (`aria-labelledby` on every panel, labeled
checkboxes, `aria-label` on the canvas and file input), live regions
(`aria-live="polite" aria-atomic="true"` for controller notices, scan events
and OCR progress), `role="alert"` on error banners, `aria-hidden` on the
debug overlay SVG, and `aria-describedby`/`aria-invalid` on the pool input.

Findings and fixes applied:

1. **OCR error double announcement**: the polite live region rendered
   `ocrState.error ?? ocrState.progress.message`, so an OCR error was
   announced twice (assertive `role="alert"` banner + polite region). Fixed:
   the polite region now only repeats progress messages while there is no
   error.
2. **Controller error double announcement**: `fail()` mirrors the failure
   message into `notice`, so in the `error` phase the same text was announced
   by both the `role="alert"` banner and the page-level polite live region.
   Fixed: the polite region stays silent while `phase === 'error'`.

No component-test harness exists in this repo (no testing-library, no
`.test.tsx` files), so these JSX-only fixes are covered by `bun run
typecheck`, `bun run lint` and `bun run build` rather than new unit tests.
Remaining manual a11y checks (color contrast, screen-reader pass with
NVDA/JAWS/VoiceOver) belong to the owner's browser matrix.

## 4. M5 CSP / asset notes

Assets the scanner touches at runtime, all same-origin:

- **OCR worker**: `new Worker(new URL('./ocr-worker.ts', import.meta.url),
{ type: 'module' })` — Vite emits a same-origin module worker script.
- **ORT runtime**: `ort.env.wasm.wasmPaths` points at Vite `?url` assets
  (`ort-wasm-simd-threaded.asyncify.mjs` ~53 KB and `.wasm` ~28.7 MB; the
  WebGPU EP additionally uses `ort-wasm-simd-threaded.jsep.wasm` ~29.5 MB).
- **Model artifacts**: `fetch('/models/ppocrv6-tiny-*.onnx|dict.txt')`
  (~6.3 MB total, Apache-2.0, checksum-verified).
- **Capture**: `getDisplayMedia` is a browser API, not a CSP-relevant fetch.
- No external CDNs, fonts or model downloads; everything is local-only.

Suggested CSP shape for M5 (notes only, not implemented here):

- `default-src 'self'`
- `script-src 'self' 'wasm-unsafe-eval'` (WASM compilation; no `eval`)
- `worker-src 'self'` — the app worker and ORT's single-threaded WASM path
  need no `blob:`; `blob:` would only be required if threaded WASM
  (`numThreads > 1`, blocker B5 with COOP/COEP) is enabled later, or if the
  ORT proxy worker is turned on (it creates blob workers and is incompatible
  with strict CSP).
- `connect-src 'self'` (model fetches and wasm loads are same-origin)
- `img-src 'self' data: blob:` (preview canvas/object URLs), `style-src` per
  the app's CSS strategy.

Cross-origin isolation: not required today because `numThreads = 1`
(single-threaded WASM, blocker B5 deferred to M5). If threaded WASM is
enabled later, COOP/COEP headers plus the CSP updates above become part of
the same M5 change.

Local-only state: `www/` (gitignored) holds legacy local copies
(`webui.wasm`, `ort/`, `models/`) that are not referenced by `src/`; the
build emits ORT assets from `node_modules` via Vite. Never commit these or
any probe artifacts.

## 5. Findings needing owner decisions

- **B5**: threaded WASM (COOP/COEP) vs staying single-threaded — deferred,
  revisit with M5 CSP work.
- **Provisional crop geometry**: gene-band crop must be re-measured once
  varied-resolution corpus evidence (M4.5) exists.
- **Manual matrix execution**: the resolution/browser matrix and the
  screen-reader pass require the owner's machines; CI cannot cover them.
- **Worker split**: documented as future option only; not implemented per
  task scope.
