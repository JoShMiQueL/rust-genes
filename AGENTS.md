# AGENTS.md

Operational guide for agents working on this repository.

## Toolchain

- Bun 1.5.0 is primary: install, fmt, lint, check, test.
- Node.js >= 24 is the runtime for Vite, TanStack, wrangler and Playwright.
- `bun.lock` is the sole lockfile.

## Verification

Run before closing any change: `bun run format`, `bun run lint`, `bun run typecheck`, `bun test`, `bun run build`.

- `format` runs `bun fmt --check`; apply with `bun run format:write`.
- `lint` runs `bun lint --no-script --type-aware`; autofix with `bun run lint:fix`. `--no-script` avoids recursing into package.json's `lint` script.
- `typecheck` runs `bun check`. Tests use `bun:test` (`src/**/*.test.ts`); targets: `bun test src/domain`, `bun test src/features/planner`, `bun test src/domain/solver-benchmark.test.ts`.
- `build` regenerates `src/routeTree.gen.ts` when routes in `src/routes/` change; if typecheck fails after adding a route, run `bun run build` (or briefly `bun run dev`) and re-check.

## Development

- `bun run dev` and `bun run preview` serve `http://localhost:8480` (fixed port, `strictPort`).
- `bunfig.toml` sets `minimumReleaseAge = 604800` (7 days), `semi = false`, `singleQuote = true`, and ignores `src/routeTree.gen.ts` in format/lint.
- Pin all `package.json` versions without ranges; before upgrading check `npm view <pkg> time` and use versions published at least 7 days ago.
- `typescript` 7.1.2 is a devDependency for editor/types; `bun check` and `bun lint --type-aware` use Bun's built-in type checker.
- `@types/bun` 1.5.0 provides `bun:test`/Bun types; `tsconfig` uses `types: ["vite/client", "node", "bun"]`.
- Build metadata (`__APP_VERSION__`, `__APP_BUILD_TIME__`, `__APP_ENVIRONMENT__`) is injected in `vite.config.ts` and declared in `src/vite-env.d.ts`.
- `.gitattributes` forces LF (`* text=auto eol=lf`).
- Scanner corpus validation is owner-local: `bun run corpus:scanner` validates structure/metadata, `bun run corpus:scanner:ocr` adds full OCR goldens, and `SCANNER_CORPUS_REQUIRED=1 bun test src/features/scanner/corpus/corpus.test.ts` makes missing corpus a test failure. Capture intake and annotation schema v1 are documented in `training/README.md`; corpus images remain gitignored.

## Orca and Board workflow

- The user's main chat acts as intake/triage/orchestration: it turns rough ideas into small actionable tasks.
- Board is the shared source of truth. Channel `work` is the executable task queue: self-contained text prefixed `[rust-genes]` with labels `project=rust-genes`, `kind=...`, `priority=...`. Thread `#237` in channel `rust-genes` logs milestones, decisions and verification.
- Every task is self-contained: goal, enough context, likely files/areas, constraints, acceptance criteria and verification. Chain dependencies with `--needs` or document them in the task text.
- Workers run in fresh contexts; additional work gets a new task and worker.
- The orchestrator assigns tasks deliberately and serially; workers self-claim only research or clearly independent tasks.
- Implementation and review are serial in the canonical checkout; branches and PRs provide isolation.
- Board queues and coordinates; the orchestrator starts fresh workers when a task is ready and verifies results before reporting to the user.
- Workers use direct Devin CLI with model exactly `swe-2-1-low` for implementation and review, unless the owner explicitly instructs otherwise.
- Permanent architecture, tooling or workflow decisions live here or in `README.md`.

## Branches, PRs and merge policy

- Task branches are named `task/<board-id>-slug` and their PRs target the active integration branch.
- Current mapping: `rewrite/2027-tanstack` is the active integration branch; `main` is reserved for future stable/public integration; `master` is historical/reference only.
- Each implementation task is a small branch + PR against the active integration branch. The final integration-to-stable merge is a release checkpoint after incremental small-PR review.
- PR merges use merge commits by default. Merges are serial and require green CI + fresh review + owner/orchestrator decision.
- Implementer worker: fresh context, clean commits, push branch, open PR against the active integration branch.
- After a PR opens, the orchestrator starts a fresh reviewer who only gets the PR number/link and reviews diff, tests and adherence to `AGENTS.md`/`README.md`.
- Reviewers are read-only: they inspect with `gh pr view/diff/checks/checkout`, run local verification, and report approve/request-changes or comments via the worker channel. The orchestrator merges.
- After a merge, rebase remaining branches onto the active integration branch, repeat checks, and delete merged task branches.
- CI (`.github/workflows/ci.yml`) runs `bun run format`, `bun run lint`, `bun run typecheck`, `bun test` and `bun run build` on every PR/push to the active integration branch.

