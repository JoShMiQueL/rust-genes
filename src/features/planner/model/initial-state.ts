import {
  DEFAULT_GENERATIONS,
  DEFAULT_MATCH_MODE,
  DEFAULT_PLANT,
  DEFAULT_PLANTER,
  DEFAULT_TARGET,
  type PlannerInputs,
  type PlannerState,
} from './types'

export function createDefaultPlannerInputs(): PlannerInputs {
  return {
    pool: [],
    target: DEFAULT_TARGET,
    generations: DEFAULT_GENERATIONS,
    plant: DEFAULT_PLANT,
    planter: DEFAULT_PLANTER,
    matchMode: DEFAULT_MATCH_MODE,
  }
}

export function createInitialPlannerState(): PlannerState {
  return {
    inputs: createDefaultPlannerInputs(),
    poolDraft: '',
    poolError: null,
    targetError: null,
    generationsNotice: null,
    result: null,
    selectedOptionIndex: 0,
    currentStepIndex: 0,
    notice: null,
    hydrated: false,
    pendingRecalculate: false,
  }
}
