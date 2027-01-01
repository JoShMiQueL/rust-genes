import type { PlanOption } from '../../../domain'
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
        <h2 id="planner-results-placeholder-title">Resultados</h2>
        <p className="planner-hint">
          Configura tu pool y pulsa «Calcular plan» para ver las opciones de
          cruce.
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
        <h2 id="planner-results-stale-title">Resultados desactualizados</h2>
        <p className="planner-hint" role="status" aria-live="polite">
          Los resultados ya no coinciden con los inputs actuales. Vuelve a
          pulsar «Calcular plan».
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
        <h2 id="planner-results-empty-title">Sin opciones</h2>
        <p className="planner-hint">
          No se han encontrado planes con estos inputs. Prueba alguna de estas
          acciones:
        </p>
        <ul className="planner-suggestions">
          <li>Añade más genes donantes al pool.</li>
          <li>Sube el número de generaciones.</li>
          <li>Cambia el objetivo o el modo de objetivo.</li>
          <li>Prueba un parterre con más donantes.</li>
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
          <p className="eyebrow">Resultados</p>
          <h2 id="planner-results-title">
            {options.length === 1 ? '1 opción' : `${options.length} opciones`}
          </h2>
        </div>
        <p className="planner-hint planner-results-meta">
          Objetivo{' '}
          <GeneSequence
            value={result.target}
            className="planner-gene-sequence--small"
          />{' '}
          ·{' '}
          {result.matchMode === 'any-order'
            ? 'Cualquier orden'
            : 'Exacto por posición'}
        </p>
      </div>

      <ul className="planner-options" aria-label="Opciones de plan">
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
                    Opción {index + 1}
                  </span>
                  <span className="planner-option__score">
                    {option.matched}/6
                    {option.mode === 'any-order' ? ' letras' : ''}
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
                    ? 'Sin cruces: ya disponible en el pool'
                    : `${option.generations} ${
                        option.generations === 1 ? 'generación' : 'generaciones'
                      }`}
                </span>
                <span className="planner-option__badges">
                  {option.extra && (
                    <span className="planner-badge planner-badge--extra">
                      Ruta extra
                    </span>
                  )}
                  {inPool && (
                    <span className="planner-badge planner-badge--owned">
                      Ya está en el pool
                    </span>
                  )}
                  {selected && (
                    <span className="planner-badge planner-badge--selected">
                      Seleccionada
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
          <h3>Opción seleccionada</h3>
          <p>
            <span className="planner-selected-summary__label">
              Resultado final:
            </span>{' '}
            <GeneSequence value={selectedOption.best} />
          </p>
          <p>
            {selectedOption.steps.length === 0
              ? 'No necesita pasos: el mejor gen ya está en el pool.'
              : `Pasos de cruce: ${selectedOption.steps.length}.`}
          </p>
          <p className="planner-hint">
            {selectedOption.mode === 'any-order'
              ? 'Objetivo evaluado por multiconjunto de letras (cualquier orden).'
              : 'Objetivo evaluado por posición exacta.'}
          </p>
        </div>
      )}
    </section>
  )
}
