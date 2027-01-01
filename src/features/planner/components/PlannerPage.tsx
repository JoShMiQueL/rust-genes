import { useEffect, useReducer } from 'react'
import { createInitialPlannerState } from '../model/initial-state'
import { calculatePlan } from '../model/planner-engine'
import {
  loadPlannerInputs,
  savePlannerInputs,
} from '../model/planner-persistence'
import { plannerReducer } from '../model/planner-reducer'
import {
  isResultFresh,
  selectCanCalculate,
  selectSelectedOption,
} from '../model/planner-selectors'
import {
  GENERATIONS_MAX,
  GENERATIONS_MIN,
  GENERATIONS_STEP,
} from '../model/types'
import { MatchModeSelector } from './MatchModeSelector'
import { OptionsPanel } from './OptionsPanel'
import { PlannerNotice } from './PlannerNotice'
import { PlanterSelector } from './PlanterSelector'
import { PlantSelector } from './PlantSelector'
import { PoolPanel } from './PoolPanel'
import { TargetPanel } from './TargetPanel'
import '../planner.css'

export function PlannerPage() {
  const [state, dispatch] = useReducer(
    plannerReducer,
    undefined,
    createInitialPlannerState,
  )

  useEffect(() => {
    dispatch({ type: 'hydrate', inputs: loadPlannerInputs() })
  }, [])

  useEffect(() => {
    if (!state.hydrated) return
    const timer = window.setTimeout(() => {
      savePlannerInputs(state.inputs)
    }, 200)
    return () => window.clearTimeout(timer)
  }, [state.hydrated, state.inputs])

  const canCalculate = selectCanCalculate(state)
  const selectedOption = selectSelectedOption(state)
  const fresh = isResultFresh(state)

  function handleCalculate() {
    if (!canCalculate.allowed) return
    const outcome = calculatePlan(state.inputs)
    dispatch({ type: 'calculationCompleted', outcome })
  }

  return (
    <section className="planner-page">
      <header className="planner-intro">
        <p className="eyebrow">Planner</p>
        <h1>Planificador de cruces</h1>
        <p className="lead">
          Añade los genes de tu inventario, elige el objetivo y las condiciones
          del parterre, y calcula las mejores rutas de cruce con las reglas del
          juego.
        </p>
      </header>

      <div className="planner-layout">
        <div className="planner-controls">
          <PoolPanel
            pool={state.inputs.pool}
            draft={state.poolDraft}
            error={state.poolError}
            onDraftChange={(value) => dispatch({ type: 'setPoolDraft', value })}
            onAdd={() => dispatch({ type: 'addGene' })}
            onRemove={(index) => dispatch({ type: 'removeGene', index })}
            onClear={() => dispatch({ type: 'clearPool' })}
          />

          <TargetPanel
            target={state.inputs.target}
            error={state.targetError}
            onTargetChange={(value) => dispatch({ type: 'setTarget', value })}
            onTargetBlur={() => dispatch({ type: 'validateTarget' })}
            onSelectPreset={(value) => dispatch({ type: 'setTarget', value })}
          />

          <section
            className="planner-panel"
            aria-labelledby="planner-generations-title"
          >
            <div className="planner-panel__head">
              <h2 id="planner-generations-title">Generaciones</h2>
            </div>
            <label className="planner-label" htmlFor="planner-generations">
              Número de generaciones
            </label>
            <input
              id="planner-generations"
              className="planner-input planner-input--narrow"
              type="number"
              min={GENERATIONS_MIN}
              max={GENERATIONS_MAX}
              step={GENERATIONS_STEP}
              value={state.inputs.generations}
              onChange={(event) =>
                dispatch({
                  type: 'setGenerations',
                  value: event.target.value,
                })
              }
              onBlur={() => dispatch({ type: 'clampGenerations' })}
              aria-describedby={
                state.generationsNotice
                  ? 'planner-generations-hint planner-generations-notice'
                  : 'planner-generations-hint'
              }
            />
            <p id="planner-generations-hint" className="planner-hint">
              Entre {GENERATIONS_MIN} y {GENERATIONS_MAX}. Más generaciones
              amplían la búsqueda.
            </p>
            {state.generationsNotice && (
              <p
                id="planner-generations-notice"
                className="planner-hint planner-hint--warn"
                role="status"
              >
                {state.generationsNotice}
              </p>
            )}
          </section>

          <MatchModeSelector
            mode={state.inputs.matchMode}
            onChange={(mode) => dispatch({ type: 'setMatchMode', mode })}
          />

          <PlantSelector
            plant={state.inputs.plant}
            onChange={(plant) => dispatch({ type: 'setPlant', plant })}
          />

          <PlanterSelector
            planter={state.inputs.planter}
            onChange={(planter) => dispatch({ type: 'setPlanter', planter })}
          />

          <div className="planner-actions">
            <button
              type="button"
              className="button button--primary planner-calculate"
              onClick={handleCalculate}
              disabled={!canCalculate.allowed}
              aria-describedby={
                !canCalculate.allowed
                  ? 'planner-calculate-reason'
                  : 'planner-calculate-hint'
              }
            >
              Calcular plan
            </button>
            {!canCalculate.allowed && canCalculate.reason ? (
              <p
                id="planner-calculate-reason"
                className="planner-hint planner-hint--warn"
              >
                {canCalculate.reason}
              </p>
            ) : (
              <p id="planner-calculate-hint" className="planner-hint">
                Se calcularán hasta 3 opciones con el parterre elegido.
              </p>
            )}
          </div>
        </div>

        <div className="planner-results">
          <PlannerNotice notice={state.notice} />
          <OptionsPanel
            result={state.result}
            selectedOption={selectedOption}
            selectedOptionIndex={state.selectedOptionIndex}
            isFresh={fresh}
            pool={state.inputs.pool}
            onSelectOption={(index) =>
              dispatch({ type: 'selectOption', index })
            }
          />
        </div>
      </div>
    </section>
  )
}
