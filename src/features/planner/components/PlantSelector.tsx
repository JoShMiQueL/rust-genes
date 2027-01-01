import { PLANT_SPECS, type PlantKind } from '../../../domain'

interface PlantSelectorProps {
  readonly plant: PlantKind
  readonly onChange: (plant: PlantKind) => void
}

export function PlantSelector({ plant, onChange }: PlantSelectorProps) {
  return (
    <section className="planner-panel" aria-labelledby="planner-plant-title">
      <div className="planner-panel__head">
        <h2 id="planner-plant-title">Plant</h2>
      </div>
      <label className="planner-label" htmlFor="planner-plant-select">
        Plant type
      </label>
      <select
        id="planner-plant-select"
        className="planner-select"
        value={plant}
        onChange={(event) => onChange(event.target.value as PlantKind)}
      >
        {PLANT_SPECS.map((spec) => (
          <option key={spec.kind} value={spec.kind}>
            {spec.label}
          </option>
        ))}
      </select>
      <p className="planner-hint">
        The plant does not change the option calculation; it is used for timing
        and harvest.
      </p>
    </section>
  )
}
