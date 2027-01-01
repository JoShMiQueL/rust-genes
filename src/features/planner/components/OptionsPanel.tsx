import {
  MATCH_MODE_DESCRIPTIONS,
  MATCH_MODE_LABELS,
  type PlanOption,
} from '../../../domain'
import type { PlannerResult } from '../model/types'
import { GeneSequence } from './GeneSequence'

interface OptionsPanelProps {
  readonly result: PlannerResult | null
  readonly selectedOption: PlanOption | null
  readonly selectedOptionIndex: number
  readonly isFresh: boolean
  readonly pool: readonly string[]
  readonly onSelectOption: (index: number) => void
}

export function OptionsPanel({
  result,
  selectedOption,
  selectedOptionIndex,
  isFresh,
  pool,
  onSelectOption,
}: OptionsPanelProps) {
  if (!result) {
    return (
      <section
        className="planner-panel planner-results-placeholder"
        aria-labelledby="planner-results-placeholder-title"
      >
        <h2 id="planner-results-placeholder-title">Results</h2>
        <p className="planner-hint">
          Configure your pool and select "Calculate plan" to see crossbreeding
          options.
        </p>
      </section>
    )
  }

  if (!isFresh) {
    return (
      <section
        className="planner-panel planner-results-placeholder"
        aria-labelledby="planner-results-stale-title"
      >
        <h2 id="planner-results-stale-title">Outdated results</h2>
        <p className="planner-hint" role="status" aria-live="polite">
          Results no longer match the current inputs. Select "Calculate plan"
          again.
        </p>
      </section>
    )
  }

  const options = result.options
  if (options.length === 0) {
    return (
      <section
        className="planner-panel planner-results-placeholder"
        aria-labelledby="planner-results-empty-title"
      >
        <h2 id="planner-results-empty-title">No options</h2>
        <p className="planner-hint">
          No plans were found with these inputs. Try one of these actions:
        </p>
        <ul className="planner-suggestions">
          <li>Add more donor genes to the pool.</li>
          <li>Increase the number of generations.</li>
          <li>Change the target or the target mode.</li>
          <li>Try a planter with more donors.</li>
        </ul>
      </section>
    )
  }

  const poolSet = new Set(pool)
  const selectedIndex = Math.min(
    options.length - 1,
    Math.max(0, selectedOptionIndex),
  )

  return (
    <section
      className="planner-panel planner-results-panel"
      aria-labelledby="planner-results-title"
    >
      <div className="planner-results-head">
        <div>
          <p className="eyebrow">Results</p>
          <h2 id="planner-results-title">
            {options.length === 1 ? '1 option' : `${options.length} options`}
          </h2>
        </div>
        <p className="planner-hint planner-results-meta">
          Target{' '}
          <GeneSequence
            value={result.target}
            className="planner-gene-sequence--small"
          />{' '}
          · {MATCH_MODE_LABELS[result.matchMode]}
        </p>
      </div>

      <ul className="planner-options" aria-label="Plan options">
        {options.map((option, index) => {
          const selected = index === selectedIndex
          const inPool = poolSet.has(option.best)
          return (
            <li key={`${index}-${option.best}`}>
              <button
                type="button"
                className="planner-option"
                aria-pressed={selected}
                onClick={() => onSelectOption(index)}
              >
                <span className="planner-option__head">
                  <span className="planner-option__title">
                    Option {index + 1}
                  </span>
                  <span className="planner-option__score">
                    {option.matched}/6
                    {option.mode === 'any-order' ? ' letters' : ' slots'}
                  </span>
                </span>
                <span className="planner-option__genome">
                  <GeneSequence
                    value={option.best}
                    className="planner-gene-sequence--option"
                  />
                </span>
                <span className="planner-option__meta">
                  {option.generations === 0
                    ? 'No crosses needed: already available in the pool'
                    : `${option.generations} ${
                        option.generations === 1 ? 'generation' : 'generations'
                      }`}
                </span>
                <span className="planner-option__badges">
                  {option.extra && (
                    <span className="planner-badge planner-badge--extra">
                      Extra route
                    </span>
                  )}
                  {inPool && (
                    <span className="planner-badge planner-badge--owned">
                      Already in the pool
                    </span>
                  )}
                  {selected && (
                    <span className="planner-badge planner-badge--selected">
                      Selected
                    </span>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      {selectedOption && (
        <div
          className="planner-selected-summary"
          role="status"
          aria-live="polite"
        >
          <h3>Selected option</h3>
          <p>
            <span className="planner-selected-summary__label">
              Final result:
            </span>{' '}
            <GeneSequence value={selectedOption.best} />
          </p>
          <p>
            {selectedOption.steps.length === 0
              ? 'No steps needed: the best gene is already in the pool.'
              : `Cross steps: ${selectedOption.steps.length}.`}
          </p>
          <p className="planner-hint">
            {MATCH_MODE_DESCRIPTIONS[selectedOption.mode]}
          </p>
        </div>
      )}
    </section>
  )
}
