import {
  PLANTER_KINDS,
  planterLabel,
  planterNeighbours,
  planterSlots,
  type PlanterKind,
} from '../../../domain'

interface PlanterSelectorProps {
  readonly planter: PlanterKind
  readonly onChange: (planter: PlanterKind) => void
}

export function PlanterSelector({ planter, onChange }: PlanterSelectorProps) {
  return (
    <section className="planner-panel" aria-labelledby="planner-planter-title">
      <div className="planner-panel__head">
        <h2 id="planner-planter-title">Parterre</h2>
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
                {neighbours} {neighbours === 1 ? 'donante' : 'donantes'} ·{' '}
                {planterSlots(kind)} huecos
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
