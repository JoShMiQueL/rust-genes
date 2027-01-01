import type { MatchMode } from '../../../domain'

interface MatchModeSelectorProps {
  readonly mode: MatchMode
  readonly onChange: (mode: MatchMode) => void
}

const MODE_OPTIONS: readonly {
  readonly value: MatchMode
  readonly label: string
  readonly description: string
}[] = [
  {
    value: 'exact',
    label: 'Exacto por posición',
    description: 'Prioriza que cada letra quede en su slot exacto.',
  },
  {
    value: 'any-order',
    label: 'Cualquier orden',
    description:
      'Prioriza el multiconjunto de letras: el orden de los slots no importa.',
  },
]

export function MatchModeSelector({ mode, onChange }: MatchModeSelectorProps) {
  const selected = MODE_OPTIONS.find((option) => option.value === mode)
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
        {MODE_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className="planner-segmented__button"
            aria-pressed={mode === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="planner-hint">{selected?.description}</p>
    </section>
  )
}
