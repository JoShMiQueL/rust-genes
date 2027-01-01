import type { TemporalSummary } from '../model/planner-insights'

interface TemporalSummaryPanelProps {
  readonly summary: TemporalSummary
}

export function TemporalSummaryPanel({ summary }: TemporalSummaryPanelProps) {
  return (
    <section
      className="planner-temporal"
      aria-labelledby="planner-temporal-title"
    >
      <h3 id="planner-temporal-title">Temporal summary</h3>
      <dl className="planner-temporal__facts">
        <div>
          <dt>Plant</dt>
          <dd>{summary.plantLabel}</dd>
        </div>
        <div>
          <dt>Time to final generation</dt>
          <dd>
            {summary.alreadyOwned
              ? 'None needed: already owned'
              : summary.totalToGenLabel}
          </dd>
        </div>
        <div>
          <dt>Harvest green genes</dt>
          <dd>
            {summary.harvestGreenGenes} (factor {summary.harvestFactorLabel})
          </dd>
        </div>
        <div>
          <dt>Time to maturity</dt>
          <dd>{summary.matureDurationLabel}</dd>
        </div>
        <div>
          <dt>Fruiting time</dt>
          <dd>{summary.fruitingDurationLabel}</dd>
        </div>
        <div>
          <dt>Ripe window</dt>
          <dd>{summary.ripeHours}h</dd>
        </div>
        <div>
          <dt>Ready to harvest at</dt>
          <dd>{summary.ripeAtLabel}</dd>
        </div>
      </dl>

      {summary.steps.length > 0 ? (
        <div className="planner-temporal__table-scroll">
          <table className="planner-temporal__steps">
            <caption className="planner-sr-only">
              Timing per crossbreeding step
            </caption>
            <thead>
              <tr>
                <th scope="col">Step</th>
                <th scope="col">Green genes</th>
                <th scope="col">Factor</th>
                <th scope="col">Plant at</th>
                <th scope="col">Donor at</th>
                <th scope="col">Cross at</th>
                <th scope="col">Mature at</th>
              </tr>
            </thead>
            <tbody>
              {summary.steps.map((step) => (
                <tr key={step.index}>
                  <th scope="row">{step.index + 1}</th>
                  <td>{step.greenGenes}</td>
                  <td>{step.factorLabel}</td>
                  <td>{step.plantAtLabel}</td>
                  <td>{step.donorAtLabel}</td>
                  <td>{step.crossAtLabel}</td>
                  <td>{step.matureAtLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="planner-hint">
          No cross steps: the best gene is already owned, so only the harvest
          timing applies.
        </p>
      )}
    </section>
  )
}
