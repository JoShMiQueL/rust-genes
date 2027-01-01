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
- `bun test` ejecuta los tests con `bun:test` (`src/**/*.test.ts`).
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

## Convenciones del scaffold (M1 / M1.5)

- No copiar código de la rama `legacy/blood-2026`; la reescritura es desde cero
  y sin WebAssembly como arquitectura.
- Stack: TypeScript estricto + React + Vite + TanStack Start/Router en modo SPA.
- No añadir Tailwind/shadcn, OCR, ONNX, solver, WASM ni corpus sin acuerdo de
  milestone.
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
