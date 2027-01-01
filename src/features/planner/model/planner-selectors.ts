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
import {
  buildPlanTimeline,
  buildStepDetail,
  type PlanTimeline,
  type StepDetail,
} from './planner-timeline'
import { buildPlanterDiagram, type PlanterDiagram } from './planter-diagram'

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

export function selectPlanTimeline(state: PlannerState): PlanTimeline | null {
  if (!isResultFresh(state)) return null
  const option = selectSelectedOption(state)
  if (!option) return null
  return buildPlanTimeline(option)
}

export function selectStepDetail(state: PlannerState): StepDetail | null {
  if (!isResultFresh(state)) return null
  const option = selectSelectedOption(state)
  if (!option || option.steps.length === 0) return null
  const index = Math.min(
    option.steps.length - 1,
    Math.max(0, state.currentStepIndex),
  )
  return buildStepDetail(option, index)
}

export function selectPlanterDiagram(state: PlannerState): PlanterDiagram {
  return buildPlanterDiagram(state.inputs.planter)
}

export function selectStepPlanterDiagram(
  state: PlannerState,
): PlanterDiagram | null {
  const detail = selectStepDetail(state)
  if (!detail) return null
  return buildPlanterDiagram(state.inputs.planter, detail)
}

export function selectHasPendingChanges(state: PlannerState): boolean {
  return state.result !== null && !isResultFresh(state)
}

export interface StepSaveAvailability {
  readonly allowed: boolean
  readonly duplicate: boolean
  readonly genome: string | null
  readonly reason: string | null
}

export function selectStepSave(state: PlannerState): StepSaveAvailability {
  const unavailable = (reason: string): StepSaveAvailability => ({
    allowed: false,
    duplicate: false,
    genome: null,
    reason,
  })
  if (!isResultFresh(state)) {
    return unavailable('Calculate the plan before saving step results.')
  }
  const option = selectSelectedOption(state)
  if (!option) {
    return unavailable('There is no calculated plan to save from.')
  }
  if (option.steps.length === 0) {
    return unavailable(
      'No crossbreeding steps are needed: the target is already in the pool, so there is nothing to save.',
    )
  }
  const detail = selectStepDetail(state)
  if (!detail) return unavailable('Select a generation step to save.')
  return {
    allowed: true,
    duplicate: state.inputs.pool.includes(detail.result),
    genome: detail.result,
    reason: null,
  }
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
