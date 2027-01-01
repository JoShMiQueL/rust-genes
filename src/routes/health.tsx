import { createFileRoute } from '@tanstack/react-router'
import {
  describeScaffoldHealth,
  formatBuildTime,
} from '../lib/app-info'
import { buildMetadata } from '../lib/build-metadata'

export const Route = createFileRoute('/health')({
  head: () => ({
    meta: [{ title: 'Estado · Rust Genes' }],
  }),
  component: HealthPage,
})

function HealthPage() {
  const health = describeScaffoldHealth(buildMetadata)

  return (
    <section className="page">
      <p className="eyebrow">Diagnóstico</p>
      <h1>Estado del scaffold</h1>
      <p className="lead">
        Ruta de salud y desarrollo para confirmar que la aplicación arranca y
        que los metadatos de build llegan al cliente.
      </p>

      <div
        className={`status-banner ${
          health.alive ? 'status-banner--ok' : 'status-banner--warn'
        }`}
        role="status"
      >
        <span className="status-dot" aria-hidden="true" />
        <div>
          <strong>{health.label}</strong>
          <p>{health.summary}</p>
        </div>
      </div>

      <dl className="meta-grid">
        <div className="meta-card">
          <dt>Versión de la app</dt>
          <dd>{buildMetadata.version}</dd>
        </div>
        <div className="meta-card">
          <dt>Hora de build (UTC)</dt>
          <dd>{formatBuildTime(buildMetadata.buildTime)}</dd>
        </div>
        <div className="meta-card">
          <dt>Antigüedad del build</dt>
          <dd>{health.buildAge}</dd>
        </div>
        <div className="meta-card">
          <dt>Entorno</dt>
          <dd>{buildMetadata.environment}</dd>
        </div>
      </dl>

      {health.issues.length > 0 && (
        <div className="card">
          <h2>Incidencias</h2>
          <ul className="check-list">
            {health.issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <h2>Comprobaciones</h2>
        <ul className="check-list">
          <li>Cliente React montado en el navegador (SPA-first, sin SSR).</li>
          <li>Router de TanStack operativo y navegación entre rutas.</li>
          <li>Metadatos de build inyectados por Vite.</li>
        </ul>
      </div>
    </section>
  )
}
