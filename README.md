# Rust Genes

Reescritura 2027 de Rust Genes: planner de cruce de genes y escáner. Este
repositorio arranca con el scaffold del milestone **M1**; todavía no contiene
lógica de dominio, OCR, ONNX, solver, WASM ni corpus.

## Stack

- TypeScript estricto (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`,
  `noUnusedParameters`, `exactOptionalPropertyTypes`).
- React 19 + Vite 8 + TanStack Start/Router en modo **SPA-first**
  (`tanstackStart({ spa: { enabled: true } })`), sin SSR en runtime.
- Estilos CSS propios ligeros (sin Tailwind ni shadcn todavía).
- Vitest para tests unitarios y ESLint 10 + typescript-eslint para lint.

## Requisitos

- Node.js >= 24 (desarrollado con Node 26.12.1 y npm 11.20.0).
- Windows con Chrome/Edge como objetivo inicial.

## Comandos

```bash
npm install          # instalar dependencias (usa package-lock.json)
npm run dev          # servidor de desarrollo en http://localhost:8480
npm run typecheck    # tsc --noEmit
npm test             # Vitest en modo run
npm run lint         # ESLint
npm run build        # build de producción SPA en dist/
npm run preview      # sirve el build en http://localhost:8480
```

El puerto de desarrollo y preview es **8480** con `strictPort: true` por
compatibilidad con la máquina de desarrollo.

## Rutas del scaffold

| Ruta       | Contenido                                                        |
| ---------- | ---------------------------------------------------------------- |
| `/`        | Inicio con cabecera "Rust Genes" y accesos a las secciones.      |
| `/planner` | Placeholder del planner de cruce de genes.                      |
| `/scanner` | Placeholder del escáner de inventario/genes.                     |
| `/health`  | Salud/dev: versión, hora de build, entorno y estado del scaffold. |

## Decisiones del scaffold

- **TanStack Start en modo SPA**: se usa la integración documentada
  `@tanstack/react-start/plugin/vite` con `spa.enabled: true`. El build
  prerenderiza solo el shell (`_shell.html`) y el resto se renderiza en cliente.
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
  - `vitest` 5.1.2 (2026-11-25)
  - `eslint` 10.17.0 (2026-12-11), `typescript-eslint` 8.77.0 (2026-12-21)
  - `typescript` 6.0.3 (2026-04-16): se evita TypeScript 7.1.2 porque
    `typescript-eslint` 8.x declara peer `typescript >=4.8.4 <6.1.0`; cuando
    haya soporte estable de TS 7 se actualizará.
- **routeTree.gen.ts**: generado por el plugin de TanStack al ejecutar
  `npm run build` o `npm run dev`; se versiona para que `npm run typecheck`
  funcione tras un clone limpio.
- **Testing**: Vitest en entorno Node con tests unitarios de utilidades reales
  (`src/lib/app-info.ts`, `src/lib/navigation.ts`). No se añaden todavía tests
  de componente/DOM ni Playwright.
- **ESLint**: configuración plana mínima con `@eslint/js` +
  `typescript-eslint` recommended; ignora `dist/`, `.output/`, `.vite/`,
  `node_modules/` y `src/routeTree.gen.ts`.

## Verificación manual

1. `npm install && npm run dev` y abrir `http://localhost:8480`.
2. Comprobar cabecera "Rust Genes", navegación a Planner, Escáner y Estado.
3. Abrir `http://localhost:8480/health` y verificar versión, hora de build,
   entorno y mensaje "Scaffold vivo".
4. Redimensionar a ancho móvil y comprobar que la navegación y las tarjetas se
   apilan correctamente.
5. `npm run typecheck && npm test && npm run lint && npm run build`.
