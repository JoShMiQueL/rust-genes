import { describe, expect, it } from 'bun:test'
import type { PlanOption } from '../../../domain'
import {
  createDefaultPlannerInputs,
  createInitialPlannerState,
} from './initial-state'
import { calculatePlan } from './planner-engine'
import { plannerReducer } from './planner-reducer'
import {
  TARGET_PRESETS,
  type PlannerInputs,
  type PlannerResult,
  type PlannerState,
} from './types'

function mockOption(
  best: string,
  matched: number,
  mode: 'exact' | 'any-order' = 'exact',
): PlanOption {
  return {
    best,
    matched,
    generations: 1,
    steps: [],
    extra: false,
    mode,
  }
}

function mockResult(
  options: readonly PlanOption[] = [
    mockOption('GGGYYY', 6),
    mockOption('GGYYYY', 5),
  ],
): PlannerResult {
  return {
    inputKey: 'test-key',
    solverVersion: 1,
    options,
    matchMode: 'exact',
    target: 'GGGYYY',
    generations: 6,
    planter: 'Large3x3',
    poolSize: 2,
  }
}

function stateWithResult(
  inputs: PlannerInputs = createDefaultPlannerInputs(),
): PlannerState {
  const initial = createInitialPlannerState()
  const hydrated = plannerReducer(initial, { type: 'hydrate', inputs })
  return {
    ...hydrated,
    result: mockResult(),
    selectedOptionIndex: 1,
    currentStepIndex: 2,
  }
}

function withPool(pool: readonly string[]): PlannerState {
  return plannerReducer(createInitialPlannerState(), {
    type: 'hydrate',
    inputs: { ...createDefaultPlannerInputs(), pool },
  })
}

describe('pool actions', () => {
  it('adds normalized genes, validates input and rejects duplicates', () => {
    let state = plannerReducer(createInitialPlannerState(), {
      type: 'setPoolDraft',
      value: ' gggyyy ',
    })
    state = plannerReducer(state, { type: 'addGene' })
    expect(state.inputs.pool).toEqual(['GGGYYY'])
    expect(state.poolDraft).toBe('')
    expect(state.poolError).toBeNull()

    state = plannerReducer(state, { type: 'setPoolDraft', value: 'GGG' })
    state = plannerReducer(state, { type: 'addGene' })
    expect(state.inputs.pool).toEqual(['GGGYYY'])
    expect(state.poolError).toContain('6 letters')
    expect(state.poolDraft).toBe('GGG')

    state = plannerReducer(state, {
      type: 'setPoolDraft',
      value: 'GGGYYZ',
    })
    state = plannerReducer(state, { type: 'addGene' })
    expect(state.poolError).toContain('G, Y, H, W, and X')

    state = plannerReducer(state, {
      type: 'setPoolDraft',
      value: 'gggyyy',
    })
    state = plannerReducer(state, { type: 'addGene' })
    expect(state.inputs.pool).toEqual(['GGGYYY'])
    expect(state.poolError).toBe('That gene is already in the pool.')

    state = plannerReducer(state, { type: 'setPoolDraft', value: '' })
    state = plannerReducer(state, { type: 'addGene' })
    expect(state.poolError).toContain('Enter a gene')
  })

  it('adds a scanned gene, invalidating results and reporting duplicates', () => {
    let state = withPool(['GGGYYY'])
    state = {
      ...state,
      result: mockResult(),
      selectedOptionIndex: 1,
      currentStepIndex: 2,
    }
    state = plannerReducer(state, { type: 'addScannedGene', genome: 'YYGGYY' })
    expect(state.inputs.pool).toEqual(['GGGYYY', 'YYGGYY'])
    expect(state.result).toBeNull()
    expect(state.selectedOptionIndex).toBe(0)
    expect(state.currentStepIndex).toBe(0)
    expect(state.notice?.tone).toBe('success')
    expect(state.notice?.message).toContain('YYGGYY was added to the pool')
    expect(state.notice?.message).toContain('previous results were cleared')

    const duplicate = plannerReducer(state, {
      type: 'addScannedGene',
      genome: 'GGGYYY',
    })
    expect(duplicate.inputs.pool).toEqual(['GGGYYY', 'YYGGYY'])
    expect(duplicate.notice?.tone).toBe('info')
    expect(duplicate.notice?.message).toContain('already in the pool')

    const noResult = plannerReducer(createInitialPlannerState(), {
      type: 'addScannedGene',
      genome: 'GYYXWX',
    })
    expect(noResult.inputs.pool).toEqual(['GYYXWX'])
    expect(noResult.notice?.message).toContain('from the latest scan')
    expect(noResult.result).toBeNull()
  })

  it('clears pool errors while editing the draft without invalidating results', () => {
    const state = stateWithResult()
    const withError = { ...state, poolError: 'previous error' }
    const next = plannerReducer(withError, {
      type: 'setPoolDraft',
      value: 'GGGYYY',
    })
    expect(next.poolError).toBeNull()
    expect(next.result).toBe(withError.result)
  })

  it('removes genes preserving insertion order and invalidating results', () => {
    let state = withPool(['GGGYYY', 'YYGGYY', 'GGGGYY'])
    state = { ...state, result: mockResult(), selectedOptionIndex: 1 }
    state = plannerReducer(state, { type: 'removeGene', index: 1 })
    expect(state.inputs.pool).toEqual(['GGGYYY', 'GGGGYY'])
    expect(state.result).toBeNull()
    expect(state.selectedOptionIndex).toBe(0)
    expect(state.currentStepIndex).toBe(0)
    expect(state.notice?.message).toContain('Uncalculated changes')

    const unchanged = plannerReducer(state, {
      type: 'removeGene',
      index: 99,
    })
    expect(unchanged).toBe(state)
  })

  it('clears the pool, results, selection and step with a notice', () => {
    const state = stateWithResult({
      ...createDefaultPlannerInputs(),
      pool: ['GGGYYY'],
    })
    const cleared = plannerReducer(
      { ...state, poolDraft: 'GGG' },
      { type: 'clearPool' },
    )
    expect(cleared.inputs.pool).toEqual([])
    expect(cleared.poolDraft).toBe('')
    expect(cleared.result).toBeNull()
    expect(cleared.selectedOptionIndex).toBe(0)
    expect(cleared.currentStepIndex).toBe(0)
    expect(cleared.notice).toEqual({
      tone: 'info',
      message: 'Pool cleared. Results have been cleared.',
    })

    const alreadyEmpty = plannerReducer(createInitialPlannerState(), {
      type: 'clearPool',
    })
    expect(alreadyEmpty.notice?.message).toBe('The pool was already empty.')
  })
})

