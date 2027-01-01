# AGENTS.md

Guía breve para agentes que trabajen en este repositorio (rama
`rewrite/2027-tanstack`).

## Requisitos

- Bun 1.5.0 (toolchain principal: install, fmt, lint, check, test).
- Node.js >= 24 (secundario: runtime/shebang para Vite, TanStack, wrangler y
  Playwright). No ejecutar `bun --bun vite` por defecto.

## Flujo de trabajo con Orca y Board

- El chat principal del usuario actúa como intake/triage/orquestación, no como
  implementador habitual. El usuario puede soltar ideas desordenadas en ese
  chat; el orquestador las convierte en tareas pequeñas y accionables.
- Board es la fuente compartida de verdad. El canal `work` es la cola de
  tareas ejecutables; usar texto autocontenido prefijado con `[rust-genes]` y
  labels útiles (`project=rust-genes`, `kind=...`, `priority=...`). El hilo
  `#237` del canal `rust-genes` queda para bitácora de milestones, decisiones
  y verificación.
- Cada tarea debe ser autocontenida: objetivo, contexto suficiente, archivos o
  áreas probables, restricciones, criterios de aceptación y verificación. Si
  una idea depende de otra, encadenarla con `--needs` o documentar la
  dependencia en el texto.
- Los workers se ejecutan siempre en contextos frescos. No reabrir ni reutilizar
  contextos de workers terminados, aunque hayan trabajado antes en el mismo
  milestone. Si aparece trabajo adicional, crear otra tarea y arrancar un
  worker nuevo.
- El orquestador asigna tareas deliberadamente. No dejar que varios workers
  tomen solos cambios de código que puedan colisionar; la auto-asignación por
  `claim` solo es aceptable para investigación o tareas claramente
  independientes.
- Para trabajo secuencial sobre esta misma rama, un worker fresco puede usar el
  workspace actual. Para PRs, trabajo paralelo o experimental con riesgo de
  colisión, usar worktrees separados y mergear explícitamente.
- Board no despacha trabajo por sí solo: encola y coordina. El chat/orquestador
  arranca workers frescos con `worker-start` cuando una tarea está lista y
  verifica sus resultados antes de reportar al usuario.
- Las decisiones permanentes de arquitectura, tooling o workflow deben quedar
  también aquí o en `README.md`; la bitácora de Board no sustituye a la
  documentación del repo.

## Flujo de PRs y revisión

### Modelo de ramas y política de merge

- Ningún PR de tarea va directamente a `main` ni a `master`.
- `rewrite/2027-tanstack` es la rama de integración temporal actual de la
  reescritura. Board `work` es la cola de tareas; cada tarea de implementación
  debe corresponder a una rama y un PR pequeño contra esta integración.
- `master` es solo histórica/de referencia: no recibe PRs de tarea ni se usa
  como base del desarrollo activo.
- `main` está reservada para una futura integración estable/pública; no hace
  falta crearla todavía.
- Cuando la reescritura se acepte, el PR/merge final desde la rama de
  integración hacia `main` es un punto de control de release; la revisión
  detallada ya se hizo de forma incremental en PRs pequeños. Después podrá
  introducirse una rama permanente `develop`/integración si hace falta.
- Los merges normales de PR usan merge commit salvo que el owner indique
  explícitamente lo contrario (nada de squash/rebase por defecto).
- Los merges siguen siendo seriales y requieren CI verde + revisión fresca +
  decisión del owner/orquestador.

### Procedimiento

- Naming recomendado de rama: `task/<board-id>-slug` (por ejemplo
  `task/373-github-pr-workflow`).
- Los commits directos a la rama de integración quedan reservados para
  bootstrap/emergencias; el camino normal es rama + PR.
- El worker implementador trabaja en un contexto fresco, hace commits limpios,
  push de su rama, abre el PR contra `rewrite/2027-tanstack` y no lo mergea.
- Tras abrir el PR, el orquestador arranca un worker revisor completamente
  fresco que solo recibe el número/enlace del PR y revisa diff, tests y
  adherencia a `AGENTS.md`/`README.md` sin conocer el razonamiento del
  implementador. Instrucciones del revisor:
  - Contexto fresco y solo lectura: no modifica archivos, no hace commits, no
    hace push, no mergea y no aprueba en nombre del usuario (el mismo usuario
    no puede aprobar sus propios PR). Reporta approve/request-changes o
    comentarios por el canal de workers.
  - Puede inspeccionar con `gh pr view <n>`, `gh pr diff <n>`,
    `gh pr checks <n>` o `gh pr checkout <n>` en su propio worktree fresco
    (sin reutilizar el del implementador), y ejecutar la verificación local
    sobre ese checkout.
  - Tampoco mergea ni cambia configuración del repositorio.
