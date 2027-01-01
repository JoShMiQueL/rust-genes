import { createFileRoute } from '@tanstack/react-router'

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
      <h1>Surface primitives</h1>
      <p className="lead">
        Structural specimens for the Rust-inspired surface layering model,
        iterated against in-game UI references. These are neutral test surfaces,
        not final Rust item cards, sidebars, or buttons; final components will
        be designed later from owner references.
      </p>

      <div className="grid gap-6">
        <section aria-labelledby="specimen-grain-panel">
          <h2
            id="specimen-grain-panel"
            className="mb-3 text-base font-semibold"
          >
            Grain-bearing container with opaque tiles
          </h2>
          <p className="mb-3 text-sm text-foreground-muted">
            The panel paints grain inside its own background. Opaque foreground
            tiles cover it, so no texture passes over them — matching the Rust
            inventory reference.
          </p>
          <div className="surface-panel p-4 sm:p-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => (
                <div
                  key={i}
                  className="surface-tile flex aspect-square flex-col justify-between p-3"
                >
                  <span className="text-xs text-foreground-muted">
                    tile {i + 1}
                  </span>
                  <span className="text-sm font-medium text-foreground">
                    Opaque specimen
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs text-foreground-muted">
              Grain is visible in this container area around the tiles.
            </p>
          </div>
        </section>

        <section aria-labelledby="specimen-sidebar">
          <h2 id="specimen-sidebar" className="mb-3 text-base font-semibold">
            Sidebar separation: color shift + cast shadow
          </h2>
          <p className="mb-3 text-sm text-foreground-muted">
            The sidebar separates from the content surface through a slightly
            darker shade and a black cast shadow thrown onto the content side.
          </p>
          <div className="surface-panel overflow-hidden">
            <div className="flex min-h-48">
              <aside className="surface-sidebar relative z-10 w-28 flex-none p-3 sm:w-36">
                <p className="text-xs font-semibold text-foreground">
                  Sidebar specimen
                </p>
                <p className="mt-1 text-xs text-foreground-muted">
                  Darker surface
                </p>
              </aside>
              <div className="flex-1 p-4">
                <p className="text-xs text-foreground-muted">
                  Content surface receiving the cast shadow.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {Array.from({ length: 3 }, (_, i) => (
                    <div key={i} className="surface-tile aspect-square p-2">
                      <span className="text-xs text-foreground-muted">
                        tile {i + 1}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="specimen-tokens">
          <h2 id="specimen-tokens" className="mb-3 text-base font-semibold">
            Theme tokens
          </h2>
          <p className="mb-3 text-sm text-foreground-muted">
            Static Tailwind v4 theme tokens are the source of truth. Plain CSS
            primitives consume them directly, while legacy shell/planner
            variables alias them for compatibility.
          </p>
          <ul className="grid gap-2 text-xs text-foreground-muted sm:grid-cols-2">
            <li className="flex items-center gap-2">
              <span className="inline-block size-5 rounded border border-edge bg-backdrop" />
              --color-backdrop-top → --color-backdrop, with grain composited in
              the background layer
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block size-5 rounded border border-edge bg-panel" />
              --color-panel: grain-bearing container surface
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block size-5 rounded border border-edge bg-tile" />
              --color-tile: opaque grain-free foreground surface
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block size-5 rounded border border-edge bg-sidebar" />
              --color-sidebar + --shadow-cast: shifted shade + black cast shadow
            </li>
          </ul>
        </section>
      </div>
    </section>
  )
}
