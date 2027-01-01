import { MATCH_MODE_LABELS } from '../../../domain'
import {
  VIABILITY_STATUS_LABELS,
  type ViabilitySummary,
} from '../model/planner-insights'

interface ViabilityPanelProps {
  readonly summary: ViabilitySummary
}

export function ViabilityPanel({ summary }: ViabilityPanelProps) {
  return (
    <section
      className={`planner-viability planner-viability--${summary.status}`}
      aria-labelledby="planner-viability-title"
    >
      <div className="planner-viability__title-row">
        <h3 id="planner-viability-title">Viability</h3>
        {/* Text badge: the status never depends on color alone. */}
        <span
          className={`planner-viability__status planner-viability__status--${summary.status}`}
        >
          {VIABILITY_STATUS_LABELS[summary.status]}
        </span>
      </div>
      <p className="planner-viability__headline">{summary.headline}</p>
      <p className="planner-viability__explanation">{summary.explanation}</p>
      <dl className="planner-viability__facts">
        <div>
          <dt>Target mode</dt>
          <dd>{MATCH_MODE_LABELS[summary.mode]}</dd>
        </div>
        <div>
          <dt>Target reachable</dt>
          <dd>{summary.targetReachable ? 'Yes' : 'No'}</dd>
        </div>
        <div>
          <dt>Option matches</dt>
          <dd>
            {summary.matched}/{summary.requiredMatches}
          </dd>
        </div>
        <div>
          <dt>Generations</dt>
          <dd>
            {summary.alreadyOwned
              ? 'None needed (already owned)'
              : summary.generations}
          </dd>
        </div>
      </dl>
    </section>
  )
}
