import {
  MATCH_MODES,
  MATCH_MODE_DESCRIPTIONS,
  MATCH_MODE_LABELS,
  type MatchMode,
} from '../../../domain'

interface MatchModeSelectorProps {
  readonly mode: MatchMode
  readonly onChange: (mode: MatchMode) => void
}

export function MatchModeSelector({ mode, onChange }: MatchModeSelectorProps) {
  return (
    <section className="planner-panel" aria-labelledby="planner-mode-title">
      <div className="planner-panel__head">
        <h2 id="planner-mode-title">Modo de objetivo</h2>
      </div>
      <div
        className="planner-segmented"
        role="group"
        aria-labelledby="planner-mode-title"
      >
        {MATCH_MODES.map((option) => (
          <button
            key={option}
            type="button"
            className="planner-segmented__button"
            aria-pressed={mode === option}
            onClick={() => onChange(option)}
          >
            {MATCH_MODE_LABELS[option]}
          </button>
        ))}
      </div>
      <p className="planner-hint">{MATCH_MODE_DESCRIPTIONS[mode]}</p>
    </section>
  )
}
