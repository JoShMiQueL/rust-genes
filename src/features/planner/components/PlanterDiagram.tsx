import type { PlanterDiagram as PlanterDiagramModel } from '../model/planter-diagram'

interface PlanterDiagramProps {
  readonly diagram: PlanterDiagramModel
  /** When true, renders the donor genomes inside donor cells (step context). */
  readonly showGenomes?: boolean
}

/**
 * Lightweight CSS/HTML diagram of a planter layout. The diagram itself is not
 * interactive: keyboard navigation stays on the timeline strip and step
 * buttons. Meaning is conveyed through text captions and order numbers, never
 * through color alone. The visual grid is hidden from assistive technology
 * and replaced by a plain-language summary that carries the same information
 * (including the exact genomes to plant when a step is shown).
 */
export function PlanterDiagram({
  diagram,
  showGenomes = false,
}: PlanterDiagramProps) {
  return (
    <figure className="planner-diagram" data-planter={diagram.kind}>
      <div
        className="planner-diagram__grid"
        aria-hidden="true"
        style={{
          gridTemplateColumns: `repeat(${diagram.columns}, minmax(0, 1fr))`,
        }}
      >
        {diagram.cells.map((cell) => {
          const classes = [
            'planner-diagram__cell',
            `planner-diagram__cell--${cell.role}`,
          ]
          if (cell.role === 'donor' && !cell.used) {
            classes.push('planner-diagram__cell--unused')
          }
          return (
            <span key={cell.key} className={classes.join(' ')}>
              <span className="planner-diagram__caption">
                {cell.role === 'donor' && cell.donorOrder !== null ? (
                  <>
                    <span className="planner-diagram__order">
                      {cell.donorOrder}
                    </span>{' '}
                    Donor
                  </>
                ) : (
                  cell.caption
                )}
              </span>
              {showGenomes && cell.genome && (
                <span className="planner-diagram__genome">{cell.genome}</span>
              )}
              {cell.role === 'donor' && !cell.used && (
                <span className="planner-diagram__unused-label">unused</span>
              )}
            </span>
          )
        })}
      </div>
      <figcaption>
        <span className="planner-sr-only">{diagram.summary}</span>
        {/* The legend is a visual decoding aid for the swatch colors; AT users
            already receive the full plain-language summary above. */}
        <span className="planner-diagram__legend" aria-hidden="true">
          <span className="planner-diagram__legend-item">
            <span className="planner-diagram__swatch planner-diagram__swatch--centre" />
            Centre (plant first)
          </span>
          <span className="planner-diagram__legend-item">
            <span className="planner-diagram__swatch planner-diagram__swatch--donor" />
            Donors in numbered order
          </span>
          <span className="planner-diagram__legend-item">
            <span className="planner-diagram__swatch planner-diagram__swatch--empty" />
            No plant
          </span>
        </span>
      </figcaption>
    </figure>
  )
}
