# AGENTS.md

Guía breve para agentes que trabajen en este repositorio (rama
`rewrite/2027-tanstack`).

## Requisitos

- Bun 1.5.0 (toolchain principal: install, fmt, lint, check, test).
- Node.js >= 24 (secundario: runtime/shebang para Vite, TanStack, wrangler y
  Playwright). No ejecutar `bun --bun vite` por defecto.

## Comandos de verificación

Ejecutar antes de cerrar cualquier cambio:

```bash
bun run format
bun run lint
bun run typecheck
bun test
bun run build
```

- `bun run format` ejecuta `bun fmt --check`; para aplicar formato:
  `bun run format:write`.
- `bun run lint` ejecuta `bun lint --no-script --type-aware`; autofix con
  `bun run lint:fix`. `--no-script` es obligatorio para no invocar
  recursivamente el script `lint` de `package.json`.
- `bun run typecheck` ejecuta `bun check` (type checker integrado de Bun).
- `bun test` ejecuta los tests con `bun:test` (`src/**/*.test.ts`);
  `bun test src/domain` ejecuta solo la suite de dominio.
- `bun run build` también regenera `src/routeTree.gen.ts` cuando se añaden o
  cambian rutas en `src/routes/`; si `typecheck` falla tras crear una ruta
  nueva, ejecuta `bun run build` (o `bun run dev` brevemente) y vuelve a
  comprobar.

## Desarrollo

- `bun run dev` sirve en `http://localhost:8480` (puerto fijo, `strictPort`).
- `bun run preview` sirve el build SPA en el mismo puerto.
- Usar solo `bun.lock`; no reintroducir `package-lock.json`, ESLint, Vitest ni
  `eslint.config.js`/`vitest.config.ts`.
- `bunfig.toml` fija `minimumReleaseAge = 604800` (7 días) para instalaciones y
  configura el formato (`semi = false`, `singleQuote = true`) e ignora
  `src/routeTree.gen.ts` en formato y lint.

## Referencia histórica y compatibilidad

- La rama `reference/blood-2026` es solo una referencia histórica/oráculo de
  consulta. No es un contrato de compatibilidad ni se copia código de ella.
- No existe compatibilidad con estado local v1 ni migración prevista; no
  implementar migración `localStorage`. La futura persistencia del planner
  usará solo un formato v2 nuevo.
- El nuevo diseño manda: romper una salida antigua es aceptable si mejora el
  modelo; no mantener compatibilidad por inercia.
- Evitar terminología de compatibilidad con la etapa anterior en código y
  documentación activos; usar `reference`, `oracle`, `baseline`, `game rules`,
  `fixture` o una descripción concreta.

## Convenciones del scaffold y dominio

- Stack: TypeScript estricto + React + Vite + TanStack Start/Router en modo SPA.
- Dominio puro en `src/domain/`: sin DOM, sin HTML strings, sin localStorage,
  sin fechas ni aleatoriedad global. La API pública sale de
  `src/domain/index.ts`.
- `PlanStep` usa camelCase (`centreIsJunk`); el fixture
  `src/domain/fixtures/solve-js.json` conserva `centre_is_junk` y el test mapea
  ese único campo para el snapshot.
- `poolFitness(pool, target, maxN = MAX_NEIGHBOURS)` usa la capacidad real del
  parterre; es una corrección intencional de M2.1, no un contrato histórico.
- Las reglas del juego (pesos, cruce, empates, plantas/parterres/tiempos) se
  conservan; las heurísticas del solver (fitness, greedy, beam 12/24,
  seeds/offsets) son provisionales y pueden revisarse con evidencia.
- No añadir Tailwind/shadcn, OCR, ONNX ni corpus sin acuerdo de milestone.
- Las versiones de `package.json` están fijadas sin rangos; antes de subir una
  dependencia, comprobar `npm view <pkg> time` y evitar versiones publicadas
  hace menos de 7 días.
- `typescript` está en 7.1.2 como devDependency para alinear editor/tipos;
  `bun check` y `bun lint --type-aware` usan el type checker integrado de Bun
  (sin typescript-eslint).
- `@types/bun` 1.5.0 aporta los tipos de `bun:test` y APIs de Bun; `tsconfig`
  usa `types: ["vite/client", "node", "bun"]`.
- Los metadatos de build (`__APP_VERSION__`, `__APP_BUILD_TIME__`,
  `__APP_ENVIRONMENT__`) se inyectan en `vite.config.ts` y se declaran en
  `src/vite-env.d.ts`.
- `.gitattributes` fuerza LF (`* text=auto eol=lf`); no commitear CRLF.
