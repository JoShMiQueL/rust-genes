import { Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: HomePage,
})

function HomePage() {
  return (
    <section className="page">
      <div className="hero">
        <p className="eyebrow">2027 rewrite · M1 scaffold</p>
        <h1>Rust Genes</h1>
        <p className="lead">
          SPA-first foundation in strict TypeScript, React, and TanStack Start.
          The domain (gene planner and scanner) will be added in upcoming
          milestones.
        </p>
        <div className="hero__actions">
          <Link to="/planner" className="button button--primary">
            Go to Planner
          </Link>
          <Link to="/health" className="button">
            View scaffold health
          </Link>
        </div>
      </div>

      <div className="card-grid">
        <Link to="/planner" className="card card--link">
          <h2>Planner</h2>
          <p>
            Gene crossbreeding planner. The UI and domain logic will arrive in
            milestone M2–M3.
          </p>
          <span className="card__cta">Open placeholder →</span>
        </Link>
        <Link to="/scanner" className="card card--link">
          <h2>Scanner</h2>
          <p>
            Inventory and gene capture and reading. No OCR or models in this
            scaffold; planned for M4.
          </p>
          <span className="card__cta">Open placeholder →</span>
        </Link>
        <Link to="/health" className="card card--link">
          <h2>Health</h2>
          <p>
            Health/dev route with app version, build time, environment, and
            confirmation that the scaffold is alive.
          </p>
          <span className="card__cta">Check health →</span>
        </Link>
      </div>
    </section>
  )
}