## Branch protection

- Enabled on the active integration branch in public `JoShMiQueL/rust-genes` with owner approval: required check `verify` with `strict: true`, required PR reviews with `required_approving_review_count: 0` and `dismiss_stale_reviews: true`, `enforce_admins: false`, force pushes and deletions disabled.
- Changes to this configuration require owner decision. Merge gating remains procedural: green CI + fresh internal review + owner/orchestrator decision.

## CodeRabbit

- `.coderabbit.yaml` configures CodeRabbit as an advisory external reviewer: English, incremental automatic reviews, profile `chill`, no auto-approval, `enable_free_tier: true`.
- The owner manages the GitHub App, account, settings and billing; usage stays within free/open-source capacity.
- Free OSS reviews can be rate-limited; if automatic reviews are skipped, request `@coderabbitai review` manually.
- CodeRabbit comments are advisory; the fresh internal review remains the merge gate.

## Scope and history

- `reference/blood-2026` documents game rules as a historical oracle only.
- Planner persistence uses only the v2 format (`rustgenes.app.v2`); there is no old-state compatibility or migration.
- The new design wins: breaking prior output is acceptable if it improves the model.
- Active code/docs use `reference`, `oracle`, `baseline`, `game rules`, `fixture` or a concrete description for historical material.

## Architecture and domain conventions

