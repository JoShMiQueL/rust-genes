import { Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: HomePage,
})

function HomePage() {
  return (
    <section className="page">
      <div className="hero">
        <p className="eyebrow">2027 rewrite</p>
        <h1>Rust Genes</h1>
        <p className="lead">
          Gene crossbreeding planner for Rust, built as an SPA in strict
          TypeScript, React, and TanStack Start. The scanner will arrive in a
          later milestone.
        </p>
        <div className="hero__actions">
          <Link to="/planner" className="button button--primary">
            Go to Planner
          </Link>
          <Link to="/health" className="button">
            View app health
          </Link>
        </div>
      </div>

      <div className="card-grid">
        <Link to="/planner" className="card card--link">
          <h2>Planner</h2>
          <p>
            Gene crossbreeding planner: pool, target, generations, planter
            layouts, generation timeline, and harvest timing.
          </p>
          <span className="card__cta">Open planner →</span>
        </Link>
        <Link to="/scanner" className="card card--link">
          <h2>Scanner</h2>
          <p>
            Inventory and gene capture and reading. No OCR or models yet;
            planned for a later milestone.
          </p>
          <span className="card__cta">Open scanner →</span>
        </Link>
        <Link to="/health" className="card card--link">
          <h2>Health</h2>
          <p>
            Health/dev route with app version, build time, environment, and
            confirmation that the app is alive.
          </p>
          <span className="card__cta">Check health →</span>
        </Link>
      </div>
    </section>
  )
}
