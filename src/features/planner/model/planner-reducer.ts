import type { MatchMode, PlantKind, PlanterKind } from '../../../domain'
import type { CalculationOutcome } from './planner-engine'
import {
  clampGenerationsValue,
  normalizeGeneInput,
  validatePoolGene,
  validateTarget,
} from './planner-engine'
import {
  DEFAULT_GENERATIONS,
  GENERATIONS_MAX,
  GENERATIONS_MIN,
  type PlannerInputs,
  type PlannerNotice,
  type PlannerState,
} from './types'

export type PlannerAction =
  | { readonly type: 'hydrate'; readonly inputs: PlannerInputs }
  | { readonly type: 'setPoolDraft'; readonly value: string }
  | { readonly type: 'addGene' }
  | { readonly type: 'removeGene'; readonly index: number }
  | { readonly type: 'clearPool' }
  | { readonly type: 'setTarget'; readonly value: string }
  | { readonly type: 'validateTarget' }
  | { readonly type: 'setGenerations'; readonly value: number | string }
  | { readonly type: 'clampGenerations' }
  | { readonly type: 'setMatchMode'; readonly mode: MatchMode }
  | { readonly type: 'setPlant'; readonly plant: PlantKind }
  | { readonly type: 'setPlanter'; readonly planter: PlanterKind }
  | { readonly type: 'selectOption'; readonly index: number }
  | { readonly type: 'selectStep'; readonly index: number }
  | { readonly type: 'stepForward' }
  | { readonly type: 'stepBackward' }
  | { readonly type: 'stepFirst' }
  | { readonly type: 'stepLast' }
  | {
      readonly type: 'calculationCompleted'
      readonly outcome: CalculationOutcome
    }
  | { readonly type: 'dismissNotice' }

const STALE_NOTICE: PlannerNotice = {
  tone: 'info',
  message:
    'Uncalculated changes. Select "Calculate plan" to update the results.',
}

function clearResult(
  state: PlannerState,
  inputs: PlannerInputs,
  notice: PlannerNotice | null,
  extra?: Partial<PlannerState>,
): PlannerState {
  return {
    ...state,
    ...extra,
    inputs,
    result: null,
    selectedOptionIndex: 0,
    currentStepIndex: 0,
    notice,
  }
}

function invalidateForInputs(
  state: PlannerState,
  inputs: PlannerInputs,
  extra?: Partial<PlannerState>,
): PlannerState {
  const notice = state.result !== null ? STALE_NOTICE : null
  return clearResult(state, inputs, notice, extra)
}

function generationsAdjustmentNotice(
  raw: number | string,
  value: number,
  adjusted: boolean,
): string | null {
  if (!adjusted) return null
  const numeric = typeof raw === 'number' ? raw : Number(raw)
  if (Number.isFinite(numeric) && numeric < GENERATIONS_MIN) {
    return `Adjusted to ${GENERATIONS_MIN} (minimum).`
  }
  if (Number.isFinite(numeric) && numeric > GENERATIONS_MAX) {
    return `Adjusted to ${GENERATIONS_MAX} (maximum).`
  }
  return `Adjusted to ${value}.`
}

