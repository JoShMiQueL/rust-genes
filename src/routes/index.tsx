import { Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: HomePage,
})

function HomePage() {
  return (
    <section className="page">
      <div className="hero">
        <p className="eyebrow">Reescritura 2027 · scaffold M1</p>
        <h1>Rust Genes</h1>
        <p className="lead">
          Base SPA-first en TypeScript estricto, React y TanStack Start. El
          dominio (planner genético y escáner) se incorporará en los siguientes
          milestones.
        </p>
        <div className="hero__actions">
          <Link to="/planner" className="button button--primary">
            Ir al Planner
          </Link>
          <Link to="/health" className="button">
            Ver estado del scaffold
          </Link>
        </div>
      </div>

      <div className="card-grid">
        <Link to="/planner" className="card card--link">
          <h2>Planner</h2>
          <p>
            Planificador de cruce de genes. La interfaz y la lógica de dominio
            llegarán en el milestone M2–M3.
          </p>
          <span className="card__cta">Abrir placeholder →</span>
        </Link>
        <Link to="/scanner" className="card card--link">
          <h2>Escáner</h2>
          <p>
            Captura y lectura de inventario y genes. Sin OCR ni modelos en este
            scaffold; se abordará en M4.
          </p>
          <span className="card__cta">Abrir placeholder →</span>
        </Link>
        <Link to="/health" className="card card--link">
          <h2>Estado</h2>
          <p>
            Ruta de salud/dev con versión de la app, hora de build, entorno y
            confirmación de que el scaffold está vivo.
          </p>
          <span className="card__cta">Comprobar salud →</span>
        </Link>
      </div>
    </section>
  )
}
