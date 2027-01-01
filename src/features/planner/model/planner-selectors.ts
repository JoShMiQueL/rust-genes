import { planterNeighbours, type PlanOption } from '../../../domain'
import {
  PLANNER_SOLVER_VERSION,
  buildInputKey,
  validateTarget,
} from './planner-engine'
import type { PlannerState } from './types'

export function selectSelectedOption(state: PlannerState): PlanOption | null {
  const result = state.result
  if (!result || result.options.length === 0) return null
  return result.options[state.selectedOptionIndex] ?? result.options[0] ?? null
}

export function selectMaxNeighbours(state: PlannerState): number {
  return planterNeighbours(state.inputs.planter)
}

export function isResultFresh(state: PlannerState): boolean {
  const result = state.result
  if (!result) return false
  if (result.solverVersion !== PLANNER_SOLVER_VERSION) return false
  return result.inputKey === buildInputKey(state.inputs)
}

export function selectHasPendingChanges(state: PlannerState): boolean {
  return state.result !== null && !isResultFresh(state)
}

export function selectCanCalculate(state: PlannerState): {
  readonly allowed: boolean
  readonly reason: string | null
} {
  if (state.inputs.pool.length === 0) {
    return {
      allowed: false,
      reason: 'Añade al menos un gen al pool para calcular.',
    }
  }
  const target = validateTarget(state.inputs.target)
  if (!target.target) {
    return {
      allowed: false,
      reason: target.error ?? 'El objetivo no es válido.',
    }
  }
  return { allowed: true, reason: null }
}