export function plannerReducer(
  state: PlannerState,
  action: PlannerAction,
): PlannerState {
  switch (action.type) {
    case 'hydrate':
      return {
        ...state,
        inputs: action.inputs,
        poolDraft: '',
        poolError: null,
        targetError: null,
        generationsNotice: null,
        result: null,
        selectedOptionIndex: 0,
        currentStepIndex: 0,
        notice: null,
        hydrated: true,
      }

    case 'setPoolDraft':
      return {
        ...state,
        poolDraft: action.value,
        poolError: null,
      }

    case 'addGene': {
      const validation = validatePoolGene(state.poolDraft, state.inputs.pool)
      if (!validation.genome) {
        return {
          ...state,
          poolError: validation.error,
        }
      }
      const inputs: PlannerInputs = {
        ...state.inputs,
        pool: [...state.inputs.pool, validation.genome],
      }
      return invalidateForInputs(state, inputs, {
        poolDraft: '',
        poolError: null,
      })
    }

    case 'removeGene': {
      if (action.index < 0 || action.index >= state.inputs.pool.length) {
        return state
      }
      const pool = state.inputs.pool.filter(
        (_gene, index) => index !== action.index,
      )
      return invalidateForInputs(state, { ...state.inputs, pool })
    }

    case 'clearPool':
      return clearResult(
        state,
        { ...state.inputs, pool: [] },
        {
          tone: 'info',
          message:
            state.inputs.pool.length > 0
              ? 'Pool cleared. Results have been cleared.'
              : 'The pool was already empty.',
        },
        { poolDraft: '', poolError: null },
      )

    case 'setTarget': {
      const target = normalizeGeneInput(action.value)
      if (target === state.inputs.target) {
        return { ...state, targetError: null }
      }
      return invalidateForInputs(
        state,
        { ...state.inputs, target },
        { targetError: null },
      )
    }

    case 'validateTarget': {
      const validation = validateTarget(state.inputs.target)
      return { ...state, targetError: validation.error }
    }

    case 'setGenerations': {
      const check = clampGenerationsValue(action.value)
      if (check.error) {
        return {
          ...state,
          generationsNotice: check.error,
        }
      }
      const generationsNotice = generationsAdjustmentNotice(
        action.value,
        check.value,
        check.adjusted,
      )
      if (check.value === state.inputs.generations) {
        return { ...state, generationsNotice }
      }
      return invalidateForInputs(
        state,
        { ...state.inputs, generations: check.value },
        { generationsNotice },
      )
    }

    case 'clampGenerations': {
      const value = Math.min(
        GENERATIONS_MAX,
        Math.max(GENERATIONS_MIN, Math.trunc(state.inputs.generations)),
      )
      if (value === state.inputs.generations) {
        return state
      }
      return invalidateForInputs(state, {
        ...state.inputs,
        generations: value,
      })
    }

    case 'setMatchMode': {
      if (action.mode === state.inputs.matchMode) return state
      return invalidateForInputs(state, {
        ...state.inputs,
        matchMode: action.mode,
      })
    }

    case 'setPlant':
      if (action.plant === state.inputs.plant) return state
      return {
        ...state,
        inputs: { ...state.inputs, plant: action.plant },
      }

    case 'setPlanter':
      if (action.planter === state.inputs.planter) return state
      return invalidateForInputs(state, {
        ...state.inputs,
        planter: action.planter,
      })

    case 'selectOption': {
      const options = state.result?.options ?? []
      if (options.length === 0) {
        return { ...state, selectedOptionIndex: 0, currentStepIndex: 0 }
      }
      const index = Math.min(
        options.length - 1,
        Math.max(0, Math.trunc(action.index)),
      )
      return {
        ...state,
        selectedOptionIndex: index,
        currentStepIndex: 0,
      }
    }

    case 'selectStep': {
      const steps = state.result?.options[state.selectedOptionIndex]?.steps
      if (!steps || steps.length === 0) return state
      const index = Math.min(
        steps.length - 1,
        Math.max(0, Math.trunc(action.index)),
      )
      if (index === state.currentStepIndex) return state
      return { ...state, currentStepIndex: index }
    }

    case 'stepForward':
    case 'stepBackward':
    case 'stepFirst':
    case 'stepLast': {
      const steps = state.result?.options[state.selectedOptionIndex]?.steps
      if (!steps || steps.length === 0) return state
      const max = steps.length - 1
      let index = state.currentStepIndex
      if (action.type === 'stepForward') index = Math.min(max, index + 1)
      else if (action.type === 'stepBackward') index = Math.max(0, index - 1)
      else if (action.type === 'stepFirst') index = 0
      else index = max
      if (index === state.currentStepIndex) return state
      return { ...state, currentStepIndex: index }
    }

    case 'calculationCompleted': {
      const outcome = action.outcome
      if (!outcome.ok) {
        return {
          ...state,
          poolError: outcome.poolError,
          targetError: outcome.targetError,
          result: null,
          selectedOptionIndex: 0,
          currentStepIndex: 0,
          notice: outcome.notice,
        }
      }
      return {
        ...state,
        poolError: null,
        targetError: null,
        generationsNotice: null,
        result: outcome.result,
        selectedOptionIndex: 0,
        currentStepIndex: 0,
        notice: outcome.notice,
      }
    }

    case 'dismissNotice':
      return { ...state, notice: null }

    default:
      return state
  }
}

export { DEFAULT_GENERATIONS }
