import { describe, expect, it } from 'bun:test'
import type { PlanOption, PlanStep } from '../../../domain'
import {
  createDefaultPlannerInputs,
  createInitialPlannerState,
} from './initial-state'
import { calculatePlan } from './planner-engine'
import { plannerReducer } from './planner-reducer'
import { selectPlanTimeline, selectStepDetail } from './planner-selectors'
import {
  buildPlanTimeline,
  buildStepDetail,
  clampStepIndex,
} from './planner-timeline'
import type { PlannerInputs, PlannerResult, PlannerState } from './types'

function step(
  centre: string,
  centreIsJunk: boolean,
  neighbours: readonly string[],
  result: string,
  matched: number,
): PlanStep {
  return { centre, centreIsJunk, neighbours, result, matched }
}

function steppedOption(): PlanOption {
  return {
    best: 'GGGYYY',
    matched: 6,
    generations: 2,
    mode: 'exact',
    extra: false,
    steps: [
      step('YYYYYY', false, ['GGGGGG', 'GGYYYY'], 'GGYYYY', 4),
      step('', true, ['GGYYYY', 'GGGYYY', 'YYYYYY'], 'GGGYYY', 6),
    ],
  }
}

function ownedOption(): PlanOption {
  return {
    best: 'GGGYYY',
    matched: 6,
    generations: 0,
    mode: 'exact',
    extra: false,
    steps: [],
  }
}

function mockResultWith(option: PlanOption): PlannerResult {
  return {
    inputKey: 'test-key',
    solverVersion: 1,
    options: [option],
    matchMode: 'exact',
    target: 'GGGYYY',
    generations: 6,
    planter: 'Large3x3',
    poolSize: 2,
  }
}

function stateWithSteps(): PlannerState {
  const initial = createInitialPlannerState()
  return {
    ...initial,
    inputs: { ...initial.inputs, pool: ['YYYYYY', 'GGGGGG'] },
    result: mockResultWith(steppedOption()),
    selectedOptionIndex: 0,
    currentStepIndex: 0,
  }
}

describe('buildPlanTimeline and buildStepDetail', () => {
  it('maps steps into timeline entries with generation numbers', () => {
    const timeline = buildPlanTimeline(steppedOption())
    expect(timeline.alreadyOwned).toBe(false)
    expect(timeline.stepCount).toBe(2)
    expect(timeline.finalResult).toBe('GGGYYY')
    expect(timeline.entries).toHaveLength(2)
    expect(timeline.entries[0]).toMatchObject({
      index: 0,
      generation: 1,
      result: 'GGYYYY',
      matched: 4,
      centreIsJunk: false,
      donorCount: 2,
    })
    expect(timeline.entries[1]).toMatchObject({
      generation: 2,
      centreIsJunk: true,
      donorCount: 3,
    })
  })

  it('flags already-owned plans as having no entries', () => {
    const timeline = buildPlanTimeline(ownedOption())
    expect(timeline.alreadyOwned).toBe(true)
    expect(timeline.stepCount).toBe(0)
    expect(timeline.entries).toHaveLength(0)
  })

  it('builds a detail with centre, ordered donors, result and matched label', () => {
    const detail = buildStepDetail(steppedOption(), 0)
    expect(detail).not.toBeNull()
    expect(detail?.generation).toBe(1)
    expect(detail?.stepCount).toBe(2)
    expect(detail?.centre).toBe('YYYYYY')
    expect(detail?.centreIsJunk).toBe(false)
    expect(detail?.donors).toEqual(['GGGGGG', 'GGYYYY'])
    expect(detail?.result).toBe('GGYYYY')
    expect(detail?.matchedLabel).toBe('4/6 slots')
  })

  it('represents junk centres without a parent genome', () => {
    const detail = buildStepDetail(steppedOption(), 1)
    expect(detail?.centreIsJunk).toBe(true)
    expect(detail?.centre).toBeNull()
    expect(detail?.centreLabel).toContain('Junk centre')
    expect(detail?.donors).toEqual(['GGYYYY', 'GGGYYY', 'YYYYYY'])
  })

  it('labels any-order matched scores with letters', () => {
    const anyOrder = { ...steppedOption(), mode: 'any-order' as const }
    const detail = buildStepDetail(anyOrder, 0)
    expect(detail?.matchedLabel).toBe('4/6 letters')
    expect(detail?.mode).toBe('any-order')
  })

  it('returns null for out-of-range or empty steps', () => {
    expect(buildStepDetail(steppedOption(), 5)).toBeNull()
    expect(buildStepDetail(ownedOption(), 0)).toBeNull()
  })

  it('clamps arbitrary step indices', () => {
    const option = steppedOption()
    expect(clampStepIndex(option, 0)).toBe(0)
    expect(clampStepIndex(option, 99)).toBe(1)
    expect(clampStepIndex(option, -4)).toBe(0)
    expect(clampStepIndex(ownedOption(), 3)).toBe(0)
  })
})

