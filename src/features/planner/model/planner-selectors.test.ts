import { describe, expect, it } from 'bun:test'
import { PLANNER_SOLVER_VERSION } from '../../../domain'
import {
  createDefaultPlannerInputs,
  createInitialPlannerState,
} from './initial-state'
import { calculatePlan } from './planner-engine'
import { plannerReducer } from './planner-reducer'
import {
  isResultFresh,
  selectCanCalculate,
  selectHasPendingChanges,
  selectMaxNeighbours,
  selectSelectedOption,
  selectStepSave,
  selectTemporalSummary,
  selectViabilitySummary,
} from './planner-selectors'
import type { PlannerInputs, PlannerState } from './types'

function inputs(overrides: Partial<PlannerInputs> = {}): PlannerInputs {
  return {
    ...createDefaultPlannerInputs(),
    pool: ['YYYGGG'],
    ...overrides,
  }
}

function stateWithResult(
  currentInputs: PlannerInputs = inputs({ matchMode: 'any-order' }),
): PlannerState {
  const initial = createInitialPlannerState()
  const hydrated = plannerReducer(initial, {
    type: 'hydrate',
    inputs: currentInputs,
  })
  const outcome = calculatePlan(currentInputs)
  if (!outcome.ok) throw new Error('expected successful calculation')
  return plannerReducer(hydrated, {
    type: 'calculationCompleted',
    outcome,
  })
}

describe('planner selectors', () => {
  it('selects the max neighbours from the chosen planter', () => {
    for (const [planter, expected] of [
      ['Large3x3', 8],
      ['Triangle', 3],
      ['Small', 2],
      ['Minecart', 1],
    ] as const) {
      const state = plannerReducer(createInitialPlannerState(), {
        type: 'hydrate',
        inputs: inputs({ planter }),
      })
      expect(selectMaxNeighbours(state)).toBe(expected)
    }
  })

  it('selects the current option and returns null when there is none', () => {
    let state = stateWithResult()
    const first = selectSelectedOption(state)
    expect(first?.best).toBe('YYYGGG')
    state = plannerReducer(state, { type: 'selectOption', index: 0 })
    expect(selectSelectedOption(state)).toEqual(first)

    expect(selectSelectedOption(createInitialPlannerState())).toBeNull()
    const emptyResult: PlannerState = {
      ...state,
      result: state.result ? { ...state.result, options: [] } : null,
    }
    expect(selectSelectedOption(emptyResult)).toBeNull()
  })

  it('decides whether calculation is allowed', () => {
    expect(selectCanCalculate(createInitialPlannerState())).toEqual({
      allowed: false,
      reason: 'Add at least one gene to the pool to calculate.',
    })
    const invalidTarget = plannerReducer(createInitialPlannerState(), {
      type: 'hydrate',
      inputs: inputs({ target: 'GGG' }),
    })
    const targetCheck = selectCanCalculate(invalidTarget)
    expect(targetCheck.allowed).toBe(false)
    expect(targetCheck.reason).toContain('6 letters')
    expect(selectCanCalculate(stateWithResult())).toEqual({
      allowed: true,
      reason: null,
    })
  })

  it('detects fresh and stale results, including solver version changes', () => {
    const state = stateWithResult()
    expect(isResultFresh(state)).toBe(true)
    expect(selectHasPendingChanges(state)).toBe(false)

    expect(
      isResultFresh({
        ...state,
        inputs: { ...state.inputs, target: 'GGYYYY' },
      }),
    ).toBe(false)
    expect(
      isResultFresh({
        ...state,
        inputs: { ...state.inputs, generations: 7 },
      }),
    ).toBe(false)
    expect(
      isResultFresh({
        ...state,
        inputs: { ...state.inputs, matchMode: 'exact' },
      }),
    ).toBe(false)
    expect(
      isResultFresh({
        ...state,
        inputs: { ...state.inputs, planter: 'Triangle' },
      }),
    ).toBe(false)
    expect(
      isResultFresh({
        ...state,
        inputs: { ...state.inputs, plant: 'Rose' },
      }),
    ).toBe(true)
    expect(
      isResultFresh({
        ...state,
        inputs: {
          ...state.inputs,
          pool: [...state.inputs.pool].reverse(),
        },
      }),
    ).toBe(true)
    expect(
      isResultFresh({
        ...state,
        result: state.result
          ? { ...state.result, solverVersion: PLANNER_SOLVER_VERSION + 1 }
          : null,
      }),
    ).toBe(false)
    expect(
      selectHasPendingChanges({
        ...state,
        inputs: { ...state.inputs, target: 'GGYYYY' },
      }),
    ).toBe(true)
    expect(isResultFresh({ ...state, result: null })).toBe(false)
    expect(selectHasPendingChanges({ ...state, result: null })).toBe(false)
  })

  it('selects viability and temporal summaries for a fresh result', () => {
    const state = stateWithResult()
    const viability = selectViabilitySummary(state)
    const temporal = selectTemporalSummary(state)
    expect(viability).not.toBeNull()
    expect(temporal).not.toBeNull()
    expect(viability?.mode).toBe(state.inputs.matchMode)
    expect(temporal?.plant).toBe(state.inputs.plant)
    expect(temporal?.totalToGenLabel).toMatch(/\d/)
  })

  it('returns null summaries when the result is stale or missing', () => {
    const state = stateWithResult()
    const stale = {
      ...state,
      inputs: { ...state.inputs, target: 'GGYYYY' },
    }
    expect(selectViabilitySummary(stale)).toBeNull()
    expect(selectTemporalSummary(stale)).toBeNull()
    expect(selectViabilitySummary(createInitialPlannerState())).toBeNull()
    expect(selectTemporalSummary(createInitialPlannerState())).toBeNull()
    const emptyResult: PlannerState = {
      ...state,
      result: state.result ? { ...state.result, options: [] } : null,
    }
    expect(selectViabilitySummary(emptyResult)).toBeNull()
    expect(selectTemporalSummary(emptyResult)).toBeNull()
  })

  it('summaries follow the selected option', () => {
    const state = stateWithResult()
    const option = selectSelectedOption(state)
    const temporal = selectTemporalSummary(state)
    expect(temporal?.steps.length).toBe(option?.steps.length ?? -1)
  })

  it('viability summary reflects the exact/any-order reachability of inputs', () => {
    // Pool with the exact letters in exact positions: reachable in both modes.
    const exactState = stateWithResult(
      inputs({ pool: ['GGGYYY'], matchMode: 'exact' }),
    )
    const viability = selectViabilitySummary(exactState)
    expect(viability?.targetReachable).toBe(true)
  })
})