- Tras un merge, las ramas restantes se rebasan sobre la integración y
  repiten checks.
- Al terminar, borrar worktrees y ramas usadas.
- CI (`.github/workflows/ci.yml`) ejecuta `bun run format`, `bun run lint`,
  `bun run typecheck`, `bun test` y `bun run build` en cada PR/push a
  `rewrite/2027-tanstack`.
- CodeRabbit está configurado como revisor externo adicional mediante
  `.coderabbit.yaml` (revisión automática e incremental en inglés, perfil
  `chill`, sin auto-aprobación, sin aprobación del autor, sin early access,
  `enable_free_tier: true` y `auto_pause_after_reviewed_commits: 0` para que
  los pushes posteriores no pausen las revisiones incrementales). La GitHub App
  ya está instalada y autorizada por el owner con `JoShMiQueL/rust-genes`
  seleccionado; la integración funciona al menos a nivel de webhook/bot y
  CodeRabbit completó su primera revisión del PR #2 usando Repository YAML y
  perfil CHILL (dos hallazgos menores de baja prioridad, ambos aplicados).
  `.coderabbit.yaml` todavía no está mergeado en la rama de integración porque
  forma parte del PR #2.
- Decisión del owner: usar CodeRabbit solo en su capacidad gratuita/open-source.
  No habilitar uso de pago, pay-as-you-go, Deep Scan, CodeRabbit Agent,
  suscripciones, asientos, compromisos ni métodos de pago; no hay uso de pago
  activado ni métodos de pago registrados. Los agentes nunca deben habilitar
  productos de pago ni facturación de CodeRabbit. Según el footer del bot y la
  documentación pública actual, las revisiones de repositorios
  públicos/open-source son gratuitas; no asumir que son ilimitadas: los
  metadatos de la primera revisión completada del PR #2 indican que esta
  cuenta/plan usó un cupo incluido de 1 revisión por hora y quedaron 0
  restantes tras esa revisión. Las revisiones gratuitas pueden estar limitadas
  por límites de tasa o cupo según el plan y la documentación vigente;
  verificar antes de asumirlo.
- CodeRabbit es un revisor externo adicional y nunca sustituye al revisor
  interno fresco; sus comentarios son orientativos y no aprueban PRs en nombre
  del owner. El merge sigue requiriendo CI verde + revisión fresca interna +
  decisión del owner/orquestador.
- Branch protection para `rewrite/2027-tanstack`: está **activa** en
  `JoShMiQueL/rust-genes` (repositorio ahora público) tras aprobación del
  owner: required status check `verify` con `strict: true`, required PR reviews
  con `required_approving_review_count: 0` y `dismiss_stale_reviews: true`,
  `enforce_admins: false`, force pushes deshabilitados y deletions
  deshabilitadas. Los agentes no deben cambiar esta configuración; cualquier
  cambio requiere decisión del owner. El gating de merge sigue siendo además de
  proceso: CI verde + revisión fresca interna + decisión del
  owner/orquestador (CodeRabbit no cuenta como aprobación).
  - Comando de referencia de la configuración activa (ya aplicado; no
    re-ejecutar sin decisión del owner):

    ```bash
    gh api --method PUT repos/JoShMiQueL/rust-genes/branches/rewrite%2F2027-tanstack/protection \
      --input - <<'EOF'
    {
      "required_status_checks": {
        "strict": true,
        "contexts": ["verify"]
      },
      "enforce_admins": false,
      "required_pull_request_reviews": {
        "required_approving_review_count": 0,
        "dismiss_stale_reviews": true
      },
      "restrictions": null,
      "allow_force_pushes": false,
      "allow_deletions": false
    }
    EOF
    ```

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
  `bun test src/domain` ejecuta dominio,
  `bun test src/features/planner` el planner y
  `bun test src/domain/solver-benchmark.test.ts` el benchmark/regresión.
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

## Referencia histórica y alcance

- La rama `reference/blood-2026` solo documenta reglas del juego y sirve como
  oráculo histórico de consulta; no es un contrato de comportamiento ni se
  copia código de ella.
- No existe compatibilidad con la implementación anterior ni con estado
  persistido antiguo: no se leen claves antiguas, no se implementa migración
  de `localStorage` y la persistencia del planner usa solo el formato v2
  nuevo (`rustgenes.app.v2`).
