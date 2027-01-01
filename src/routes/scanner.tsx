import { Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/scanner')({
  head: () => ({
    meta: [{ title: 'Scanner · Rust Genes' }],
  }),
  component: ScannerPage,
})

function ScannerPage() {
  return (
    <section className="page">
      <p className="eyebrow">Placeholder</p>
      <h1>Scanner</h1>
      <p className="lead">
        The inventory and gene scanner will live here. No OCR, ONNX, or screen
        capture in this milestone.
      </p>
      <div className="card placeholder-card">
        <h2>Coming soon</h2>
        <ul className="check-list">
          <li>
            Client-side image capture and processing (WebGPU/worker in M4).
          </li>
          <li>Grid and inventory detection.</li>
          <li>Integration with the gene planner.</li>
        </ul>
        <Link to="/" className="button">
          Back to home
        </Link>
      </div>
    </section>
  )
}