describe('selectStepSave', () => {
  function steppedState(pool: readonly string[] = ['YYYGGG']): PlannerState {
    const state = stateWithResult(inputs({ pool }))
    const option = {
      best: 'GGYYYY',
      matched: 5,
      generations: 1,
      extra: false,
      mode: 'exact' as const,
      steps: [
        {
          centre: 'YYYGGG',
          centreIsJunk: false,
          neighbours: ['YYYGGG'],
          result: 'GGYYYY',
          matched: 5,
        },
      ],
    }
    return {
      ...state,
      result: state.result
        ? { ...state.result, options: [option] }
        : state.result,
      selectedOptionIndex: 0,
      currentStepIndex: 0,
    }
  }

  it('is unavailable before any calculation', () => {
    const state = plannerReducer(createInitialPlannerState(), {
      type: 'hydrate',
      inputs: inputs(),
    })
    const save = selectStepSave(state)
    expect(save.allowed).toBe(false)
    expect(save.reason).toContain('Calculate')
  })

  it('allows saving a step result of a fresh plan with steps', () => {
    const state = steppedState()
    const save = selectStepSave(state)
    expect(save.allowed).toBe(true)
    expect(save.genome).toBe('GGYYYY')
    expect(save.duplicate).toBe(false)
    expect(save.reason).toBeNull()
  })

  it('flags duplicates when the genome is already in the pool', () => {
    // The pool already contained the step genome when the plan was
    // calculated, so the inputs are unchanged and the result stays fresh.
    const state = steppedState(['YYYGGG', 'GGYYYY'])
    const save = selectStepSave(state)
    expect(save.allowed).toBe(true)
    expect(save.duplicate).toBe(true)
    expect(save.genome).toBe('GGYYYY')
  })

  it('is unavailable for zero-step already-owned plans', () => {
    const owned = inputs({ pool: ['GGGYYY'], target: 'GGGYYY' })
    const state = stateWithResult(owned)
    if (!state.result) throw new Error('expected result')
    const zeroStep = {
      ...state,
      result: {
        ...state.result,
        options: [
          {
            best: 'GGGYYY',
            matched: 6,
            generations: 0,
            extra: false,
            mode: 'exact' as const,
            steps: [],
          },
        ],
      },
    }
    const save = selectStepSave(zeroStep)
    expect(save.allowed).toBe(false)
    expect(save.reason).toContain('already in the pool')
  })

  it('is unavailable when the result is stale', () => {
    const state = steppedState()
    const changed = plannerReducer(state, {
      type: 'setGenerations',
      value: 8,
    })
    const save = selectStepSave(changed)
    expect(save.allowed).toBe(false)
    expect(save.reason).toContain('Calculate')
  })
})
