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
 * through color alone, and the full layout is summarised for screen readers.
 */
export function PlanterDiagram({
  diagram,
  showGenomes = false,
}: PlanterDiagramProps) {
  return (
    <figure
      className="planner-diagram"
      role="img"
      aria-label={diagram.summary}
      data-planter={diagram.kind}
    >
      <div
        className="planner-diagram__grid"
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
      <figcaption className="planner-diagram__legend">
        <span className="planner-diagram__legend-item">
          <span
            className="planner-diagram__swatch planner-diagram__swatch--centre"
            aria-hidden="true"
          />
          Centre (plant first)
        </span>
        <span className="planner-diagram__legend-item">
          <span
            className="planner-diagram__swatch planner-diagram__swatch--donor"
            aria-hidden="true"
          />
          Donors in numbered order
        </span>
        <span className="planner-diagram__legend-item">
          <span
            className="planner-diagram__swatch planner-diagram__swatch--empty"
            aria-hidden="true"
          />
          No plant
        </span>
      </figcaption>
    </figure>
  )
}