describe('target, generations and modes', () => {
  it('normalizes targets, supports presets and validates on demand', () => {
    let state = plannerReducer(createInitialPlannerState(), {
      type: 'setTarget',
      value: ' gggyyy ',
    })
    expect(state.inputs.target).toBe('GGGYYY')
    expect(state.targetError).toBeNull()

    for (const preset of TARGET_PRESETS) {
      state = plannerReducer(state, {
        type: 'setTarget',
        value: preset.value,
      })
      expect(state.inputs.target).toBe(preset.value)
    }

    state = plannerReducer(state, { type: 'setTarget', value: 'ggg' })
    expect(state.inputs.target).toBe('GGG')
    state = plannerReducer(state, { type: 'validateTarget' })
    expect(state.targetError).toContain('6 letters')
    state = plannerReducer(state, { type: 'setTarget', value: 'GGGYYY' })
    expect(state.targetError).toBeNull()
  })

  it('clamps generations, reports adjustments and validates invalid input', () => {
    let state = plannerReducer(createInitialPlannerState(), {
      type: 'setGenerations',
      value: 0,
    })
    expect(state.inputs.generations).toBe(1)
    expect(state.generationsNotice).toBe('Adjusted to 1 (minimum).')

    state = plannerReducer(state, { type: 'setGenerations', value: 99 })
    expect(state.inputs.generations).toBe(12)
    expect(state.generationsNotice).toBe('Adjusted to 12 (maximum).')

    state = plannerReducer(state, { type: 'setGenerations', value: '8' })
    expect(state.inputs.generations).toBe(8)
    expect(state.generationsNotice).toBeNull()

    state = plannerReducer(state, { type: 'setGenerations', value: 'abc' })
    expect(state.inputs.generations).toBe(8)
    expect(state.generationsNotice).toContain('1 and 12')

    const outOfRange = {
      ...createInitialPlannerState(),
      inputs: {
        ...createDefaultPlannerInputs(),
        generations: 99,
      },
    }
    const clamped = plannerReducer(outOfRange, {
      type: 'clampGenerations',
    })
    expect(clamped.inputs.generations).toBe(12)
  })

  it('invalidates results for matchMode and planter but not for plant', () => {
    const state = stateWithResult()
    const changedMode = plannerReducer(state, {
      type: 'setMatchMode',
      mode: 'any-order',
    })
    expect(changedMode.inputs.matchMode).toBe('any-order')
    expect(changedMode.result).toBeNull()
    expect(changedMode.notice?.message).toContain('Uncalculated changes')

    const changedPlanter = plannerReducer(state, {
      type: 'setPlanter',
      planter: 'Triangle',
    })
    expect(changedPlanter.inputs.planter).toBe('Triangle')
    expect(changedPlanter.result).toBeNull()
    expect(changedPlanter.notice?.message).toContain('Uncalculated changes')

    const changedPlant = plannerReducer(state, {
      type: 'setPlant',
      plant: 'Rose',
    })
    expect(changedPlant.inputs.plant).toBe('Rose')
    expect(changedPlant.result).toBe(state.result)
    expect(changedPlant.selectedOptionIndex).toBe(1)
    expect(changedPlant.currentStepIndex).toBe(2)
    expect(changedPlant.notice).toBe(state.notice)
  })

  it('does not invalidate when target, generations, mode or planter stay the same', () => {
    const state = stateWithResult()
    expect(
      plannerReducer(state, {
        type: 'setTarget',
        value: state.inputs.target,
      }).result,
    ).toBe(state.result)
    expect(
      plannerReducer(state, {
        type: 'setGenerations',
        value: state.inputs.generations,
      }).result,
    ).toBe(state.result)
    expect(
      plannerReducer(state, {
        type: 'setMatchMode',
        mode: state.inputs.matchMode,
      }).result,
    ).toBe(state.result)
    expect(
      plannerReducer(state, {
        type: 'setPlanter',
        planter: state.inputs.planter,
      }).result,
    ).toBe(state.result)
  })
})

