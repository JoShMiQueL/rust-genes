import { Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/components')({
  head: () => ({
    meta: [{ title: 'Components · Rust Genes' }],
  }),
  component: ComponentsPage,
})

function ComponentsPage() {
  return (
    <section className="page">
      <p className="eyebrow">Design system</p>
      <h1>Component lab</h1>
      <p className="lead">
        A playground for the Rust-inspired design system, built iteratively with
        Tailwind CSS against in-game UI references. Components will land here
        one at a time as they are designed and reviewed.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-[#3b3b38] bg-[#1e1e1d] p-5">
          <h2 className="text-base font-semibold text-[#ece9e4]">
            Theme foundation
          </h2>
          <p className="mt-2 text-sm text-[#a39e95]">
            Dark gradient background from #252524 to #0D0D0D with a subtle
            procedural grain overlay, inspired by the Rust in-game UI. Use this
            page to check contrast, texture, and readability.
          </p>
        </div>
        <div className="rounded-xl border border-[#3b3b38] bg-[#1e1e1d] p-5">
          <h2 className="text-base font-semibold text-[#ece9e4]">
            Coming next
          </h2>
          <ul className="mt-2 list-disc pl-5 text-sm text-[#a39e95]">
            <li>Buttons, cards, and panels matched to Rust UI references.</li>
            <li>Planner and scanner components migrated incrementally.</li>
            <li>Shared Tailwind theme tokens for the palette.</li>
          </ul>
        </div>
      </div>

      <div className="card placeholder-card">
        <h2>Nothing final yet</h2>
        <p>
          This slice only establishes the lab page and the global background.
          Final Rust-style buttons and cards are intentionally not designed yet;
          they will be iterated component by component.
        </p>
        <Link to="/" className="button">
          Back to home
        </Link>
      </div>
    </section>
  )
}
