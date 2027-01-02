# Rust Genes

2027 rewrite of Rust Genes: gene-crossing planner and scanner. The repository
includes the **M1** scaffold, the Bun-first toolchain **M1.5**, the pure domain
library **M2** with its design revisions **M2.1** and **M2.2**, the complete
planner **M3a**/**M3b** (inputs, options, viability, temporal summary,
generation timeline with step detail, parterre diagrams and save/recalculate
actions), and the scanner **M4.1–M4.7** (pure capture core, capture
shell/controller, OCR engine in a worker, end-to-end diagnostic reading, corpus
harness with golden validation, planner integration and polish).

## Stack

- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`,
  `noUnusedParameters`, `exactOptionalPropertyTypes`).
- React 19 + Vite 8 + TanStack Start/Router in **SPA-first** mode
  (`tanstackStart({ spa: { enabled: true } })`), no runtime SSR.
- Hand-written CSS + **Tailwind CSS 4** (official `@tailwindcss/vite`
  integration, CSS-first setup) for the iterative design system with a Rust
  reference; the planner keeps its own CSS and both coexist. There is a
  component lab at the `/components` route. No shadcn yet.
- Bun-first hybrid toolchain: `bun install`, `bun fmt`, `bun lint`,
  `bun check` and `bun test` integrated. No ESLint or Vitest.
- Pure, portable domain in `src/domain/`, without DOM, storage, dates or
  global randomness.

## Requirements

- **Bun 1.5.0** (pinned in `packageManager`): main package manager and
  toolchain for install/fmt/lint/check/test.
- **Node.js >= 24** (developed with Node 26.12.1): secondary requirement for
  Vite, TanStack, wrangler and Playwright when their binaries or shebangs need
  the Node runtime. Do not use `bun --bun vite` as the mandatory path; the
  build stays portable/static and Cloudflare-ready.

## PR and CI flow

- `rewrite/2027-tanstack` is the active integration branch; tasks branch out
  as `task/<id>-slug` with small PRs against the integration. `master` is
  historical/reference and `main` is reserved for the future stable/public
  integration.
- The branch, PR, merge and review rules live in `AGENTS.md` (Workflow
  section); here only facts: the integration branch, the CI gates and the
  GitHub configurations.
- `.github/workflows/ci.yml` runs on `ubuntu-24.04` (Node 24 + Bun 1.5.0):
  `bun install --frozen-lockfile`, `bun run format`, `bun run lint`,
  `bun run typecheck`, `bun test` and `bun run build`.
- `.github/pull_request_template.md` reminds to include the referenced task,
  summary, test plan, risk/rollback and reviewer notes (in English).
- CodeRabbit (`.coderabbit.yaml`) is an external advisory reviewer on the
  managed free/open-source capacity; its comments never replace the owner's
  decision.
- Branch protection on `rewrite/2027-tanstack`: required status check `verify`
  with `strict: true`; changes to that configuration require the owner's
  decision.

## Commands

```bash
bun install          # install dependencies with bun.lock
bun run dev          # dev server at http://localhost:8480
bun run format       # check formatting (bun fmt --check)
bun run format:write # apply formatting (bun fmt)
bun run lint         # lint with type-aware rules (bun lint --no-script --type-aware)
bun run lint:fix     # lint with autofix
bun run typecheck    # typecheck with bun check
bun test             # tests with bun:test (equals bun run test)
bun run build        # production SPA build in dist/
bun run preview      # serve the build at http://localhost:8480
```

The dev and preview port is **8480** with `strictPort: true` by the dev
machine's configuration.

## Scaffold routes

| Route      | Content                                                                                         |
| ---------- | ----------------------------------------------------------------------------------------------- |
| `/`        | Home with the "Rust Genes" header and links to the sections.                                    |
| `/planner` | Full planner M3b: inputs, calculation, options and results.                                     |
| `/scanner` | Local scanner: capture, upload, simulation, end-to-end diagnostic reading and structural debug. |
| `/health`  | Health/dev: version, build time, environment and scaffold status.                               |

## Planner (M3a/M3b)

`/planner` is a real feature in `src/features/planner/`:

- **State**: `useReducer` + pure selectors in `model/` (`types.ts`,
  `initial-state.ts`, `planner-reducer.ts`, `planner-selectors.ts`,
  `planner-engine.ts`, `planner-persistence.ts`). Components live in
  `components/` with their own `.planner-` prefixed CSS in `planner.css`.
- **Inputs**: single normalized gene pool (shown in insertion order; the
  solver canonicalizes it internally), custom target with presets `GGGYYY`
  (God clone), `GGYYYY` (More harvest) and `GGGGYY` (Faster), generations
  1..12 (default 6, clamped with a notice), plant (13 `PLANT_SPECS`, default
  `Hemp`), parterre (4 kinds, default `Large3x3`) and mode `exact` /
  `any-order` (default `exact`).
- **Calculation**: "Calculate plan" calls `calculatePlan`, which uses
  `buildOptions(pool, target, generations, planterNeighbours(planter),
matchMode)` synchronously. The result stores `inputKey`, the version
  `PLANNER_SOLVER_VERSION = 1` and the options; option 0 is selected. Each
  card shows `Option N`, `matched/6` (or `matched/6 letters` in any-order),
  the genome with green/red letters as real text, generations, an extra-route
  marker and an "already in the pool" marker. The selected option shows a
  minimal summary with the final result and the step count. For the selected
  option there is also a **viability panel** (coherent with the
  `exact`/`any-order` mode, explaining in plain text whether the target is
  reachable, achieved or unreachable with the current pool) and a **temporal
  summary** based on `computeTemporalPlan` (total time until the final
  generation, crop maturation/fruiting/ripening, green-gene factors and the
  zero-step case when the best gene is already in the pool). The selected
  option also shows a navigable **generation timeline**: each step is a
  button with the result genome and score, and the active step's detail shows
  the center genome (including the junk-center case without a parent genome),
  the donors in semantic planting order, the result genome and the `matched`
  score in the active mode. Navigation works with mouse or keyboard (left/right
  arrows, Home/End with the timeline focused); zero-step plans (gene already
  in the pool) show a clear message without a timeline. The current step
  resets when switching options and is never persisted. Additionally, every
  parterre has an **accessible planting diagram** built from the domain's
  `PLANTER_LAYOUTS` (no layouts duplicated in components): the parterre
  selector shows the reference arrangement and the step detail shows the same
  diagram with the exact genomes to plant (center first, donors in numbered
  order, empty gaps and unused slots marked). The diagram does not rely on
  color alone: every cell has a text caption and visible numbering; the visual
  grid is hidden from assistive technology and replaced by a plain-text
  accessible summary including the exact genomes to plant in each slot when
  there is a step, plus a visual legend.
  The pure view helpers (`planter-diagram.ts` in `model/`) translate the
  domain layout into a view-model with row/column geometry and accessible
  text, and are covered by tests for all four parterre kinds.
  The step detail also includes a **"Save to pool"** block with two
  actions: "Save result to pool" adds the viewed step's result genome
  to the inventory and clears the current results (because the pool changed,
  an explanatory notice is shown), and "Save & recalculate" saves and
  relaunches the calculation through `calculatePlan`, leaving the user in a
  freshly calculated state (or a clear error if the calculation fails).
  Genomes already present in the pool are not added twice: the button reports
  that the genome is already in the pool and changes nothing. The actions
  disable when there is no fresh result, when the plan is zero-step (the gene
  is already in the pool) or when the step is invalid; only the pool as durable
  input is persisted after saving, never results or selection.
- **M3b results polish**: the viability panel shows a text badge with the
  state (`Target achieved` / `Target reachable` / `Target unreachable`) so the
  meaning does not depend on color; the score is explicitly and consistently
  labeled `N/6 slots` in `exact` and `N/6 letters` in `any-order`; the
  timeline explains that each generation is a focusable button in addition to
  the arrow shortcut; the live region of the step detail announces only a
  compact summary (generation, result and score) instead of rereading the whole
  block; and the temporal table scrolls horizontally on narrow widths instead
  of breaking the layout.
- **Invalidation and freshness**: changing pool, target, generations,
  `matchMode` or `planter` clears result/selection/step and shows the
  "Uncalculated changes" notice. Changing `plant` does not invalidate because it does not affect
  the solver. `inputKey` includes the canonical pool (independent of insertion
  order), target, generations, mode, parterre and the solver version;
  `isResultFresh` checks `inputKey` and `solverVersion`.
- **v2 persistence**: key `rustgenes.app.v2`, envelope
  `{ schemaVersion: 2, planner: { pool, target, generations, plant, planter,
matchMode } }`. Only durable inputs are persisted (never results, notices,
  drafts or selection), with strict guards: corrupt, partial JSON or invalid
  enums fall back to defaults without throwing. Hydration happens client-side
  only and saving uses a ~200 ms debounce after hydration, with `try/catch` on
  `getItem`/`setItem`. Old keys are never read and there is no migration.

## Scanner (M4.1–M4.7)

`/scanner` is a functional capture and end-to-end reading shell in
`src/features/scanner/`: structure + OCR + parsers + stability/dedup, with
corpus golden validation (M4.5) and planner integration (M4.6):

- **Sources**: `frame-source.ts` defines the `ScannerFrameSource` abstraction
  and three sources: display-media capture started only by an explicit gesture
  (`getDisplayMedia`, ~8 fps target and start/stop cycle), uploaded image for
  manual verification, and deterministic simulation with synthetic frames
  generated in code (no corpus). The simulation is still structural only:
  synthetic frames carry no rendered text, so the end-to-end OCR path is
  exercised as blank readings; real evidence comes from uploads/manual
  captures.
- **Controller**: `scanner-controller.ts` keeps the
  idle/requesting-permission/capture-active/scanning/simulation/error states,
  consumes one frame per tick (~125 ms), avoids overlapping structure scans
  with one-in-flight backpressure, and handles source change, reset, errors
  and stream end. It does not call parsers or OCR on its tick.
- **Pure model**: `model/` keeps the M4.1 lattice detection, blue selection,
  occupancy, parsers and stability/dedup. The controller only invokes
  `scanFrameStructure`; the UI does not duplicate that logic.
- **UI**: accessible controls, local preview, privacy copy (frames are not
  uploaded or persisted), lattice/selection/occupancy overlay/debug and
  `aria-live` announcements. Results and frames are transient: no persistence,
  and accepted scans are session-scoped display only.
- **OCR M4.3**: `ocr/` implements a module Web Worker with
  `onnxruntime-web` 1.31.1 and official Apache-2.0 PP-OCRv6 tiny artifacts
  served from `public/models`. Initialization downloads the local artifacts,
  verifies byte size and SHA-256 against the manifest, loads the dictionary,
  creates detector+recognizer trying WebGPU and falling back to WASM, and
  reports progress/backend/error. `ort.env.wasm.numThreads = 1`; the ORT WASM
  binaries are consumed through npm/Vite asset imports and are not committed as
  loose artifacts. A fatally failing worker is discarded and recreated on
  retry; the CTC confidence is a real softmax probability and the recognizer
  input width is capped (320 px) to avoid unbounded tensors in very wide fused
  regions.
- **End-to-end reading M4.4**: `scan-session.ts` connects the pieces into a
  reading pump. Structure keeps scanning every tick without blocking; the OCR
  runs async with a single in-flight cycle (gene band, then quantity), with no
  queues. The crop geometry lives centralized in `model/crops.ts`: the gene
  band is reference-proportional 1920x1080 geometry — **provisional**,
  validated only with the 1080p corpus and pending re-measurement with the
  multi-resolution corpus in M4.5 — and the quantity crop derives from the
  selected cell's bounds, not fixed coordinates. OCR results are validated on
  return: they are discarded after source change, cell movement, grid loss or
  session reset. Blank bands (no "Genetics" label or parseable genes) clear
  the reading so stability restarts. The quantity assumes 1 when the cell is
  occupied and no number is read (oracle behavior). The UI shows the current
  reading, stability progress, raw OCR debug text, scan/engine errors separate
  from capture errors, the session's accepted scans, mute control and local
  WebAudio feedback (accepted tone, distinct tone for duplicates). The "Reset
  scan session" button clears pending/accepted/readings: `acceptedKeys` are
  session-scoped, so after a reset the same plant can be accepted again.
- **Planner integration M4.6**: accepted scans are session-scoped and
  display-only; the latest reading can be added to the pool manually through
  the planner's "Add latest scan reading" control (pure mapping
  `scanReadingPoolEntry` in `src/domain/scan-pool.ts`, in-memory bridge store,
  no persistence of readings, no automatic pool insertion).
- **Model provenance**: `public/models/ppocrv6-tiny-manifest.json` and
  `src/features/scanner/ocr/model-manifest.ts` record names, sizes, SHA-256,
  upstream PaddlePaddle repositories, exact revisions and provenance notes.
  `APACHE-2.0.txt` and `NOTICE` accompany the redistribution. The
  captures/corpus in `training/` and the historical artifacts in `www/` remain
  gitignored and out of the public repo.

## Domain (M2 / M2.1 / M2.2)

The public API is in `src/domain/index.ts`:

- `types.ts`: `SLOTS = 6`, `GENE_COUNT = 5`, `MAX_NEIGHBOURS = 8`,
  `GeneChar`, `GeneIndex`, `Genome` (tuple of 6 slots), `MATCH_MODES` /
  `MatchMode`, `DEFAULT_MATCH_MODE`, `MATCH_MODE_LABELS` and
  `MATCH_MODE_DESCRIPTIONS`.
- `genetics.ts`: `parseGenome`/`tryParseGenome`/`formatGenome`,
  `crossbreedSlot`/`crossbreed`, `matches`, `countLetter`, `multisetOverlap`,
  `matchScore`, `isGoalReached`, `genomeKey`, `weight10`, `isGreen` and
  `JUNK_GENOME`.
- `rng.ts`: exact SplitMix64 with BigInt (`Rng.next`, `below`, `shuffle`),
  `wrapU64` and `addU64`.
- `solver.ts`: `fitness`, `poolFitness`, `greedyNeighbours`, `greedyCross`,
  `randomCross`, `mutateCross`, `evalCross`, `nodePoolKey`,
  `canonicalizePool`, `unorderedCoverage`, `runBeam`, `solve` and `solveOptions`.
  All accept `MatchMode` where relevant and none mutates their inputs.
- `planner.ts`: `parsePool`, `targetReachableExact`,
  `targetReachableUnordered`, `targetReachable`, `resolveOption`,
  `buildOptions`, seed/offset constants and the `PlanStep`/`PlanOption` types
  (with `mode`).
- `plants.ts`: 13 `PlantKind` and 4 `PlanterKind` with labels, times,
  capacities and pure cell layouts.
- `temporal.ts`: `computeTemporalPlan`, `greenFactor`, `countG`,
  `roundMinutes` and `fmtMinutes`.

### Types and catalogs

- No TypeScript `enum` is used in the repository. Closed catalogs are defined
  as `as const` arrays or objects and their types derive from them:
  `MATCH_MODES` → `MatchMode`, `GENE_CHARS` → `GeneChar`, `PLANT_KINDS` →
  `PlantKind`, `PLANTER_KINDS` → `PlanterKind`, `MINUTE_ROUNDINGS` →
  `MinuteRounding`, `GENOME_PARSE_ERROR_KINDS` → `GenomeParseErrorKind`,
  `PLANNER_NOTICE_TONES` → `PlannerNoticeTone` and `APP_ROUTE_PATHS` →
  `AppRoutePath`.
- `MATCH_MODE_LABELS` and `MATCH_MODE_DESCRIPTIONS` are typed with
  `as const satisfies Record<MatchMode, string>` and are the single source for
  the mode UI; guards use the constants (`MATCH_MODES`, `PLANT_KINDS`,
  `PLANTER_KINDS`) instead of repeating literals.
- Discriminated unions of actions/events or payload variants
  (`PlannerAction`, `CalculationOutcome`, `PlanterCell`) are not value
  catalogs: they stay as normal TypeScript unions and are not turned into
  pseudo-enums.

### Goal modes

- **`exact`**: the target is the exact position of the 6 slots; the primary
  quality is `matches(genome, target)`.
- **`any-order`**: the target is the multiset of the target's letters in any
  order; the primary quality is `multisetOverlap(genome, target)`. Crossing
  stays positional (each slot votes separately), but the solver builds a
  desired arrangement of the multiset aligned with the center and donor
  availability, and scores each result by overlap.
- `Solution` and `PlanOption` expose `mode`; `matched` is the target score in
  that mode (exact positions or multiset overlap). `resolveOption` computes
  each step's `matched` with the solution's mode.

### Pool order

`parsePool` preserves insertion order for presentation only. The solver
canonicalizes the pool internally by ascending `genomeKey` without duplicates
(`canonicalizePool`), and `resolveOption` canonicalizes the same way before
resolving indices. Permuting the input pool produces the same solution,
options and resolved steps; the physical donor order within a step is
semantic because it breaks tie votes.

### Temporal model

Times are computed in continuous minutes with
`factor = 1 + 0.25*G = (4 + G) / 4`: `toCross = 21 / factor`, `donorAt = t + 16 /
factor`, `crossDuration = crossPlant / factor`, `matureDuration =
maturePlant / finalFactor`, `fruitingDuration = fruitingPlant / finalFactor`.
Intermediates are not truncated in the model; rounding is presentation only
in `fmtMinutes` / `roundMinutes` (`floor`, `round` by default or `ceil`).
There is no evidence of discrete ticks in the game, so the continuous model is
the default.

### Rules, heuristics and corrections

- **Real game rules (preserved):** genes G/Y/H/W/X and 6 slots; greens G/Y/H
  with weight 6 and reds W/X with weight 10; the center does not vote; a
  letter only replaces if it strictly beats the center's weight; ties broken by
  physical planting order; parterre capacities/geometry, plant tables and
  temporal formula; strict genome validation and `parsePool`.
- **Provisional solver heuristics (design decisions, not contract):**
  `fitness` weights (1000/40/60), greedy neighbour construction (10/20 + green
  bonus and protected filler so the result does not worsen), junk center
  modeled as `XXXXXX`, beam width 12 and 24 samples, `solveOptions` portfolio
  (3 seeds + half/quarter), the extra `buildOptions` route (+4 generations,
  seed+99991, limit 3) and deduplication.
- **Intentional corrections:**
  - `poolFitness(pool, target, maxN, mode)` evaluates with the parterre's real
    capacity (`maxN`, default 8). M2.1 comparison: 232 `solve` cases and 54
    `solveOptions` cases with no quality differences and ~7% less total time.
  - Greedy filler only adds a donor if it improves the real crossing result;
    it avoids red-filler sabotage and makes `any-order` coherent.
  - M2.2 variant audit: `beam 8/16` lost quality (-14 matched in 336 cases,
    0.44x time); `beam 16/32` gained +4 matched at 1.81x time; `beam 16/24`
    +2 matched at 1.30x; `fitness` weight changes did not alter results;
    removing the green bonus worsened (-1 matched, +6 generations). 12/24 and
    1000/40/60 are kept as a provisional design decision. The `solveOptions`
    portfolio improved the best result over a single seed in 31/288 cases
    (0 worse, ~3.2x cost) and the extra `buildOptions` route improved 7/288
    cases (0 worse, 9 extra options, ~2.8x cost); kept provisionally.
  - Guards for empty pool in `buildOptions`/`solve`; `targetReachable` chooses
    exact coverage or bipartite matching depending on the mode.

## Status and scope

- No compatibility with the previous implementation or old persisted state: no
  old keys are read, no `localStorage` migration is implemented and the
  planner's persistence uses only the new v2 format (`rustgenes.app.v2`).
- The `reference/blood-2026` branch only documents game rules and serves as a
  historical consultation oracle; no code is copied from it.
- The new design wins: breaking a previous output is acceptable if it improves
  the model.
- Domain tests are game-rule vectors, regression of the current solver and the
  `src/domain/solver-benchmark.test.ts` benchmark suite; no snapshots of
  arbitrary old outputs are kept.

## Scaffold decisions

- **TanStack Start in SPA mode**: the documented
  `@tanstack/react-start/plugin/vite` integration with `spa.enabled: true`.
  The build prerenders only the shell (`_shell.html`) and the rest renders
  client-side.
- **Bun-first hybrid**: `bun.lock` is the only lockfile; `package-lock.json`
  was removed. Bun covers install, format, lint, typecheck and tests; Vite and
  its plugins run on the Node runtime by default.
- **Integrated Bun tooling**:
  - `bun fmt` replaces Prettier (configured in `bunfig.toml` with `semi =
false`, `singleQuote = true` and `src/routeTree.gen.ts` ignored).
  - `bun lint --no-script --type-aware` replaces ESLint + typescript-eslint;
    `--no-script` avoids recursion with package.json's `lint` script.
  - `bun check` replaces `tsc --noEmit`.
  - `bun test` with `bun:test` replaces Vitest; tests live in
    `src/**/*.test.ts`.
- **`bunfig.toml`**: `[install] minimumReleaseAge = 604800` (7 days, documented
  Bun 1.5.0 syntax) to block too-recent releases; it also ignores
  `src/routeTree.gen.ts` in format and lint.
- **Build metadata**: `vite.config.ts` injects `__APP_VERSION__`,
  `__APP_BUILD_TIME__` and `__APP_ENVIRONMENT__` via `define`; they are
  consumed in `src/lib/build-metadata.ts` and shown in `/health`.
- **Pinned versions** (no ranges), checked against `npm view <pkg> time` to
  avoid releases younger than 7 days:
  - `react` / `react-dom` 19.3.1 (published 2026-10-14)
  - `vite` 8.4.6 (2026-12-24)
  - `@tanstack/react-start` 1.170.3 (2026-12-23)
  - `@tanstack/react-router` 1.172.1 (2026-12-23)
  - `@vitejs/plugin-react` 6.4.0 (2026-12-22)
  - `typescript` 7.1.2 (2026-12-17), `@types/bun` 1.5.0 (2026-12-19)
  - `@types/node` 26.6.12, `@types/react` 19.3.4, `@types/react-dom` 19.3.0
- **`routeTree.gen.ts`**: generated by the TanStack plugin when running
  `bun run build` or `bun run dev`; versioned so `bun run typecheck` works
  after a clean clone.
- **Line endings**: `.gitattributes` normalizes to LF (`* text=auto eol=lf`)
  to avoid CRLF noise on Windows.

## Manual verification

1. `bun install && bun run dev` and open `http://localhost:8480`.
2. Check the "Rust Genes" header and navigation to Planner, Scanner and
   Status.
3. Open `http://localhost:8480/health` and verify version, build time,
   environment and the "App alive" message.
4. Open `http://localhost:8480/planner`, add genes to the pool, try presets
   and custom target, exact/any-order mode, generations, plant and the four
   parterre kinds, press "Calculate plan" and select options with
   keyboard/mouse.
5. Walk the generation timeline with the step buttons and with
   arrows/Home/End on the focused strip; check the step detail, the planting
   diagram and the "Save result to pool" and "Save & recalculate"
   actions.
6. Change a relevant input after calculating and check that the results clear
   and the "Uncalculated changes" notice appears; reload and check that only
   the inputs are restored from `rustgenes.app.v2`.
7. Resize to mobile width and check that navigation, the form, the options,
   the timeline and the temporal table stack or scroll correctly without
   breaking the layout.
8. `bun run format && bun run lint && bun run typecheck && bun test && bun
run build`.
9. `bun test src/domain` for the domain, `bun test src/features/planner` for
   the planner and `bun test src/domain/solver-benchmark.test.ts` for the
   benchmark.
