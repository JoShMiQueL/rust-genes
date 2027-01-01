# AGENTS.md

Operational guide for agents working on this repository.

## Toolchain

- Bun 1.5.0 is primary (install, fmt, lint, check, test).
- Node.js >= 24 is secondary for Vite, TanStack, wrangler and Playwright; do not run `bun --bun vite` by default.

## Verification

Run before closing any change: `bun run format`, `bun run lint`, `bun run typecheck`, `bun test`, `bun run build`.

- `format` runs `bun fmt --check`; apply with `bun run format:write`.
- `lint` runs `bun lint --no-script --type-aware`; autofix with `bun run lint:fix`. `--no-script` is mandatory to avoid recursing into package.json's `lint` script.
- `typecheck` runs `bun check` (Bun's built-in type checker). Tests use `bun:test` (`src/**/*.test.ts`); targets: `bun test src/domain`, `bun test src/features/planner`, `bun test src/domain/solver-benchmark.test.ts`.
- `build` regenerates `src/routeTree.gen.ts` when routes in `src/routes/` change; if typecheck fails after adding a route, run `bun run build` (or briefly `bun run dev`) and re-check.

## Development

- `bun run dev` and `bun run preview` serve `http://localhost:8480` (fixed port, `strictPort`).
- Use only `bun.lock`; do not reintroduce `package-lock.json`, ESLint, Vitest or `eslint.config.js`/`vitest.config.ts`.
- `bunfig.toml` sets `minimumReleaseAge = 604800` (7 days), `semi = false`, `singleQuote = true`, and ignores `src/routeTree.gen.ts` in format/lint.
- Pin all `package.json` versions without ranges; before upgrading check `npm view <pkg> time` and avoid versions published less than 7 days ago.
- `typescript` 7.1.2 is a devDependency for editor/types; `bun check` and `bun lint --type-aware` use Bun's built-in type checker (no typescript-eslint).
- `@types/bun` 1.5.0 provides `bun:test`/Bun types; `tsconfig` uses `types: ["vite/client", "node", "bun"]`.
- Build metadata (`__APP_VERSION__`, `__APP_BUILD_TIME__`, `__APP_ENVIRONMENT__`) is injected in `vite.config.ts` and declared in `src/vite-env.d.ts`.
- `.gitattributes` forces LF (`* text=auto eol=lf`); never commit CRLF.

## Orca and Board workflow

- The user's main chat acts as intake/triage/orchestration, not the usual implementer; it turns rough ideas into small actionable tasks.
- Board is the shared source of truth. Channel `work` is the executable task queue: self-contained text prefixed `[rust-genes]` with labels `project=rust-genes`, `kind=...`, `priority=...`. Thread `#237` in channel `rust-genes` logs milestones, decisions and verification.
- Every task must be self-contained: goal, enough context, likely files/areas, constraints, acceptance criteria and verification. Chain dependencies with `--needs` or document them in the task text.
- Workers always run in fresh contexts. Never reopen or reuse finished workers, even on the same milestone; create a new task and worker for additional work.
- The orchestrator assigns tasks deliberately; do not let multiple workers self-claim code changes that can collide. `claim` self-assignment is only acceptable for research or clearly independent tasks.
- Implementation and review work is serial and happens directly in the canonical repo folder `C:/Users/Josemi/dev/__BLOOD__/rust-genes`; do not create extra Orca/git worktrees. Branches and PRs provide isolation; extra worktrees are unnecessary process overhead (a "PR of the PR").
- Board queues and coordinates; it does not dispatch. The chat/orchestrator starts fresh workers when a task is ready and verifies results before reporting to the user. The current Orca orchestration chat may remain hosted in its existing workspace for technical reasons, but it is not the worker implementation/review workspace.
- Worker model policy: use direct Devin CLI workers (not the OpenCode plugin path) with model exactly `swe-2-1-low` for implementation and review, unless the owner explicitly instructs otherwise.
- Permanent architecture, tooling or workflow decisions must also live here or in `README.md`; the Board log does not replace repo docs.

## Branches, PRs and merge policy

- Branch roles: task branches (`task/<board-id>-slug`, e.g. `task/373-github-pr-workflow`), the active integration branch, the future stable/release branch, and the historical/reference branch. Task PRs target the active integration branch, never the stable/release or historical branch.
- Current mapping: `rewrite/2027-tanstack` is the current active integration branch; `main` is reserved for future stable/public integration (do not create it yet); `master` is historical/reference only and is not an active development base.
- Each implementation task is a small branch + PR against the active integration branch. The final active-integration-to-stable merge is a release checkpoint after incremental small-PR review; a permanent `develop`/integration branch may be added later if needed.
- Direct commits to the active integration branch are reserved for bootstrap/emergencies; the normal path is branch + PR.
- Normal PR merges use merge commits unless the owner explicitly says otherwise; no squash/rebase by default. Merges are serial and require green CI + fresh review + owner/orchestrator decision.
- Implementer worker: fresh context, clean commits, push branch, open PR against the active integration branch, never merge.
- After a PR opens, the orchestrator starts a completely fresh reviewer who only gets the PR number/link and reviews diff, tests and adherence to `AGENTS.md`/`README.md` without the implementer's reasoning.
- Reviewer: read-only; does not edit files, commit, push, merge, approve on the user's behalf (the same user cannot approve their own PR), or change repo settings. Reports approve/request-changes or comments via the worker channel. May use `gh pr view/diff/checks/checkout <n>` in the same canonical repo folder and run local verification there.
- After a merge, rebase remaining branches onto the active integration branch and repeat checks. Delete merged task branches when done.
- CI (`.github/workflows/ci.yml`) runs `bun run format`, `bun run lint`, `bun run typecheck`, `bun test` and `bun run build` on every PR/push to the active integration branch.

## Branch protection

- Enabled on the active integration branch in `JoShMiQueL/rust-genes` (public repo) with owner approval: required check `verify` with `strict: true`, required PR reviews with `required_approving_review_count: 0` and `dismiss_stale_reviews: true`, `enforce_admins: false`, force pushes and deletions disabled.
- Agents must not change this configuration; any change requires owner decision. Merge gating also remains procedural: green CI + fresh internal review + owner/orchestrator decision.

## CodeRabbit

- `.coderabbit.yaml` configures CodeRabbit as an additional advisory external reviewer only: English, incremental automatic reviews, profile `chill`, no auto-approval, no author approval, no early access, `enable_free_tier: true`, `auto_pause_after_reviewed_commits: 0`.
- The GitHub App is installed/authorized by the owner with `JoShMiQueL/rust-genes` selected; integration works at webhook/bot level. Only the owner may install, authorize, suspend, uninstall or change the CodeRabbit GitHub App, account or settings; agents must never simulate owner consent.
- Owner decision: free/open-source capacity only. Paid usage, payment methods and billing are owner-managed; agents must never enable paid usage, pay-as-you-go, Deep Scan, CodeRabbit Agent, subscriptions, seats, commitments, payment methods or billing.
- Public/open-source reviews are described as free but not guaranteed unlimited: free reviews may be rate/allowance-limited by plan/docs; verify before assuming availability. If automatic OSS reviews are skipped, manual `@coderabbitai review` may be required.
- CodeRabbit comments are advisory; never a replacement for the fresh internal reviewer and never an approval on behalf of the owner. Merge still requires green CI + fresh internal review + owner/orchestrator decision.

## Scope and history

- `reference/blood-2026` only documents game rules as a historical oracle; it is not a behavior contract and code is not copied from it.
- No compatibility with the old implementation or old persisted state: do not read old keys, do not implement `localStorage` migration; planner persistence uses only the new v2 format (`rustgenes.app.v2`).
- The new design wins: breaking prior output is acceptable if it improves the model; do not preserve behavior by inertia.
- Avoid old-stage terminology in active code/docs; use `reference`, `oracle`, `baseline`, `game rules`, `fixture` or a concrete description.

## Architecture and domain conventions

- Stack: strict TypeScript + React + Vite + TanStack Start/Router in SPA mode.
- Pure domain in `src/domain/`: no DOM, HTML strings, localStorage, dates or global randomness. Public API from `src/domain/index.ts`.
- Categorical types: no TypeScript `enum`. Define closed catalogs as `as const` arrays/objects and derive types with `(typeof ...)[number]` or `keyof` (`MATCH_MODES`/`MatchMode`, `GENE_CHARS`/`GeneChar`, `PLANT_KINDS`/`PlantKind`, `PLANTER_KINDS`/`PlanterKind`, `MINUTE_ROUNDINGS`/`MinuteRounding`, `GENOME_PARSE_ERROR_KINDS`/`GenomeParseErrorKind`, `PLANNER_NOTICE_TONES`/`PlannerNoticeTone`, `APP_ROUTE_PATHS`/`AppRoutePath`). Guards and UI must use these constants (and `MATCH_MODE_LABELS`/`MATCH_MODE_DESCRIPTIONS` with `as const satisfies Record<MatchMode, string>`) instead of duplicating literals.
- Discriminated unions with payloads (`PlannerAction`, `CalculationOutcome`, `PlanterCell`) are not catalogs; keep them as normal TypeScript unions, not pseudo-enums.
- `MatchMode = (typeof MATCH_MODES)[number]` (`exact` | `any-order`): in `exact` the primary quality is `matches`; in `any-order` it is `multisetOverlap`. Crossing remains positional; the solver aligns the target multiset with the center and donors. `Solution`/`PlanOption` carry `mode` and `matched` is the target score in that mode.
- Pool is canonicalized internally by ascending `genomeKey` without duplicates (`canonicalizePool`); `parsePool` preserves insertion order for presentation only. Permuting the pool must not change solution, options or solved steps. Donor order within a step is semantic.
- Time in continuous minutes with `factor = 1 + 0.25*G`; do not truncate intermediates. Rounding is presentation only (`fmtMinutes`/`roundMinutes` with `floor`, `round` or `ceil`).
- Game rules (weights, crossing, ties, plants/planters/times) are preserved; solver heuristics (fitness 1000/40/60, greedy 10/20 + green bonus, beam 12/24, seeds/offsets and option portfolio) are provisional design decisions and must be revisited with benchmark evidence.
- `poolFitness(pool, target, maxN = MAX_NEIGHBOURS, mode = 'exact')` uses the planter's real capacity and target mode.
- Planner (M3a) in `src/features/planner/`: `useReducer` state and pure selectors in `model/`, accessible components in `components/`, own `.planner-` prefixed CSS in `planner.css`. `planner-engine.ts` is the only layer calling `buildOptions` (with `planterNeighbours(planter)` and `matchMode`); do not duplicate domain logic in components.
- Planner invalidation: pool, target, generations, `matchMode` and `planter` clear result/selection/step; `plant` does not invalidate. `inputKey` includes canonical pool (ignoring insertion order), target, generations, mode, planter and `PLANNER_SOLVER_VERSION = 1` (exported from `src/domain/planner.ts`); `isResultFresh` checks both.
- Planner persistence: only durable inputs in `rustgenes.app.v2` with `schemaVersion: 2`; never results, notices, drafts or selection. Hydrate client-side only, save with ~200 ms debounce after hydration and catch storage errors; corrupt/partial JSON or invalid enums fall back to defaults. Never read old keys.
- Do not add Tailwind/shadcn, OCR, ONNX or corpus without milestone agreement.
