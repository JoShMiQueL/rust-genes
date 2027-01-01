# Rust Genes

Reescritura 2027 de Rust Genes: planner de cruce de genes y escáner. El
repositorio incluye el scaffold **M1**, el toolchain Bun-first **M1.5**, la
librería de dominio pura **M2** y su revisión de higiene/arquitectura **M2.1**.
Todavía no hay integración de UI con el dominio, OCR, ONNX, corpus, workers ni
persistencia.

## Stack

- TypeScript estricto (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`,
  `noUnusedParameters`, `exactOptionalPropertyTypes`).
- React 19 + Vite 8 + TanStack Start/Router en modo **SPA-first**
  (`tanstackStart({ spa: { enabled: true } })`), sin SSR en runtime.
- Estilos CSS propios ligeros (sin Tailwind ni shadcn todavía).
- Toolchain Bun-first híbrido: `bun install`, `bun fmt`, `bun lint`,
  `bun check` y `bun test` integrados. No hay ESLint ni Vitest.
- Dominio puro y portable en `src/domain/`, sin DOM, almacenamiento, fechas ni
  aleatoriedad global.

## Requisitos

- **Bun 1.5.0** (fijado en `packageManager`): gestor de paquetes y toolchain
  principal de install/fmt/lint/check/test.
- **Node.js >= 24** (desarrollado con Node 26.12.1): requisito secundario para
  Vite, TanStack, wrangler y Playwright cuando sus binarios o shebangs
  requieren el runtime Node. No usar `bun --bun vite` como camino obligatorio;
  el build sigue siendo portable/static y compatible con Cloudflare.

## Comandos

```bash
bun install          # instalar dependencias con bun.lock
bun run dev          # servidor de desarrollo en http://localhost:8480
bun run format       # comprobar formato (bun fmt --check)
bun run format:write # aplicar formato (bun fmt)
bun run lint         # lint con reglas type-aware (bun lint --no-script --type-aware)
bun run lint:fix     # lint con autofix
bun run typecheck    # typecheck con bun check
bun test             # tests con bun:test (equivale a bun run test)
bun run build        # build de producción SPA en dist/
bun run preview      # sirve el build en http://localhost:8480
```

El puerto de desarrollo y preview es **8480** con `strictPort: true` por la
configuración de la máquina de desarrollo.

## Rutas del scaffold

| Ruta       | Contenido                                                         |
| ---------- | ----------------------------------------------------------------- |
| `/`        | Inicio con cabecera "Rust Genes" y accesos a las secciones.       |
| `/planner` | Placeholder del planner de cruce de genes.                        |
| `/scanner` | Placeholder del escáner de inventario/genes.                      |
| `/health`  | Salud/dev: versión, hora de build, entorno y estado del scaffold. |

## Dominio (M2 / M2.1)

La API pública está en `src/domain/index.ts`:

- `types.ts`: `SLOTS = 6`, `GENE_COUNT = 5`, `MAX_NEIGHBOURS = 8`,
  `GeneChar`, `GeneIndex` y `Genome` (tupla de 6 slots).
- `genetics.ts`: `parseGenome`/`tryParseGenome`/`formatGenome`,
  `crossbreedSlot`/`crossbreed`, `matches`, `countLetter`, `multisetOverlap`,
  `genomeKey`, `weight10`, `isGreen` y `JUNK_GENOME`.
- `rng.ts`: SplitMix64 exacto con BigInt (`Rng.next`, `below`, `shuffle`),
  `wrapU64` y `addU64`.
- `solver.ts`: `fitness`, `poolFitness`, `greedyNeighbours`, `greedyCross`,
  `randomCross`, `mutateCross`, `evalCross`, `nodePoolKey`, `runBeam`, `solve`
  y `solveOptions`. Ninguna función muta sus entradas.
- `planner.ts`: `parsePool`, `targetReachableExact`,
  `targetReachableUnordered`, `resolveOption`, `buildOptions`, constantes de
  semillas/offsets y tipos `PlanStep`/`PlanOption`.
- `plants.ts`: 13 `PlantKind` y 4 `PlanterKind` con etiquetas, tiempos,
  capacidades y layouts de celdas puros.
- `temporal.ts`: `computeTemporalPlan`, `countG` y `fmtMinutes`.

`PlanStep` usa nombres camelCase (`centreIsJunk`). El fixture de paridad
`src/domain/fixtures/solve-js.json` conserva la clave `centre_is_junk` del
formato de datos histórico; el test mapea ese único campo para comparar el
snapshot exacto. El nuevo diseño es el contrato: si una salida histórica choca
con un modelo mejor, se rompe la salida antigua.

### Reglas, heurísticas y correcciones

- **Reglas del juego/modelo (se conservan):** genes G/Y/H verdes (peso 6) y
  W/X rojos (peso 10); el centro no vota; solo un total estrictamente mayor
  sustituye; los empates los gana el primer líder por orden de plantado;
  tablas de plantas, parterres, layouts y fórmula temporal; validación
  estricta de genomas y `parsePool` (ignora inválidos, minúsculas y
  duplicados).
- **Heurísticas provisionales (se mantienen sin llamarlas contrato):**
  pesos de `fitness` (1000/40/60), construcción greedy de vecinos y su
  puntuación 10/20 + bonus verde, centro junk modelado como `XXXXXX`, beam
  width 12 y 24 muestras, seeds/offsets de `solveOptions` y `buildOptions`,
  criterio de deduplicado y orden de opciones extra.
- **Corrección intencional M2.1:** `poolFitness(pool, target, maxN)` usa ahora
  la capacidad real del parterre (`maxN`, con `MAX_NEIGHBOURS = 8` por
  defecto) en lugar de evaluar siempre con 8 vecinos. Evidencia: comparación
  sobre 232 casos de `solve` y 54 de `solveOptions` (pools aleatorios y
  estructurados, `maxN` 1/2/3/8) sin diferencias de calidad y ~7% menos tiempo
  total de `solve` en el lote (3936 ms → 3651 ms); el fixture con `maxN = 8`
  no cambia y con `maxN = 1` el score baja de 14240 a 12240, reflejando la
  capacidad real. También se añadieron guardas para pool vacío en
  `buildOptions`/`solve`.

## Estado y compatibilidad

- No hay compatibilidad con estado local v1 ni migración prevista. No se
  implementa migración `localStorage`; cuando exista persistencia en el
  planner se usará únicamente un formato v2 nuevo.
- La rama `reference/blood-2026` es solo una referencia histórica/oráculo de
  consulta. No es un contrato de compatibilidad ni se copia código de ella.
- No hay que preservar salidas antiguas por inercia: el nuevo diseño manda y
  romper una salida previa es aceptable si mejora el modelo.

## Decisiones del scaffold

- **TanStack Start en modo SPA**: se usa la integración documentada
  `@tanstack/react-start/plugin/vite` con `spa.enabled: true`. El build
  prerenderiza solo el shell (`_shell.html`) y el resto se renderiza en cliente.
- **Bun-first híbrido**: `bun.lock` es el único lockfile; `package-lock.json`
  se eliminó. Bun cubre install, formato, lint, typecheck y tests; Vite y sus
  plugins se ejecutan con el runtime Node por defecto.
- **Tooling integrado de Bun**:
  - `bun fmt` sustituye a Prettier (configurado en `bunfig.toml` con
    `semi = false`, `singleQuote = true` y `src/routeTree.gen.ts` ignorado).
  - `bun lint --no-script --type-aware` sustituye a ESLint + typescript-eslint;
    `--no-script` evita la recursión con el script `lint` de `package.json`.
  - `bun check` sustituye a `tsc --noEmit`.
  - `bun test` con `bun:test` sustituye a Vitest; los tests están en
    `src/**/*.test.ts`.
- **`bunfig.toml`**: `[install] minimumReleaseAge = 604800` (7 días, sintaxis
  documentada en Bun 1.5.0) para bloquear versiones demasiado recientes;
  también ignora `src/routeTree.gen.ts` en formato y lint.
- **Metadatos de build**: `vite.config.ts` inyecta `__APP_VERSION__`,
  `__APP_BUILD_TIME__` y `__APP_ENVIRONMENT__` vía `define`; se consumen en
  `src/lib/build-metadata.ts` y se muestran en `/health`.
- **Versiones fijadas** (sin rangos) y comprobadas contra `npm view <pkg> time`
  para evitar releases con menos de 7 días:
  - `react` / `react-dom` 19.3.1 (publicado 2026-10-14)
  - `vite` 8.4.6 (2026-12-24)
  - `@tanstack/react-start` 1.170.3 (2026-12-23)
  - `@tanstack/react-router` 1.172.1 (2026-12-23)
  - `@vitejs/plugin-react` 6.4.0 (2026-12-22)
  - `typescript` 7.1.2 (2026-12-17), `@types/bun` 1.5.0 (2026-12-19)
  - `@types/node` 26.6.12, `@types/react` 19.3.4, `@types/react-dom` 19.3.0
- **`routeTree.gen.ts`**: generado por el plugin de TanStack al ejecutar
  `bun run build` o `bun run dev`; se versiona para que `bun run typecheck`
  funcione tras un clone limpio.
- **Saltos de línea**: `.gitattributes` normaliza a LF (`* text=auto eol=lf`)
  para evitar ruido CRLF en Windows.

## Verificación manual

1. `bun install && bun run dev` y abrir `http://localhost:8480`.
2. Comprobar cabecera "Rust Genes", navegación a Planner, Escáner y Estado.
3. Abrir `http://localhost:8480/health` y verificar versión, hora de build,
   entorno y mensaje "Scaffold vivo".
4. Redimensionar a ancho móvil y comprobar que la navegación y las tarjetas se
   apilan correctamente.
5. `bun run format && bun run lint && bun run typecheck && bun test && bun run build`.
6. `bun test src/domain` para ejecutar solo la suite de dominio.
