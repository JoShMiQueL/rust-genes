# Rust Genes

Reescritura 2027 de Rust Genes: planner de cruce de genes y escáner. El
repositorio incluye el scaffold **M1**, el toolchain Bun-first **M1.5**, la
librería de dominio pura **M2** con sus revisiones de diseño **M2.1** y
**M2.2**, y el planner completo **M3a**/**M3b** (inputs, opciones, viabilidad,
resumen temporal, timeline de generaciones con detalle de paso, diagramas de
parterre y acciones de guardar/recalcular), el núcleo puro del scanner **M4.1**,
el shell de captura/controlador **M4.2**, el motor OCR **M4.3** en worker y la
lectura end-to-end diagnóstica **M4.4** (estructura + OCR + parsers +
estabilidad/dedup). Todavía no hay harness de corpus, validación golden ni
integración con el planner.

## Stack

- TypeScript estricto (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`,
  `noUnusedParameters`, `exactOptionalPropertyTypes`).
- React 19 + Vite 8 + TanStack Start/Router en modo **SPA-first**
  (`tanstackStart({ spa: { enabled: true } })`), sin SSR en runtime.
- Estilos CSS propios + **Tailwind CSS 4** (integración oficial
  `@tailwindcss/vite`, setup CSS-first) para el design system iterativo con
  referencia Rust; el planner conserva su CSS propio y ambos coexisten. Hay un
  laboratorio de componentes en la ruta `/components`. Sin shadcn todavía.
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
  el build sigue siendo portable/static y apto para Cloudflare.

## Flujo de PRs y CI

### Modelo de ramas y política de merge

- `rewrite/2027-tanstack` es la rama de integración activa de la reescritura
  y el destino de los PRs de tarea. La orquestación de Orca (runs, tareas y
  workers) con worktrees gestiona el trabajo; cada tarea de implementación
  sale de una rama `task/<id>-slug` y un PR pequeño contra la integración.
- `master` es histórica/de referencia. `main` queda reservada para la futura
  integración estable/pública.
- Cuando la reescritura se acepte, el merge final desde la integración hacia
  `main` es un punto de control de release, con la revisión detallada ya
  hecha de forma incremental en PRs pequeños.
- Los merges de PR usan merge commit por defecto, son seriales y requieren CI
  verde + revisión fresca + decisión del owner/orquestador.

### Procedimiento

- Los workers usan contextos frescos y Devin CLI directo con el modelo exacto
  `swe-2-1-low`. Implementación y revisión son seriales en el checkout
  canónico del repositorio; las ramas y los PRs dan el aislamiento.
- El implementador abre el PR; el orquestador arranca después un revisor
  fresco de solo lectura que solo recibe el PR. El revisor inspecciona con
  `gh pr view`, `gh pr diff`, `gh pr checks` o `gh pr checkout`, ejecuta la
  verificación local y reporta approve/request-changes o comentarios; el
  orquestador mergea.
- Los merges son seriales: tras cada merge se rebasean las demás ramas, se
  repiten los checks y se borran las ramas de tarea mergeadas.
- `.github/workflows/ci.yml` ejecuta en `ubuntu-24.04` (Node 24 + Bun 1.5.0):
  `bun install --frozen-lockfile`, `bun run format`, `bun run lint`,
  `bun run typecheck`, `bun test` y `bun run build`.
- `.github/pull_request_template.md` recuerda incluir la tarea de referencia,
  summary, test plan, riesgo/rollback y notas para el revisor (en inglés).
- CodeRabbit es un revisor externo orientativo configurado en
  `.coderabbit.yaml` (revisión automática e incremental en inglés, perfil
  `chill`, sin auto-aprobación, `enable_free_tier: true`). El owner gestiona
  la GitHub App, la cuenta, la configuración y la facturación; el uso se
  mantiene en la capacidad gratuita/open-source. Las revisiones gratuitas de
  OSS pueden estar limitadas por tasa o cupo; si se omiten las automáticas se
  puede pedir `@coderabbitai review` manualmente. Sus comentarios son
  orientativos: la revisión interna fresca sigue siendo la puerta de merge.
- Branch protection activa en `rewrite/2027-tanstack` tras aprobación del
  owner: required status check `verify` con `strict: true`, force pushes y
  deletions deshabilitados. Los cambios de esa configuración requieren
  decisión del owner. Los detalles están en `AGENTS.md`.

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

| Ruta       | Contenido                                                                                       |
| ---------- | ----------------------------------------------------------------------------------------------- |
| `/`        | Inicio con cabecera "Rust Genes" y accesos a las secciones.                                     |
| `/planner` | Planner completo M3b: inputs, cálculo, opciones y resultados.                                   |
| `/scanner` | Scanner local: captura, upload, simulación, lectura end-to-end diagnóstica y debug estructural. |
| `/health`  | Salud/dev: versión, hora de build, entorno y estado del scaffold.                               |

## Planner (M3a/M3b)

`/planner` es una feature real en `src/features/planner/`:

- **Estado**: `useReducer` + selectores puros en `model/` (`types.ts`,
  `initial-state.ts`, `planner-reducer.ts`, `planner-selectors.ts`,
  `planner-engine.ts`, `planner-persistence.ts`). Los componentes están en
  `components/` y los estilos propios con prefijo `.planner-` en `planner.css`.
- **Inputs**: pool de genes único y normalizado (se muestra en orden de
  inserción; el solver canonicaliza internamente), target custom con presets
  `GGGYYY` (God clone), `GGYYYY` (Más cosecha) y `GGGGYY` (Más rápido),
  generaciones 1..12 (default 6, clamp con aviso), planta (13 `PLANT_SPECS`,
  default `Hemp`), parterre (4 tipos, default `Large3x3`) y modo `exact` /
  `any-order` (default `exact`).
- **Cálculo**: «Calcular plan» llama a `calculatePlan`, que usa
  `buildOptions(pool, target, generations, planterNeighbours(planter),
matchMode)` de forma síncrona. El resultado guarda `inputKey`, la versión
  `PLANNER_SOLVER_VERSION = 1` y las opciones; se selecciona la opción 0.
  Cada tarjeta muestra `Opción N`, `matched/6` (o `matched/6 letras` en
  any-order), el genoma con letras verdes/rojas como texto real,
  generaciones, marca de ruta extra y de «ya está en el pool». La opción
  seleccionada muestra un resumen mínimo con resultado final y número de
  pasos. Para la opción seleccionada se muestran además un **panel de
  viabilidad** (coherente con el modo `exact`/`any-order`, que explica en
  texto plano si el target es alcanzable, logrado o inalcanzable con el pool
  actual) y un **resumen temporal** basado en `computeTemporalPlan` (tiempo
  total hasta la generación final, maduración/fructificación/ripeo de la
  cosecha, factores de genes verdes y el caso de cero pasos cuando el mejor
  gen ya está en el pool). Además, la opción seleccionada muestra una
  **timeline de generaciones** navegable: cada paso es un botón con genoma
  resultado y puntuación, y el detalle del paso activo enseña el genoma
  central (incluido el caso de centro junk sin genoma padre), los donantes en
  orden semántico de plantado, el genoma resultante y la puntuación `matched`
  en el modo activo. Se puede navegar con ratón o teclado (flechas
  izquierda/derecha, Home/End con la timeline enfocada); los planes de cero
  pasos (gen ya en el pool) muestran un mensaje claro sin timeline. El paso
  actual se reinicia al cambiar de opción y nunca se persiste. Además, cada
  parterre tiene un **diagrama de plantado accesible** construido a partir de
  `PLANTER_LAYOUTS` del dominio (sin duplicar layouts en componentes): el
  selector de parterre muestra la disposición de referencia y el detalle de
  cada paso muestra el mismo diagrama con los genomas exactos a plantar
  (centro primero, donantes en orden numerado, huecos vacíos y slots no
  usados marcados). El diagrama no depende solo del color: cada celda tiene
  caption de texto y numeración visible; la cuadrícula visual se oculta de
  la tecnología asistiva y se sustituye por un resumen accesible en texto
  plano que incluye los genomas exactos a plantar en cada slot cuando hay
  paso, más una leyenda visual.
  Los helpers puros de vista (`planter-diagram.ts` en `model/`) traducen el
  layout del dominio a un view-model con geometría de filas/columnas y texto
  accesible, y están cubiertos por tests para los cuatro tipos de parterre.
  El detalle del paso incluye además un bloque **«Guardar en el pool»** con
  dos acciones: «Guardar resultado en el pool» añade el genoma resultado del
  paso visto como inventario y limpia los resultados actuales (porque el pool
  cambió, se muestra un aviso explicativo), y «Guardar y recalcular» guarda y
  relanza el cálculo a través de `calculatePlan` dejando al usuario en un
  estado recién calculado (o con un error claro si el cálculo no puede
  ejecutarse). Los genomas ya presentes en el pool no se añaden dos veces:
  el botón informa de que el genoma ya está en el pool y no altera nada. Las
  acciones se deshabilitan cuando no hay resultado fresco, cuando el plan es
  de cero pasos (el gen ya está en el pool) o cuando el paso no es válido;
  solo el pool como input durable se persiste tras guardar, nunca resultados
  ni selección.
- **Pulido M3b de resultados**: el panel de viabilidad muestra una insignia de
  texto con el estado (`Target achieved` / `Target reachable` / `Target
unreachable`) para que el significado no dependa del color; la puntuación
  se etiqueta de forma explícita y consistente como `N/6 slots` en `exact`
  y `N/6 letters` en `any-order`; la timeline explica que cada generación es
  un botón enfocable además del atajo de flechas; la región viva del
  detalle de paso anuncia solo un resumen compacto (generación, resultado y
  puntuación) en vez de releer todo el bloque; y la tabla temporal se
  desplaza horizontalmente en anchos estrechos en lugar de romper el layout.
- **Invalidación y freshness**: cambiar pool, target, generaciones,
  `matchMode` o `planter` limpia resultado/selección/paso y muestra «Cambios
  sin calcular». Cambiar `plant` no invalida porque no afecta al solver.
  `inputKey` incluye el pool canonical (independiente del orden de
  inserción), target, generaciones, modo, parterre y versión del solver;
  `isResultFresh` comprueba `inputKey` y `solverVersion`.
- **Persistencia v2**: clave `rustgenes.app.v2`, envelope
  `{ schemaVersion: 2, planner: { pool, target, generations, plant, planter,
matchMode } }`. Solo se persisten inputs durables (nunca resultados,
  notices, borradores ni selección), con guards estrictos: JSON corrupto,
  parcial o enums inválidos caen a defaults sin lanzar. La hidratación ocurre
  solo en cliente y el guardado usa debounce de ~200 ms tras hidratar, con
  `try/catch` en `getItem`/`setItem`. No se leen claves antiguas ni hay
  migración.

## Scanner (M4.1/M4.2/M4.3/M4.4 diagnóstico)

`/scanner` es un shell funcional de captura y lectura end-to-end en
`src/features/scanner/`: estructura + OCR + parsers + estabilidad/dedup, aún
sin integración con el planner ni validación golden de corpus:

- **Fuentes**: `frame-source.ts` define la abstracción `ScannerFrameSource` y
  tres fuentes: captura display-media iniciada solo por gesto explícito
  (`getDisplayMedia`, objetivo ~8 fps y ciclo start/stop), imagen subida para
  verificación manual y simulación determinística con frames sintéticos
  generados en código (sin corpus). La simulación sigue siendo solo
  estructural: los frames sintéticos no llevan texto renderizado, así que el
  camino OCR end-to-end se ejercita como lecturas en blanco; la evidencia
  real viene de uploads/capturas manuales.
- **Controlador**: `scanner-controller.ts` mantiene el estado
  idle/requesting-permission/capture-active/scanning/simulation/error, consume
  un frame por tick (~125 ms), evita solapar scans de estructura con
  backpressure one-in-flight, y gestiona cambio de fuente, reset, errores y fin
  del stream. No llama parsers ni OCR en su tick.
- **Modelo puro**: `model/` conserva la detección de lattice, selección azul,
  ocupación, parsers y estabilidad/dedup de M4.1. El controlador solo invoca
  `scanFrameStructure`; la UI no duplica esa lógica.
- **UI**: controles accesibles, preview local, copy de privacidad (frames no se
  suben ni persisten), overlay/depuración de lattice/selección/ocupación y
  anuncios `aria-live`. Los resultados y frames son transitorios: no hay
  persistencia ni aceptación al pool.
- **OCR M4.3**: `ocr/` implementa un Web Worker de módulo con
  `onnxruntime-web` 1.31.1 y artefactos PP-OCRv6 tiny oficiales Apache-2.0
  servidos desde `public/models`. La inicialización descarga los artefactos
  locales, verifica byte size y SHA-256 contra el manifiesto, carga el
  diccionario, crea detector+recognizer probando WebGPU y cayendo a WASM, y
  reporta progreso/backend/error. `ort.env.wasm.numThreads = 1`; los binarios
  WASM de ORT se consumen mediante imports de assets npm/Vite y no se
  commitean como artefactos sueltos. Un worker que falla de forma fatal se
  descarta y se recrea al reintentar; la confianza CTC es una probabilidad
  softmax real y el ancho de entrada del recognizer está acotado (320 px)
  para evitar tensores sin límite en regiones fusionadas muy anchas.
- **Lectura end-to-end M4.4**: `scan-session.ts` conecta las piezas en una
  bomba de lectura. La estructura sigue escaneando cada tick sin bloquearse;
  la OCR corre asíncrona con un solo ciclo en vuelo (banda de genes, luego
  cantidad), sin colas. La geometría de crops vive centralizada en
  `model/crops.ts`: la banda de genes es geometría proporcional al frame de
  referencia 1920x1080 — **provisional**, validada solo con corpus 1080p y
  pendiente de re-medición con corpus multi-resolución en M4.5 — y la crop de
  cantidad se deriva de los bounds de la celda seleccionada, no de
  coordenadas fijas. Los resultados OCR se validan al volver: se descartan
  tras cambio de fuente, movimiento de celda, pérdida de grid o reset de
  sesión. Las bandas en blanco (sin etiqueta "Genetics" ni genes parseables)
  limpian la lectura para que la estabilidad se reinicie. La cantidad asume
  1 solo cuando la celda está ocupada y no se lee número (comportamiento del
  oracle). La UI muestra lectura actual, progreso de estabilidad, texto OCR
  crudo de depuración, errores de scan/motor separados de los errores de
  captura, scans aceptados de la sesión, control de mute y feedback de audio
  WebAudio local (tono de aceptado, tono distinto para duplicados). El botón
  "Reset scan session" limpia pending/accepted/lecturas: `acceptedKeys` son
  de sesión, así que tras un reset la misma planta puede aceptarse de nuevo.
  Los scans aceptados son solo display: no hay integración con planner, no
  hay persistencia ni inserción automática al pool.
- **Proveniencia de modelos**: `public/models/ppocrv6-tiny-manifest.json` y
  `src/features/scanner/ocr/model-manifest.ts` registran nombres, tamaños,
  SHA-256, repositorios upstream PaddlePaddle, revisiones exactas y notas de
  procedencia. `APACHE-2.0.txt` y `NOTICE` acompañan la redistribución. Las
  capturas/corpus en `training/` y los artefactos históricos en `www/` siguen
  ignorados y fuera del repo público.

## Dominio (M2 / M2.1 / M2.2)

La API pública está en `src/domain/index.ts`:

- `types.ts`: `SLOTS = 6`, `GENE_COUNT = 5`, `MAX_NEIGHBOURS = 8`,
  `GeneChar`, `GeneIndex`, `Genome` (tupla de 6 slots), `MATCH_MODES` /
  `MatchMode`, `DEFAULT_MATCH_MODE`, `MATCH_MODE_LABELS` y
  `MATCH_MODE_DESCRIPTIONS`.
- `genetics.ts`: `parseGenome`/`tryParseGenome`/`formatGenome`,
  `crossbreedSlot`/`crossbreed`, `matches`, `countLetter`, `multisetOverlap`,
  `matchScore`, `isGoalReached`, `genomeKey`, `weight10`, `isGreen` y
  `JUNK_GENOME`.
- `rng.ts`: SplitMix64 exacto con BigInt (`Rng.next`, `below`, `shuffle`),
  `wrapU64` y `addU64`.
- `solver.ts`: `fitness`, `poolFitness`, `greedyNeighbours`, `greedyCross`,
  `randomCross`, `mutateCross`, `evalCross`, `nodePoolKey`,
  `canonicalizePool`, `unorderedCoverage`, `runBeam`, `solve` y `solveOptions`.
  Todas aceptan `MatchMode` donde corresponde y ninguna muta sus entradas.
- `planner.ts`: `parsePool`, `targetReachableExact`,
  `targetReachableUnordered`, `targetReachable`, `resolveOption`,
  `buildOptions`, constantes de semillas/offsets y tipos
  `PlanStep`/`PlanOption` (con `mode`).
- `plants.ts`: 13 `PlantKind` y 4 `PlanterKind` con etiquetas, tiempos,
  capacidades y layouts de celdas puros.
- `temporal.ts`: `computeTemporalPlan`, `greenFactor`, `countG`,
  `roundMinutes` y `fmtMinutes`.

### Tipos y catálogos

- No se usa `enum` de TypeScript en el repositorio. Los catálogos cerrados se
  definen como arrays u objetos `as const` y el tipo se deriva de ellos:
  `MATCH_MODES` → `MatchMode`, `GENE_CHARS` → `GeneChar`, `PLANT_KINDS` →
  `PlantKind`, `PLANTER_KINDS` → `PlanterKind`, `MINUTE_ROUNDINGS` →
  `MinuteRounding`, `GENOME_PARSE_ERROR_KINDS` → `GenomeParseErrorKind`,
  `PLANNER_NOTICE_TONES` → `PlannerNoticeTone` y `APP_ROUTE_PATHS` →
  `AppRoutePath`.
- `MATCH_MODE_LABELS` y `MATCH_MODE_DESCRIPTIONS` están tipados con
  `as const satisfies Record<MatchMode, string>` y son la fuente única para
  la UI de modos; los guards usan las constantes (`MATCH_MODES`,
  `PLANT_KINDS`, `PLANTER_KINDS`) en vez de repetir literales.
- Las uniones discriminadas de acciones/eventos o variantes con payload
  (`PlannerAction`, `CalculationOutcome`, `PlanterCell`) no son catálogos de
  valores: se mantienen como uniones TypeScript normales y no se convierten en
  pseudo-enums.

### Modos de objetivo

- **`exact`**: el objetivo es la posición exacta de los 6 slots; la calidad
  principal es `matches(genome, target)`.
- **`any-order`**: el objetivo es el multiconjunto de letras del target en
  cualquier orden; la calidad principal es `multisetOverlap(genome, target)`.
  El cruce sigue siendo posicional (cada slot vota por separado), pero el
  solver construye una disposición deseada del multiconjunto alineada con el
  centro y la disponibilidad de donantes, y puntúa cada resultado por overlap.
- `Solution` y `PlanOption` exponen `mode`; `matched` es la puntuación del
  objetivo en ese modo (posiciones exactas o solapamiento de multiconjunto).
  `resolveOption` calcula `matched` de cada paso con el modo de la solución.

### Orden del pool

`parsePool` conserva el orden de inserción solo para presentación. El solver
canonicaliza internamente el pool por `genomeKey` ascendente y sin duplicados
(`canonicalizePool`), y `resolveOption` canonicaliza igual antes de resolver
índices. Permutar el pool de entrada produce la misma solución, opciones y
pasos resueltos; el orden físico de los donantes dentro de un paso sí es
semántico porque desempata votos.

### Modelo temporal

Los tiempos se calculan en minutos continuos con
`factor = 1 + 0.25*G = (4 + G) / 4`: `toCross = 21 / factor`,
`donorAt = t + 16 / factor`, `crossDuration = crossPlant / factor`,
`matureDuration = maturePlant / finalFactor`,
`fruitingDuration = fruitingPlant / finalFactor`. No se truncan intermedios
en el modelo; el redondeo es solo de presentación en `fmtMinutes` /
`roundMinutes` (`floor`, `round` por defecto o `ceil`). No hay evidencia de
ticks discretos en el juego, así que el modelo continuo es el valor por
defecto.

### Reglas, heurísticas y correcciones

- **Reglas reales del juego (se conservan):** genes G/Y/H/W/X y 6 slots;
  verdes G/Y/H con peso 6 y rojos W/X con peso 10; el centro no vota; una
  letra solo reemplaza si supera estrictamente el peso del centro; empates por
  orden físico de plantado; capacidades/geometría de parterres, tablas de
  plantas y fórmula temporal; validación estricta de genomas y `parsePool`.
- **Heurísticas provisionales del solver (decisiones de diseño, no
  contrato):** pesos de `fitness` (1000/40/60), construcción greedy de
  vecinos (10/20 + bonus verde y relleno protegido para no empeorar el
  resultado), centro junk modelado como `XXXXXX`, beam width 12 y 24
  muestras, cartera de `solveOptions` (3 seeds + half/quarter), ruta extra de
  `buildOptions` (+4 generaciones, seed+99991, límite 3) y deduplicado.
- **Correcciones intencionales:**
  - `poolFitness(pool, target, maxN, mode)` evalúa con la capacidad real del
    parterre (`maxN`, default 8). Comparación M2.1: 232 casos de `solve` y 54
    de `solveOptions` sin diferencias de calidad y ~7% menos tiempo total.
  - El relleno greedy solo añade un donante si mejora el resultado real del
    cruce; evita el sabotaje de rellenos rojos y hace coherente `any-order`.
  - Auditoría M2.2 de variantes: `beam 8/16` perdió calidad (-14 matched en
    336 casos, 0.44x tiempo); `beam 16/32` ganó +4 matched con 1.81x tiempo;
    `beam 16/24` +2 matched con 1.30x; cambios de pesos de `fitness` no
    alteraron resultados; quitar el bonus verde empeoró (-1 matched, +6
    generaciones). Se mantienen 12/24 y 1000/40/60 como decisión de diseño
    provisional. La cartera de `solveOptions` mejoró el mejor resultado frente
    a una sola seed en 31/288 casos (0 peores, ~3.2x coste) y la ruta extra de
    `buildOptions` mejoró 7/288 casos (0 peores, 9 opciones extra, ~2.8x
    coste); se mantienen provisionalmente.
  - Guardas para pool vacío en `buildOptions`/`solve`; `targetReachable`
    elige cobertura exacta o matching bipartito según el modo.

## Estado y alcance

- No existe compatibilidad con la implementación anterior ni con estado
  persistido antiguo: no se leen claves antiguas, no se implementa migración
  de `localStorage` y la persistencia del planner usa solo el formato v2
  nuevo (`rustgenes.app.v2`).
- La rama `reference/blood-2026` solo documenta reglas del juego y sirve como
  oráculo histórico de consulta; no se copia código de ella.
- El nuevo diseño manda: romper una salida previa es aceptable si mejora el
  modelo.
- Los tests de dominio son vectores de reglas del juego, regresión del solver
  actual y la suite de benchmarks `src/domain/solver-benchmark.test.ts`; no se
  mantienen snapshots de salidas arbitrarias antiguas.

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
4. Abrir `http://localhost:8480/planner`, añadir genes al pool, probar presets
   y target custom, modo exact/any-order, generaciones, planta y los cuatro
   tipos de parterre, pulsar «Calcular plan» y seleccionar opciones con
   teclado/ratón.
5. Recorrer la timeline de generaciones con los botones de paso y con
   flechas/Home/End sobre la tira enfocada; comprobar el detalle de paso, el
   diagrama de plantado y las acciones «Guardar resultado en el pool» y
   «Guardar y recalcular».
6. Cambiar un input relevante tras calcular y comprobar que se limpian los
   resultados y aparece «Cambios sin calcular»; recargar y comprobar que se
   restauran solo los inputs desde `rustgenes.app.v2`.
7. Redimensionar a ancho móvil y comprobar que la navegación, el formulario,
   las opciones, la timeline y la tabla temporal se apilan o se desplazan
   correctamente sin romper el layout.
8. `bun run format && bun run lint && bun run typecheck && bun test && bun run build`.
9. `bun test src/domain` para dominio, `bun test src/features/planner` para el
   planner y `bun test src/domain/solver-benchmark.test.ts` para el benchmark.
