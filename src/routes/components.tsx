import { createFileRoute } from '@tanstack/react-router'
import { useState, type CSSProperties } from 'react'

export const Route = createFileRoute('/components')({
  head: () => ({
    meta: [{ title: 'Components · Rust Genes' }],
  }),
  component: ComponentsPage,
})

type GradientVariant = {
  readonly key: string
  readonly label: string
  readonly modifier: string
  readonly copy: string
}

const smoothGradientVariant = {
  key: 'smooth',
  label: 'A · smooth baseline',
  modifier: 'item-card--smooth',
  copy: 'Current continuous gradient (#40403D → #2E2E2A). Control specimen: the diffuse look the owner wants to move away from.',
} as const

const posterizedRefinementVariants = [
  {
    key: 'posterized',
    label: 'B · original broad steps (control)',
    modifier: 'item-card--posterized',
    copy: 'Control: four broad tonal bands with the strongest adjacent jumps. Owner feedback: closest direction, but too abrupt and too widely spaced.',
  },
  {
    key: 'posterized-tonal-close',
    label: 'B1 · tonal-close broad steps',
    modifier: 'item-card--posterized-tonal-close',
    copy: 'Keeps four broad bands, but reduces adjacent jumps to roughly 3 RGB units inside the reference tile’s narrow warm-neutral tonal range.',
  },
  {
    key: 'posterized-spatial-close',
    label: 'B2 · spatially-close narrow steps',
    modifier: 'item-card--posterized-spatial-close',
    copy: 'Keeps the original contrast family and endpoints, but divides the tile into ten narrower bands for a much finer vertical rhythm.',
  },
  {
    key: 'posterized-soft-close',
    label: 'B3 · combined soft-close steps',
    modifier: 'item-card--posterized-soft-close',
    copy: 'Main candidate: ten reference-like quantized plateaus spanning only RGB(56,56,54) to RGB(46,46,43), mostly 1-unit adjacent jumps rather than graphic stripes.',
  },
] as const

const squareB3RefinementVariants = [
  {
    key: 'b3-progressive-caps',
    label: 'B3P1 · progressive plateaus + solid 4px caps (main candidate)',
    modifier: 'item-card--b3-progressive',
    copy: 'Main candidate: the inner item surface is a perfectly square borderless tile at its original size (radius 0, no stroke of any kind). Exactly 4px solid #1E2021 bands are added above and below that surface as extra visual space, and eleven low-contrast plateaus compress progressively from 14% at the top to 5% near the bottom of the full interior.',
  },
  {
    key: 'b3-uniform-caps',
    label: 'B3P2 · uniform plateaus + solid 4px caps (control)',
    modifier: 'item-card--b3-progressive item-card--b3-uniform',
    copy: 'Control: identical structure — original-size square interior plus additive 4px #1E2021 caps — but the interior keeps the original even 10% B3 plateaus so the progressive rhythm of the main candidate can be judged against it.',
  },
] as const

const additionalGradientVariants = [
  {
    key: 'banded-fine',
    label: 'C · fine banding',
    modifier: 'item-card--banded-fine',
    copy: 'Smooth base gradient plus fine hard horizontal banding (2px light stripe every 6px). Tests scanline-like color banding over a continuous ramp.',
  },
  {
    key: 'hybrid',
    label: 'D · hybrid steps + narrow bands',
    modifier: 'item-card--hybrid',
    copy: 'Hybrid: three broad posterized steps with subtle narrow bands inside each step, combining readable stepping with texture.',
  },
  {
    key: 'heavy',
    label: 'E · heavy rust treatment',
    modifier: 'item-card--heavy',
    copy: 'Heavier Rust-like treatment: coarse posterized steps, stronger dark band contrast, and procedural grain composited into the tile paint.',
  },
] as const

