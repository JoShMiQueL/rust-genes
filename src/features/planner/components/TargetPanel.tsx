import { TARGET_PRESETS } from '../model/types'
import { GeneSequence } from './GeneSequence'

interface TargetPanelProps {
  readonly target: string
  readonly error: string | null
  readonly onTargetChange: (value: string) => void
  readonly onTargetBlur: () => void
  readonly onSelectPreset: (value: string) => void
}

export function TargetPanel({
  target,
  error,
  onTargetChange,
  onTargetBlur,
  onSelectPreset,
}: TargetPanelProps) {
  return (
    <section className="planner-panel" aria-labelledby="planner-target-title">
      <div className="planner-panel__head">
        <h2 id="planner-target-title">Target</h2>
      </div>
      <p className="planner-hint">6-letter gene you want to obtain.</p>
      <label className="planner-label" htmlFor="planner-target-input">
        Custom target
      </label>
      <input
        id="planner-target-input"
        className="planner-input planner-input--gene"
        type="text"
        maxLength={6}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        placeholder="GGGYYY"
        value={target}
        onChange={(event) => onTargetChange(event.target.value)}
        onBlur={onTargetBlur}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={
          error ? 'planner-target-error' : 'planner-target-hint'
        }
      />
      <p id="planner-target-hint" className="planner-hint">
        Only G, Y, H, W, and X.
      </p>
      {error && (
        <p
          id="planner-target-error"
          className="planner-field-error"
          role="alert"
        >
          {error}
        </p>
      )}
      <div className="planner-presets" role="group" aria-label="Target presets">
        {TARGET_PRESETS.map((preset) => (
          <button
            key={preset.value}
            type="button"
            className="planner-preset"
            aria-pressed={target === preset.value}
            onClick={() => onSelectPreset(preset.value)}
            title={preset.description}
          >
            <span className="planner-preset__label">{preset.label}</span>
            <GeneSequence
              value={preset.value}
              className="planner-gene-sequence--small"
            />
          </button>
        ))}
      </div>
    </section>
  )
}
