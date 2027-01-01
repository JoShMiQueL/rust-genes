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
})