const itemSpecimens = [
  {
    name: 'Gene sample',
    meta: 'item tile surface',
    state: 'default',
    stateClass: '',
    glyphClass: 'item-card__glyph--leaf',
  },
  {
    name: 'Clone crate',
    meta: 'item tile surface',
    state: 'hover',
    stateClass: 'is-hovered',
    glyphClass: '',
  },
  {
    name: 'Seed vessel',
    meta: 'item tile surface',
    state: 'focus',
    stateClass: 'is-focused',
    glyphClass: 'item-card__glyph--round',
  },
  {
    name: 'Planter cache',
    meta: 'item tile surface',
    state: 'active',
    stateClass: 'is-active',
    glyphClass: 'item-card__glyph--bars',
  },
] as const

const craftRows = [
  {
    label: 'Low quality bag',
    meta: 'crafting row specimen',
    state: 'default',
    stateClass: '',
    iconClass: '',
  },
  {
    label: 'High quality bag',
    meta: 'crafting row specimen',
    state: 'hover',
    stateClass: 'is-hovered',
    iconClass: 'craft-row__icon--red',
  },
  {
    label: 'High quality crate',
    meta: 'crafting row specimen',
    state: 'focus',
    stateClass: 'is-focused',
    iconClass: 'craft-row__icon--brass',
  },
  {
    label: 'Weapon barrel',
    meta: 'crafting row specimen',
    state: 'active',
    stateClass: 'is-active',
    iconClass: 'craft-row__icon--slate',
  },
] as const

const workshopStates = [
  { state: 'default', stateClass: '' },
  { state: 'hover', stateClass: 'is-hovered' },
  { state: 'focus', stateClass: 'is-focused' },
  { state: 'active', stateClass: 'is-active' },
] as const

function GradientVariantSpecimen({ variant }: { variant: GradientVariant }) {
  return (
    <div>
      <p className="mb-1 font-mono text-xs font-semibold uppercase tracking-wide text-foreground">
        {variant.label}
      </p>
      <p className="specimen-note mb-2">{variant.copy}</p>
      <div className="grid max-w-md grid-cols-2 gap-3">
        <button type="button" className={`item-card ${variant.modifier}`}>
          <span className="item-card__media" aria-hidden="true">
            <span className="item-card__glyph" />
          </span>
          <span>
            <span className="item-card__name">Sample</span>
            <span className="item-card__state">live</span>
          </span>
        </button>
        <button
          type="button"
          className={`item-card ${variant.modifier} is-hovered`}
        >
          <span className="item-card__media" aria-hidden="true">
            <span className="item-card__glyph" />
          </span>
          <span>
            <span className="item-card__name">Sample</span>
            <span className="item-card__state">hover</span>
          </span>
        </button>
      </div>
    </div>
  )
}

function SquareB3Tile({
  modifier,
  state,
}: {
  readonly modifier: string
  readonly state: string
}) {
  return (
    <button type="button" className={`item-card ${modifier}`}>
      <span className="item-card__cap" aria-hidden="true" />
      <span className="item-card__body">
        <span className="item-card__media" aria-hidden="true">
          <span className="item-card__glyph" />
        </span>
        <span>
          <span className="item-card__name">Sample</span>
          <span className="item-card__state">{state}</span>
        </span>
      </span>
      <span className="item-card__cap" aria-hidden="true" />
    </button>
  )
}

function SquareB3VariantSpecimen({ variant }: { variant: GradientVariant }) {
  return (
    <div>
      <p className="mb-1 font-mono text-xs font-semibold uppercase tracking-wide text-foreground">
        {variant.label}
      </p>
      <p className="specimen-note mb-2">{variant.copy}</p>
      <div className="grid max-w-lg grid-cols-2 items-start gap-3">
        <SquareB3Tile modifier={variant.modifier} state="plain" />
        <SquareB3Tile
          modifier={`${variant.modifier} is-hovered`}
          state="hover"
        />
      </div>
    </div>
  )
}

const CAP_GRAIN_TREATMENTS = [
  {
    key: 'flat',
    label: 'flat',
    copy: 'Control: plain #1E2021 color + alpha only, no grain compositing.',
  },
  {
    key: 'inherited',
    label: 'inherited / global grain',
    copy: 'Caps pick up the exact same procedural grain layer as the app backdrop and panels (same turbulence frequency and 180px tile), as if the background grain passed over them.',
  },
  {
    key: 'dedicated',
    label: 'dedicated cap grain',
    copy: 'Grain composited specifically into the cap paint: finer, higher-contrast noise tuned to stay perceptible inside a 4px-high strip.',
  },
] as const

