import {
  MATCH_MODE_LABELS,
  SLOTS,
  type MatchMode,
  type PlanOption,
  type PlanStep,
} from '../../../domain'

export interface TimelineEntry {
  readonly index: number
  readonly generation: number
  readonly result: string
  readonly matched: number
  readonly centreIsJunk: boolean
  readonly donorCount: number
}

export interface StepDetail {
  readonly index: number
  readonly generation: number
  readonly stepCount: number
  readonly centre: string | null
  readonly centreIsJunk: boolean
  readonly centreLabel: string
  readonly donors: readonly string[]
  readonly donorCount: number
  readonly result: string
  readonly matched: number
  readonly requiredMatches: number
  readonly mode: MatchMode
  readonly modeLabel: string
  readonly matchedLabel: string
}

export interface PlanTimeline {
  readonly alreadyOwned: boolean
  readonly stepCount: number
  readonly finalResult: string
  readonly finalMatched: number
  readonly entries: readonly TimelineEntry[]
}

export function buildPlanTimeline(option: PlanOption): PlanTimeline {
  return {
    alreadyOwned: option.steps.length === 0,
    stepCount: option.steps.length,
    finalResult: option.best,
    finalMatched: option.matched,
    entries: option.steps.map((step, index) => ({
      index,
      generation: index + 1,
      result: step.result,
      matched: step.matched,
      centreIsJunk: step.centreIsJunk,
      donorCount: step.neighbours.length,
    })),
  }
}

export function clampStepIndex(option: PlanOption, index: number): number {
  const max = option.steps.length - 1
  if (max < 0) return 0
  if (!Number.isFinite(index)) return 0
  return Math.min(max, Math.max(0, Math.trunc(index)))
}

export function buildStepDetail(
  option: PlanOption,
  index: number,
): StepDetail | null {
  const step: PlanStep | undefined = option.steps[index]
  if (!step) return null
  const modeLabel = MATCH_MODE_LABELS[option.mode]
  return {
    index,
    generation: index + 1,
    stepCount: option.steps.length,
    centre: step.centreIsJunk ? null : step.centre,
    centreIsJunk: step.centreIsJunk,
    centreLabel: step.centreIsJunk
      ? 'Junk centre (random seed, no parent genome)'
      : 'Centre genome',
    donors: step.neighbours,
    donorCount: step.neighbours.length,
    result: step.result,
    matched: step.matched,
    requiredMatches: SLOTS,
    mode: option.mode,
    modeLabel,
    matchedLabel:
      option.mode === 'any-order'
        ? `${step.matched}/${SLOTS} letters`
        : `${step.matched}/${SLOTS} slots`,
  }
}
