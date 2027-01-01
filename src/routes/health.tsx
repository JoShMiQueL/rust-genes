import { createFileRoute } from '@tanstack/react-router'
import { describeScaffoldHealth, formatBuildTime } from '../lib/app-info'
import { buildMetadata } from '../lib/build-metadata'

export const Route = createFileRoute('/health')({
  head: () => ({
    meta: [{ title: 'Health · Rust Genes' }],
  }),
  component: HealthPage,
})

function HealthPage() {
  const health = describeScaffoldHealth(buildMetadata)

  return (
    <section className="page">
      <p className="eyebrow">Diagnostics</p>
      <h1>Scaffold health</h1>
      <p className="lead">
        Health and development route to confirm that the application starts and
        that build metadata reaches the client.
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
          <dt>App version</dt>
          <dd>{buildMetadata.version}</dd>
        </div>
        <div className="meta-card">
          <dt>Build time (UTC)</dt>
          <dd>{formatBuildTime(buildMetadata.buildTime)}</dd>
        </div>
        <div className="meta-card">
          <dt>Build age</dt>
          <dd>{health.buildAge}</dd>
        </div>
        <div className="meta-card">
          <dt>Environment</dt>
          <dd>{buildMetadata.environment}</dd>
        </div>
      </dl>

      {health.issues.length > 0 && (
        <div className="card">
          <h2>Issues</h2>
          <ul className="check-list">
            {health.issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <h2>Checks</h2>
        <ul className="check-list">
          <li>React client mounted in the browser (SPA-first, no SSR).</li>
          <li>TanStack Router operational and navigation between routes.</li>
          <li>Build metadata injected by Vite.</li>
        </ul>
      </div>
    </section>
  )
}
