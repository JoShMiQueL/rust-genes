# AGENTS.md

Guía breve para agentes que trabajen en este repositorio (rama
`rewrite/2027-tanstack`).

## Comandos de verificación

Ejecutar antes de cerrar cualquier cambio:

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

`npm run build` también regenera `src/routeTree.gen.ts` cuando se añaden o
cambian rutas en `src/routes/`; si `typecheck` falla tras crear una ruta nueva,
ejecuta `npm run build` (o `npm run dev` brevemente) y vuelve a comprobar.

## Desarrollo

- `npm run dev` sirve en `http://localhost:8480` (puerto fijo, `strictPort`).
- `npm run preview` sirve el build SPA en el mismo puerto.
- `npm test` usa Vitest (`vitest.config.ts`, entorno Node). Los tests están en
  `src/**/*.test.ts`.
- `npm run lint` usa ESLint 10 con configuración plana en `eslint.config.js`.

## Convenciones del scaffold (M1)

- No copiar código de la rama `legacy/blood-2026`; la reescritura es desde cero
  y sin WebAssembly como arquitectura.
- Stack: TypeScript estricto + React + Vite + TanStack Start/Router en modo SPA.
- No añadir Tailwind/shadcn, OCR, ONNX, solver, WASM ni corpus sin acuerdo de
  milestone.
- Las versiones de `package.json` están fijadas sin rangos; antes de subir una
  dependencia, comprobar `npm view <pkg> time` y evitar versiones publicadas
  hace menos de 7 días.
- `typescript` está en 6.0.3 por compatibilidad con `typescript-eslint` 8.x
  (peer `<6.1.0`); revisar cuando TS 7 tenga soporte estable en el linter.
- Los metadatos de build (`__APP_VERSION__`, `__APP_BUILD_TIME__`,
  `__APP_ENVIRONMENT__`) se inyectan en `vite.config.ts` y se declaran en
  `src/vite-env.d.ts`.
