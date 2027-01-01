import { planterNeighbours, type PlanOption } from '../../../domain'
import {
  buildTemporalSummary,
  buildViabilitySummary,
  type TemporalSummary,
  type ViabilitySummary,
} from './planner-insights'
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

export function selectViabilitySummary(
  state: PlannerState,
): ViabilitySummary | null {
  if (!isResultFresh(state)) return null
  const option = selectSelectedOption(state)
  if (!option) return null
  return buildViabilitySummary(state.inputs, option)
}

export function selectTemporalSummary(
  state: PlannerState,
): TemporalSummary | null {
  if (!isResultFresh(state)) return null
  const option = selectSelectedOption(state)
  if (!option) return null
  return buildTemporalSummary(option, state.inputs.plant)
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
      reason: 'Add at least one gene to the pool to calculate.',
    }
  }
  const target = validateTarget(state.inputs.target)
  if (!target.target) {
    return {
      allowed: false,
      reason: target.error ?? 'Target is not valid.',
    }
  }
  return { allowed: true, reason: null }
}