type CapGrainTreatment = (typeof CAP_GRAIN_TREATMENTS)[number]['key']

function ComponentsPage() {
  const [capOpacity, setCapOpacity] = useState(80)
  const [capGrain, setCapGrain] = useState<CapGrainTreatment>('dedicated')
  const [capGrainIntensity, setCapGrainIntensity] = useState(100)
  return (
    <section className="page">
      <p className="eyebrow">Design system</p>
      <h1>Rust menu primitives</h1>
      <p className="lead">
        Iterative specimens for the Rust-inspired shell and inventory visual
        language. These are design-system primitives built from text and simple
        CSS shapes, not final inventory functionality or copied game assets.
      </p>

      <div className="grid gap-8">
        <section aria-labelledby="specimen-item-card">
          <h2 id="specimen-item-card" className="mb-3 text-base font-semibold">
            Item tile/card surface
          </h2>
          <p className="specimen-note mb-3">
            Exact opaque gradient: #40403D at the top to #2E2E2A at the bottom.
            The 5px hard top/bottom treatment is implemented as inner bands,
            which best matches the reference tiles without diffuse shadows.
            Hover, focus, and active are live states; the visible specimens add
            matching simulated classes so the states can be compared at once.
          </p>
          <div className="surface-panel p-4 sm:p-5">
            <div className="specimen-state-grid">
              {itemSpecimens.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  className={`item-card ${item.stateClass}`}
                >
                  <span className="item-card__media" aria-hidden="true">
                    <span className={`item-card__glyph ${item.glyphClass}`} />
                  </span>
                  <span>
                    <span className="item-card__name">{item.name}</span>
                    <span className="item-card__meta">{item.meta}</span>
                    <span className="item-card__state">{item.state}</span>
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-4 text-xs text-foreground-muted">
              The surrounding panel remains grain-bearing; opaque cards cover
              the grain beneath them.
            </p>
          </div>
        </section>

        <section aria-labelledby="specimen-gradient-experiment">
          <h2
            id="specimen-gradient-experiment"
            className="mb-3 text-base font-semibold"
          >
            Experiment — banded/posterized item gradients
          </h2>
          <p className="specimen-note mb-3">
            Design experiment comparing deliberate stepped treatments for the
            item-tile vertical gradient. Terminology: color banding means the
            visible stripes; a posterized/stepped gradient replaces smooth
            interpolation with discrete tonal steps; hard-stop gradients are the
            CSS technique (two color stops at the same position). Variant A is
            the smooth control; B is the original posterized control, B1–B3
            refine it toward softer and closer bands, and C–E explore adjacent
            banding ideas. Every card is interactive and each variant also shows
            a simulated hover so state coherence can be compared across
            treatments.
          </p>
          <div className="surface-panel p-4 sm:p-5">
            <div className="grid gap-5">
              <GradientVariantSpecimen variant={smoothGradientVariant} />
              <div>
                <h3 className="mb-2 text-sm font-semibold">
                  B refinement family — softer/closer steps
                </h3>
                <p className="specimen-note mb-3">
                  The original B remains as the control beside three focused
                  refinements, grouped compactly so tonal closeness and spatial
                  closeness can be compared directly.
                </p>
                <div className="posterized-refine-grid">
                  {posterizedRefinementVariants.map((variant) => (
                    <GradientVariantSpecimen
                      key={variant.key}
                      variant={variant}
                    />
                  ))}
                </div>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold">
                  Square borderless B3 refinement — progressive plateaus + solid
                  4px caps
                </h3>
                <p className="specimen-note mb-3">
                  Owner correction: all border, outline, and selection-stroke
                  experiments are removed. The inner item surface keeps its
                  original square dimensions — perfectly borderless, radius 0 —
                  and the progressive B3 plateaus fill that entire interior
                  (14/13/12/11/10/9/8/7/6/5/5% rhythm). Exactly 4px solid
                  #1E2021 bands are additional visual space above and below the
                  inner surface, in the tile’s normal flow, so nothing shifts or
                  overlaps the specimen grid even though the total tile is
                  taller. The uniform-plateau control uses identical caps. The
                  right tile in each pair is a simulated hover.
                </p>
                <div className="cap-tuning-control">
                  <label
                    htmlFor="cap-opacity-slider"
                    className="cap-tuning-control__label"
                  >
                    Cap opacity: {capOpacity}%
                  </label>
                  <input
                    id="cap-opacity-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={capOpacity}
                    onChange={(event) =>
                      setCapOpacity(Number(event.target.value))
                    }
                  />
                  <p className="specimen-note mt-1">
                    Live visual tuning control for the additive top/bottom caps
                    only — a design-lab experiment, not a final design-system
                    control. It adjusts the alpha of the #1E2021 cap bands so
                    they blend with whatever is behind them; inner surface,
                    plateaus, and geometry are untouched.
                  </p>
                </div>
                <fieldset className="cap-grain-control">
                  <legend className="cap-tuning-control__label">
                    Cap grain treatment (experimental)
                  </legend>
                  <div className="cap-grain-control__options">
                    {CAP_GRAIN_TREATMENTS.map((treatment) => (
                      <label
                        key={treatment.key}
                        className="cap-grain-control__option"
                      >
                        <input
                          type="radio"
                          name="cap-grain-treatment"
                          value={treatment.key}
                          checked={capGrain === treatment.key}
                          onChange={() => setCapGrain(treatment.key)}
                        />
                        <span>{treatment.label}</span>
                      </label>
                    ))}
                  </div>
                  <p className="specimen-note mt-1">
                    {
                      CAP_GRAIN_TREATMENTS.find(
                        (treatment) => treatment.key === capGrain,
                      )?.copy
                    }
                  </p>
                  {capGrain === 'dedicated' && (
                    <div className="cap-tuning-control mt-2">
                      <label
                        htmlFor="cap-grain-intensity-slider"
                        className="cap-tuning-control__label"
                      >
                        Grain intensity: {capGrainIntensity}%
                      </label>
                      <input
                        id="cap-grain-intensity-slider"
                        type="range"
                        min={0}
                        max={200}
                        step={5}
                        value={capGrainIntensity}
                        onChange={(event) =>
                          setCapGrainIntensity(Number(event.target.value))
                        }
                      />
                    </div>
                  )}
                  <div
                    className={`cap-grain-strip cap-grain-strip--${capGrain}`}
                    style={
                      {
                        '--item-cap-opacity': `${capOpacity / 100}`,
                        '--cap-grain-strength': `${capGrainIntensity / 100}`,
                      } as CSSProperties
                    }
                    aria-hidden="true"
                  >
                    <span className="cap-grain-strip__band" />
                    <span className="cap-grain-strip__zoom">
                      <span className="cap-grain-strip__band" />
                    </span>
                  </div>
                  <p className="specimen-note mt-1">
                    Strip preview: the 4px cap at real size above a 5× magnified
                    copy, so grain character can be judged without squinting.
                    This is experimental visual tuning, not a final
                    design-system API.
                  </p>
                </fieldset>
                <div
                  className={`posterized-refine-grid cap-grain--${capGrain}`}
                  style={
                    {
                      '--item-cap-opacity': `${capOpacity / 100}`,
                      '--cap-grain-strength': `${capGrainIntensity / 100}`,
                    } as CSSProperties
                  }
                >
                  {squareB3RefinementVariants.map((variant) => (
                    <SquareB3VariantSpecimen
                      key={variant.key}
                      variant={variant}
                    />
                  ))}
                </div>
              </div>
              {additionalGradientVariants.map((variant) => (
                <GradientVariantSpecimen key={variant.key} variant={variant} />
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="specimen-sidebar-panel">
          <h2
            id="specimen-sidebar-panel"
            className="mb-3 text-base font-semibold"
          >
            Sidebar panel surface
          </h2>
          <p className="specimen-note mb-3">
            Exact sidebar gradient: #242424 at the top to #321410 at the bottom.
            Separation now uses a lighter cast shadow than the previous heavy
            black edge while keeping the sidebar visually ahead of the content
            surface.
          </p>
          <div className="sidebar-demo">
            <aside className="sidebar-panel">
              <p className="sidebar-panel__title">Crafting</p>
              {craftRows.slice(0, 2).map((row) => (
                <button key={row.label} type="button" className="craft-row">
                  <span
                    className={`craft-row__icon ${row.iconClass}`}
                    aria-hidden="true"
                  />
                  <span>
                    <span className="craft-row__label">{row.label}</span>
                    <span className="craft-row__meta">{row.meta}</span>
                  </span>
                </button>
              ))}
              <div className="sidebar-panel__spacer" />
              <div className="workshop-frame">
                <button type="button" className="workshop-button">
                  <span className="workshop-button__icon" aria-hidden="true" />
                  Workshop
                </button>
              </div>
            </aside>
            <div className="sidebar-content">
              <p className="text-xs text-foreground-muted">
                Adjacent grain-bearing content surface receiving the lighter
                cast shadow.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {itemSpecimens.slice(0, 3).map((item) => (
                  <div
                    key={item.name}
                    className="surface-tile aspect-square p-3"
                  >
                    <span className="text-xs text-foreground-muted">
                      opaque tile
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="specimen-craft-row">
          <h2 id="specimen-craft-row" className="mb-3 text-base font-semibold">
            Sidebar crafting row/card
          </h2>
          <p className="specimen-note mb-3">
            Compact rectangular rows with square icon placeholders, hard inner
            bands, condensed uppercase labels, and visible state treatment.
          </p>
          <div className="sidebar-panel max-w-xl">
            <div className="specimen-stack">
              {craftRows.map((row) => (
                <button
                  key={row.label}
                  type="button"
                  className={`craft-row ${row.stateClass}`}
                >
                  <span
                    className={`craft-row__icon ${row.iconClass}`}
                    aria-hidden="true"
                  />
                  <span>
                    <span className="craft-row__label">{row.label}</span>
                    <span className="craft-row__meta">
                      {row.state} · {row.meta}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="specimen-workshop-button">
          <h2
            id="specimen-workshop-button"
            className="mb-3 text-base font-semibold"
          >
            Workshop-style button
          </h2>
          <p className="specimen-note mb-3">
            Wide, square, muted control with a hard-edged dark frame, uppercase
            condensed typography, and a simple crossed-tools CSS glyph. States
            are shown side by side and remain interactive.
          </p>
          <div className="specimen-state-grid">
            {workshopStates.map((button) => (
              <div key={button.state} className="workshop-frame">
                <button
                  type="button"
                  className={`workshop-button ${button.stateClass}`}
                >
                  <span className="workshop-button__icon" aria-hidden="true" />
                  Workshop
                </button>
                <p className="mt-2 text-center font-mono text-xs uppercase tracking-wide text-foreground-muted">
                  {button.state}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="specimen-tokens">
          <h2 id="specimen-tokens" className="mb-3 text-base font-semibold">
            Theme tokens
          </h2>
          <p className="specimen-note mb-3">
            Static Tailwind v4 theme tokens now carry surfaces, accents, and
            hard shadows. Legacy shell/planner variables only alias those
            tokens, avoiding a second source of truth.
          </p>
          <ul className="grid gap-2 text-xs text-foreground-muted sm:grid-cols-2">
            <li className="flex items-center gap-2">
              <span className="inline-block size-5 rounded border border-edge bg-backdrop" />
              --color-backdrop: flat near-black global backdrop
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block size-5 rounded border border-edge bg-item-top" />
              --color-item-top → --color-item-bottom plus --shadow-item-hard
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block size-5 rounded border border-edge bg-sidebar-bottom" />
              --color-sidebar-top → --color-sidebar-bottom plus --shadow-cast
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block size-5 rounded border border-edge bg-accent" />
              --color-accent* tokens for actions, active tabs, and focus
            </li>
          </ul>
        </section>
      </div>
    </section>
  )
}
