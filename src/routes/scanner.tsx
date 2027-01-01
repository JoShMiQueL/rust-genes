import { Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/scanner')({
  head: () => ({
    meta: [{ title: 'Escáner · Rust Genes' }],
  }),
  component: ScannerPage,
})

function ScannerPage() {
  return (
    <section className="page">
      <p className="eyebrow">Placeholder</p>
      <h1>Escáner</h1>
      <p className="lead">
        Aquí vivirá el escáner de inventario y genes. Sin OCR, ONNX ni captura
        de pantalla en este milestone.
      </p>
      <div className="card placeholder-card">
        <h2>Próximamente</h2>
        <ul className="check-list">
          <li>
            Captura y procesado de imagen en cliente (WebGPU/worker en M4).
          </li>
          <li>Detección de grids e inventario.</li>
          <li>Integración con el planner de genes.</li>
        </ul>
        <Link to="/" className="button">
          Volver al inicio
        </Link>
      </div>
    </section>
  )
}