describe('selection, calculation and hydration', () => {
  it('selects options within bounds and resets the step', () => {
    let state = stateWithResult()
    state = plannerReducer(state, { type: 'selectOption', index: 0 })
    expect(state.selectedOptionIndex).toBe(0)
    expect(state.currentStepIndex).toBe(0)

    state = plannerReducer(state, { type: 'selectOption', index: 99 })
    expect(state.selectedOptionIndex).toBe(1)
    expect(state.currentStepIndex).toBe(0)

    state = plannerReducer(state, { type: 'selectOption', index: -5 })
    expect(state.selectedOptionIndex).toBe(0)

    const noResult = plannerReducer(createInitialPlannerState(), {
      type: 'selectOption',
      index: 2,
    })
    expect(noResult.selectedOptionIndex).toBe(0)
    expect(noResult.currentStepIndex).toBe(0)
  })

  it('applies successful and failed calculation outcomes', () => {
    const initial = createInitialPlannerState()
    const successOutcome = calculatePlan({
      ...createDefaultPlannerInputs(),
      pool: ['YYYGGG'],
      matchMode: 'any-order',
    })
    expect(successOutcome.ok).toBe(true)
    const withResult = plannerReducer(initial, {
      type: 'calculationCompleted',
      outcome: successOutcome,
    })
    expect(withResult.result?.options.length).toBeGreaterThan(0)
    expect(withResult.selectedOptionIndex).toBe(0)
    expect(withResult.currentStepIndex).toBe(0)
    expect(withResult.poolError).toBeNull()
    expect(withResult.targetError).toBeNull()
    expect(withResult.notice?.tone).toBe('success')

    const failureOutcome = calculatePlan({
      ...createDefaultPlannerInputs(),
      pool: [],
    })
    const failed = plannerReducer(withResult, {
      type: 'calculationCompleted',
      outcome: failureOutcome,
    })
    expect(failed.result).toBeNull()
    expect(failed.poolError).toContain('Add at least one gene')
    expect(failed.notice?.tone).toBe('error')
  })

  it('hydrates persisted inputs and clears transient state', () => {
    const persisted: PlannerInputs = {
      pool: ['GGGYYY'],
      target: 'GGYYYY',
      generations: 9,
      plant: 'Rose',
      planter: 'Small',
      matchMode: 'any-order',
    }
    const dirty: PlannerState = {
      ...stateWithResult(),
      poolDraft: 'GGG',
      poolError: 'error',
      targetError: 'error',
      generationsNotice: 'notice',
    }
    const hydrated = plannerReducer(dirty, {
      type: 'hydrate',
      inputs: persisted,
    })
    expect(hydrated.inputs).toEqual(persisted)
    expect(hydrated.hydrated).toBe(true)
    expect(hydrated.poolDraft).toBe('')
    expect(hydrated.poolError).toBeNull()
    expect(hydrated.targetError).toBeNull()
    expect(hydrated.generationsNotice).toBeNull()
    expect(hydrated.result).toBeNull()
    expect(hydrated.selectedOptionIndex).toBe(0)
    expect(hydrated.currentStepIndex).toBe(0)
    expect(hydrated.notice).toBeNull()
  })

  it('dismisses notices', () => {
    const state = stateWithResult()
    const withNotice = {
      ...state,
      notice: { tone: 'info' as const, message: 'hello' },
    }
    expect(
      plannerReducer(withNotice, { type: 'dismissNotice' }).notice,
    ).toBeNull()
  })
})