- Stack: strict TypeScript + React + Vite + TanStack Start/Router in SPA mode.
- Tailwind CSS 4 is approved for iterative design-system work: CSS-first setup via the official `@tailwindcss/vite` plugin (`@import 'tailwindcss'` in `src/styles/app.css`), exact pinned versions. It coexists with the existing hand-written CSS; the planner keeps its own `planner.css`. The `/components` route is the component lab for iterating against Rust UI references. The global theme is dark: gradient `#252524` to `#0D0D0D` with subtle procedural SVG grain composited as a background-image layer on body/panel surfaces; opaque foreground tiles cover it.
- Pure domain in `src/domain/`: no DOM, HTML strings, localStorage, dates or global randomness. Public API from `src/domain/index.ts`.
- Categorical types: closed catalogs are `as const` arrays/objects with types derived via `(typeof ...)[number]` or `keyof` (`MATCH_MODES`/`MatchMode`, `GENE_CHARS`/`GeneChar`, `PLANT_KINDS`/`PlantKind`, `PLANTER_KINDS`/`PlanterKind`, `MINUTE_ROUNDINGS`/`MinuteRounding`, `GENOME_PARSE_ERROR_KINDS`/`GenomeParseErrorKind`, `PLANNER_NOTICE_TONES`/`PlannerNoticeTone`, `APP_ROUTE_PATHS`/`AppRoutePath`). Guards and UI use these constants (and `MATCH_MODE_LABELS`/`MATCH_MODE_DESCRIPTIONS` with `as const satisfies Record<MatchMode, string>`) instead of duplicating literals.
- Discriminated unions with payloads (`PlannerAction`, `CalculationOutcome`, `PlanterCell`) stay as normal TypeScript unions.
- `MatchMode` (`exact` | `any-order`): in `exact` the primary quality is `matches`; in `any-order` it is `multisetOverlap`. Crossing remains positional; the solver aligns the target multiset with the center and donors. `Solution`/`PlanOption` carry `mode` and `matched` is the target score in that mode.
- Pool is canonicalized internally by ascending `genomeKey` without duplicates (`canonicalizePool`); `parsePool` preserves insertion order for presentation only. Permuting the pool must not change solution, options or solved steps. Donor order within a step is semantic.
- Time in continuous minutes with `factor = 1 + 0.25*G`; intermediates stay untruncated. Rounding is presentation only (`fmtMinutes`/`roundMinutes` with `floor`, `round` or `ceil`).
- Game rules (weights, crossing, ties, plants/planters/times) are preserved; solver heuristics (fitness 1000/40/60, greedy 10/20 + green bonus, beam 12/24, seeds/offsets and option portfolio) are provisional design decisions and must be revisited with benchmark evidence.
- `poolFitness(pool, target, maxN = MAX_NEIGHBOURS, mode = 'exact')` uses the planter's real capacity and target mode.
- Planner (M3a) in `src/features/planner/`: `useReducer` state and pure selectors in `model/`, accessible components in `components/`, own `.planner-` prefixed CSS in `planner.css`. `planner-engine.ts` is the only layer calling `buildOptions` (with `planterNeighbours(planter)` and `matchMode`); components do not duplicate domain logic.
- Scanner (M4.1-M4.4) in `src/features/scanner/`: pure structure/parsing/stability/crop-geometry in `model/`; browser `ScannerFrameSource` implementations in `frame-source.ts`; main-thread one-in-flight structural orchestration in `scanner-controller.ts`; production controller/session bridging in `scan-session-wiring.ts`; end-to-end scan reading in `scan-session.ts` (structure ticks never blocked, one async OCR cycle in flight, stale results discarded after source stop/loss/switch/cell movement/grid loss/session reset, blanks clear the reading). Source cessation is published synchronously before asynchronous source teardown, increments `captureGeneration`, and the wiring forwards an explicit null observation so interrupted sightings and in-flight OCR are invalidated even when no further frames arrive; accessible UI in `components/ScannerPage.tsx` with `.scanner-` CSS. The controller calls only `scanFrameStructure`. OCR/ONNX lives in `ocr/`: a module worker, checksum-verified PP-OCRv6 tiny artifacts from `public/models`, WebGPU-to-WASM fallback, softmax-probability confidence, capped recognition input width, and fatal-worker recreation on retry. Gene-band crop geometry is centralized in `model/crops.ts` as reference-proportional 1920x1080 geometry and is PROVISIONAL until varied-resolution corpus validation (M4.5) exists; quantity crops derive from the detected cell bounds. Accepted scans are session-scoped and display-only: `acceptedKeys` reset with the scan session, no persistence, no planner integration, no automatic pool insertion. Lattice detection must never fabricate lines: horizontal lines come only from measured pixel evidence, horizontal/vertical continuity rejection uses the valley-arm darkness test (real Rust lines are wide dark valleys), and blue-selection pixels are neutral occluders in continuity so selection edges cannot masquerade as lattice lines. `ScanSession` starts OCR only for grids at or above `SCAN_MIN_GRID_CONFIDENCE` (0.4; corpus positives measure >= 0.97, the vertical-only false-positive class measured ~0.015), injectable via `ScanSessionOptions.minGridConfidence`. The 3-tick stability machine confirms continuous structural presence of the latest validated reading; it is not three independent OCR recognitions. Corpus harness/golden validation lives in `src/features/scanner/corpus/` and is test/CLI-only: strict gitignored-corpus discovery, automatic absence skips in normal CI tests, required owner-local mode, deterministic resize/noise transforms, structural goldens, and checksum-verified WASM OCR goldens through `onnxruntime-web` in Bun.
- Planner invalidation: pool, target, generations, `matchMode` and `planter` clear result/selection/step; `plant` does not invalidate. `inputKey` includes canonical pool (ignoring insertion order), target, generations, mode, planter and `PLANNER_SOLVER_VERSION = 1` (exported from `src/domain/planner.ts`); `isResultFresh` checks both.
- Planner persistence: only durable inputs in `rustgenes.app.v2` with `schemaVersion: 2`; results, notices, drafts and selection are never persisted. Hydrate client-side only, save with ~200 ms debounce after hydration and catch storage errors; corrupt/partial JSON or invalid enums fall back to defaults.
- Add shadcn or corpus only after explicit milestone agreement. OCR model artifacts are limited to the intentionally committed PP-OCRv6 tiny files in `public/models`; keep exact byte sizes/SHA-256 in the runtime and public manifests, document upstream repository/revision/provenance, include Apache-2.0 license/notice text, and consume ORT WASM assets through the npm/Vite asset pipeline rather than committing loose binaries.