describe('step navigation reducer actions', () => {
  it('selects steps within bounds', () => {
    let state = stateWithSteps()
    state = plannerReducer(state, { type: 'selectStep', index: 1 })
    expect(state.currentStepIndex).toBe(1)

    state = plannerReducer(state, { type: 'selectStep', index: 99 })
    expect(state.currentStepIndex).toBe(1)

    state = plannerReducer(state, { type: 'selectStep', index: -3 })
    expect(state.currentStepIndex).toBe(0)
  })

  it('moves forward and backward without leaving the step range', () => {
    let state = stateWithSteps()
    state = plannerReducer(state, { type: 'stepForward' })
    expect(state.currentStepIndex).toBe(1)
    state = plannerReducer(state, { type: 'stepForward' })
    expect(state.currentStepIndex).toBe(1)

    state = plannerReducer(state, { type: 'stepBackward' })
    expect(state.currentStepIndex).toBe(0)
    state = plannerReducer(state, { type: 'stepBackward' })
    expect(state.currentStepIndex).toBe(0)
  })

  it('jumps to first and last steps', () => {
    let state = stateWithSteps()
    state = plannerReducer(state, { type: 'stepLast' })
    expect(state.currentStepIndex).toBe(1)
    state = plannerReducer(state, { type: 'stepFirst' })
    expect(state.currentStepIndex).toBe(0)
  })

  it('ignores step actions when there is no result or no steps', () => {
    const initial = createInitialPlannerState()
    expect(plannerReducer(initial, { type: 'stepForward' })).toBe(initial)

    const owned: PlannerState = {
      ...initial,
      result: mockResultWith(ownedOption()),
    }
    expect(plannerReducer(owned, { type: 'selectStep', index: 0 })).toBe(owned)
    expect(plannerReducer(owned, { type: 'stepLast' })).toBe(owned)
  })

  it('returns the same state when the step does not change', () => {
    const state = stateWithSteps()
    expect(plannerReducer(state, { type: 'selectStep', index: 0 })).toBe(state)
    expect(plannerReducer(state, { type: 'stepFirst' })).toBe(state)
  })

  it('resets the step when selecting another option', () => {
    const two: PlanOption[] = [steppedOption(), steppedOption()]
    const state: PlannerState = {
      ...stateWithSteps(),
      result: { ...mockResultWith(steppedOption()), options: two },
      currentStepIndex: 1,
    }
    const moved = plannerReducer(state, { type: 'selectOption', index: 1 })
    expect(moved.currentStepIndex).toBe(0)
  })
})

describe('timeline selectors', () => {
  function freshStateWithSteps(): PlannerState {
    const base = createDefaultPlannerInputs()
    const plannerInputs: PlannerInputs = {
      ...base,
      pool: ['YYYGGG'],
      matchMode: 'any-order',
    }
    const initial = createInitialPlannerState()
    const hydrated = plannerReducer(initial, {
      type: 'hydrate',
      inputs: plannerInputs,
    })
    const outcome = calculatePlan(plannerInputs)
    if (!outcome.ok) throw new Error('expected successful calculation')
    return plannerReducer(hydrated, { type: 'calculationCompleted', outcome })
  }

  it('selects a timeline only for fresh results', () => {
    const state = freshStateWithSteps()
    const timeline = selectPlanTimeline(state)
    expect(timeline).not.toBeNull()
    expect(timeline?.finalResult).toBe(state.result?.options[0]?.best)

    const stale = {
      ...state,
      inputs: { ...state.inputs, target: 'GGGGGG' },
    }
    expect(selectPlanTimeline(stale)).toBeNull()
  })

  it('selects step details that stay within the step range', () => {
    const state = freshStateWithSteps()
    const detail = selectStepDetail(state)
    const option = state.result?.options[0]
    if (!option || option.steps.length === 0) {
      expect(detail).toBeNull()
      return
    }
    expect(detail).not.toBeNull()
    expect(detail?.result).toBe(option.steps[0]?.result)

    const beyond = { ...state, currentStepIndex: 999 }
    const clamped = selectStepDetail(beyond)
    expect(clamped?.index).toBe(option.steps.length - 1)
  })

  it('returns null detail for already-owned zero-step options', () => {
    const initial = createInitialPlannerState()
    const state: PlannerState = {
      ...initial,
      result: mockResultWith(ownedOption()),
    }
    expect(selectStepDetail(state)).toBeNull()
  })
})
