import { Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/planner')({
  head: () => ({
    meta: [{ title: 'Planner · Rust Genes' }],
  }),
  component: PlannerPage,
})

function PlannerPage() {
  return (
    <section className="page">
      <p className="eyebrow">Placeholder</p>
      <h1>Planner</h1>
      <p className="lead">
        Aquí vivirá el planificador de cruce de genes. Este milestone solo
        reserva la ruta y la navegación; no hay lógica de dominio todavía.
      </p>
      <div className="card placeholder-card">
        <h2>Próximamente</h2>
        <ul className="check-list">
          <li>Selección de genes objetivo y condiciones de cruce.</li>
          <li>Cálculo de rutas de cruce y probabilidades.</li>
          <li>Persistencia local de planes de trabajo.</li>
        </ul>
        <Link to="/" className="button">
          Volver al inicio
        </Link>
      </div>
    </section>
  )
}
