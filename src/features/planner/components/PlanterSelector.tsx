import {
  PLANTER_KINDS,
  planterLabel,
  planterNeighbours,
  planterSlots,
  type PlanterKind,
} from '../../../domain'
import { buildPlanterDiagram } from '../model/planter-diagram'
import { PlanterDiagram } from './PlanterDiagram'

interface PlanterSelectorProps {
  readonly planter: PlanterKind
  readonly onChange: (planter: PlanterKind) => void
}

export function PlanterSelector({ planter, onChange }: PlanterSelectorProps) {
  const selectedDiagram = buildPlanterDiagram(planter)
  return (
    <section className="planner-panel" aria-labelledby="planner-planter-title">
      <div className="planner-panel__head">
        <h2 id="planner-planter-title">Planter</h2>
      </div>
      <div
        className="planner-planter-grid"
        role="group"
        aria-labelledby="planner-planter-title"
      >
        {PLANTER_KINDS.map((kind) => {
          const neighbours = planterNeighbours(kind)
          return (
            <button
              key={kind}
              type="button"
              className="planner-planter-option"
              aria-pressed={planter === kind}
              onClick={() => onChange(kind)}
            >
              <span className="planner-planter-option__label">
                {planterLabel(kind)}
              </span>
              <span className="planner-planter-option__meta">
                {neighbours} {neighbours === 1 ? 'donor' : 'donors'} ·{' '}
                {planterSlots(kind)} slots
              </span>
            </button>
          )
        })}
      </div>
      <div className="planner-planter-reference">
        <h3 className="planner-planter-reference__title">
          Planting layout: {planterLabel(planter)}
        </h3>
        <PlanterDiagram diagram={selectedDiagram} />
        <p className="planner-hint">
          The centre plant goes in the centre cell first; donors fill the
          numbered slots in order. The same diagram appears in each generation
          step with the exact genomes to plant.
        </p>
      </div>
    </section>
  )
}