describe('save step result actions', () => {
  function steppedResult(): PlannerResult {
    return {
      ...mockResult([
        {
          best: 'GGYYYY',
          matched: 5,
          generations: 2,
          extra: false,
          mode: 'exact' as const,
          steps: [
            {
              centre: 'YYYGGG',
              centreIsJunk: false,
              neighbours: ['GGHHHH'],
              result: 'GYGHGH',
              matched: 2,
            },
            {
              centre: 'GYGHGH',
              centreIsJunk: false,
              neighbours: ['GGHHHH'],
              result: 'GGYYYY',
              matched: 5,
            },
          ],
        },
      ]),
    }
  }

  function stepResultState(): PlannerState {
    const inputs = {
      ...createDefaultPlannerInputs(),
      pool: ['YYYGGG', 'GGHHHH'],
    }
    let state = plannerReducer(createInitialPlannerState(), {
      type: 'hydrate',
      inputs,
    })
    state = {
      ...state,
      result: steppedResult(),
      selectedOptionIndex: 0,
      currentStepIndex: 1,
    }
    return state
  }

  it('saves the viewed step result to the pool and clears stale results', () => {
    const state = stepResultState()
    const next = plannerReducer(state, { type: 'saveStepResult' })
    expect(next.inputs.pool).toEqual(['YYYGGG', 'GGHHHH', 'GGYYYY'])
    expect(next.result).toBeNull()
    expect(next.selectedOptionIndex).toBe(0)
    expect(next.currentStepIndex).toBe(0)
    expect(next.notice?.tone).toBe('success')
    expect(next.notice?.message).toContain('GGYYYY')
    expect(next.notice?.message).toContain('cleared')
    expect(next.pendingRecalculate).toBe(false)
  })

  it('saves the first step when navigating backwards', () => {
    const state = { ...stepResultState(), currentStepIndex: 0 }
    const next = plannerReducer(state, { type: 'saveStepResult' })
    expect(next.inputs.pool).toContain('GYGHGH')
  })

  it('does not duplicate a genome already in the pool and keeps results', () => {
    const state = stepResultState()
    const withGene: PlannerState = {
      ...state,
      inputs: { ...state.inputs, pool: [...state.inputs.pool, 'GGYYYY'] },
    }
    const next = plannerReducer(withGene, { type: 'saveStepResult' })
    expect(next.inputs.pool).toEqual(withGene.inputs.pool)
    expect(next.result).toBe(withGene.result)
    expect(next.notice?.tone).toBe('info')
    expect(next.notice?.message).toContain('already in the pool')
    expect(next.pendingRecalculate).toBe(false)
  })

  it('does nothing when there is no result or no steps', () => {
    const initial = plannerReducer(createInitialPlannerState(), {
      type: 'hydrate',
      inputs: createDefaultPlannerInputs(),
    })
    expect(plannerReducer(initial, { type: 'saveStepResult' })).toBe(initial)
    expect(
      plannerReducer(initial, { type: 'saveStepResultAndRecalculate' }),
    ).toBe(initial)

    const zeroStep: PlannerState = {
      ...initial,
      result: mockResult([mockOption('GGGYYY', 6)]),
    }
    expect(plannerReducer(zeroStep, { type: 'saveStepResult' })).toBe(zeroStep)
  })

  it('saves and marks pending recalculation without clearing inputs', () => {
    const state = stepResultState()
    const next = plannerReducer(state, {
      type: 'saveStepResultAndRecalculate',
    })
    expect(next.inputs.pool).toEqual(['YYYGGG', 'GGHHHH', 'GGYYYY'])
    expect(next.pendingRecalculate).toBe(true)
    expect(next.notice).toBeNull()
    expect(next.result).toBe(state.result)
  })

  it('recalculated outcome lands fresh and clears pendingRecalculate', () => {
    const state = stepResultState()
    const saved = plannerReducer(state, {
      type: 'saveStepResultAndRecalculate',
    })
    const outcome = calculatePlan(saved.inputs)
    expect(outcome.ok).toBe(true)
    const done = plannerReducer(saved, {
      type: 'calculationCompleted',
      outcome,
    })
    expect(done.pendingRecalculate).toBe(false)
    expect(done.result).not.toBeNull()
    if (outcome.ok) {
      expect(done.result?.inputKey).toBe(outcome.result.inputKey)
    }
  })

  it('keeps the saved pool when recalculation fails', () => {
    const state = stepResultState()
    const saved = plannerReducer(state, {
      type: 'saveStepResultAndRecalculate',
    })
    const failedOutcome = {
      ok: false as const,
      poolError: 'bad',
      targetError: null,
      notice: { tone: 'error' as const, message: 'fail' },
    }
    const done = plannerReducer(saved, {
      type: 'calculationCompleted',
      outcome: failedOutcome,
    })
    expect(done.pendingRecalculate).toBe(false)
    expect(done.inputs.pool).toEqual(saved.inputs.pool)
    expect(done.notice?.tone).toBe('error')
  })
})