- El nuevo diseño manda: romper una salida previa es aceptable si mejora el
  modelo; no preservar comportamiento por inercia.
- Evitar terminología de la etapa anterior en código y documentación activos;
  usar `reference`, `oracle`, `baseline`, `game rules`, `fixture` o una
  descripción concreta.

## Convenciones del scaffold y dominio

- Stack: TypeScript estricto + React + Vite + TanStack Start/Router en modo SPA.
- Dominio puro en `src/domain/`: sin DOM, sin HTML strings, sin localStorage,
  sin fechas ni aleatoriedad global. La API pública sale de
  `src/domain/index.ts`.
- Tipos categóricos: no usar `enum` de TypeScript. Los catálogos cerrados se
  definen con arrays u objetos `as const` y el tipo se deriva con
  `(typeof ...)[number]` o `keyof` (`MATCH_MODES`/`MatchMode`,
  `GENE_CHARS`/`GeneChar`, `PLANT_KINDS`/`PlantKind`,
  `PLANTER_KINDS`/`PlanterKind`, `MINUTE_ROUNDINGS`/`MinuteRounding`,
  `GENOME_PARSE_ERROR_KINDS`/`GenomeParseErrorKind`,
  `PLANNER_NOTICE_TONES`/`PlannerNoticeTone`, `APP_ROUTE_PATHS`/
  `AppRoutePath`). Los guards y la UI deben usar esas constantes (y
  `MATCH_MODE_LABELS`/`MATCH_MODE_DESCRIPTIONS` con
  `as const satisfies Record<MatchMode, string>`) en vez de duplicar listas de
  literales.
- Las uniones discriminadas de acciones/eventos/variantes con payload
  (`PlannerAction`, `CalculationOutcome`, `PlanterCell`) no son catálogos y se
  mantienen como uniones TypeScript normales; no convertirlas en pseudo-enums.
- `MatchMode = (typeof MATCH_MODES)[number]` (`exact` | `any-order`): en
  `exact` la calidad principal es `matches`; en `any-order` es
  `multisetOverlap`. El cruce sigue siendo posicional; el solver alinea el
  multiconjunto objetivo con el centro y los donantes. `Solution`/`PlanOption`
  llevan `mode` y `matched` es la puntuación del objetivo en ese modo.
- El pool se canonicaliza internamente por `genomeKey` ascendente y sin
  duplicados (`canonicalizePool`); `parsePool` conserva el orden de inserción
  solo para presentación. Permutar el pool no debe cambiar solución, opciones
  ni pasos resueltos. El orden de donantes dentro de un paso sí es semántico.
- Temporal en minutos continuos con `factor = 1 + 0.25*G`; no truncar
  intermedios. El redondeo es solo presentación (`fmtMinutes`/`roundMinutes`
  con `floor`, `round` o `ceil`).
- Las reglas del juego (pesos, cruce, empates, plantas/parterres/tiempos) se
  conservan; las heurísticas del solver (fitness 1000/40/60, greedy 10/20 +
  bonus verde, beam 12/24, seeds/offsets y cartera de opciones) son decisiones
  de diseño provisionales y deben revisarse con evidencia del benchmark.
- `poolFitness(pool, target, maxN = MAX_NEIGHBOURS, mode = 'exact')` usa la
  capacidad real del parterre y el modo de objetivo.
- Planner (M3a) en `src/features/planner/`: estado con `useReducer` y
  selectores puros en `model/`, componentes accesibles en `components/` y CSS
  propio con prefijo `.planner-` en `planner.css`. `planner-engine.ts` es la
  única capa que llama a `buildOptions` (con `planterNeighbours(planter)` y
  `matchMode`); no duplicar lógica de dominio en componentes.
- Invalidación del planner: pool, target, generaciones, `matchMode` y
  `planter` limpian resultado/selección/paso; `plant` no invalida. El
  `inputKey` incluye pool canonical (sin orden de inserción), target,
  generaciones, modo, parterre y `PLANNER_SOLVER_VERSION = 1` (exportado desde
  `src/domain/planner.ts`); `isResultFresh` comprueba ambos.
- Persistencia del planner: solo inputs durables en
  `rustgenes.app.v2` con `schemaVersion: 2`; nunca resultados, notices,
  borradores ni selección. Hidratar solo en cliente, guardar con debounce de
  ~200 ms tras hidratar y capturar errores de storage; JSON corrupto/parcial o
  enums inválidos caen a defaults. No leer claves antiguas.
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
