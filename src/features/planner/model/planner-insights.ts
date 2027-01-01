import {
  MATCH_MODE_LABELS,
  SLOTS,
  computeTemporalPlan,
  fmtMinutes,
  isGoalReached,
  parsePool,
  plantLabel,
  targetReachable,
  tryParseGenome,
  type MatchMode,
  type PlanOption,
  type PlantKind,
} from '../../../domain'

export const VIABILITY_STATUSES = [
  'achieved',
  'reachable',
  'unreachable',
] as const
export type ViabilityStatus = (typeof VIABILITY_STATUSES)[number]

export const VIABILITY_STATUS_LABELS = {
  achieved: 'Target achieved',
  reachable: 'Target reachable',
  unreachable: 'Target unreachable',
} as const satisfies Record<ViabilityStatus, string>

export interface ViabilityInputs {
  readonly pool: readonly string[]
  readonly target: string
  readonly matchMode: MatchMode
}

export interface ViabilitySummary {
  readonly mode: MatchMode
  readonly status: ViabilityStatus
  readonly targetReachable: boolean
  readonly targetAchieved: boolean
  readonly alreadyOwned: boolean
  readonly needsGenerations: boolean
  readonly matched: number
  readonly requiredMatches: number
  readonly generations: number
  readonly headline: string
  readonly explanation: string
}

export interface TemporalStepSummary {
  readonly index: number
  readonly greenGenes: number
  readonly factor: number
  readonly factorLabel: string
  readonly plantAt: number
  readonly plantAtLabel: string
  readonly donorAt: number
  readonly donorAtLabel: string
  readonly crossAt: number
  readonly crossAtLabel: string
  readonly matureAt: number
  readonly matureAtLabel: string
  readonly crossDurationMinutes: number
  readonly crossDurationLabel: string
}

export interface TemporalSummary {
  readonly plant: PlantKind
  readonly plantLabel: string
  readonly alreadyOwned: boolean
  readonly totalToGenMinutes: number
  readonly totalToGenLabel: string
  readonly harvestGreenGenes: number
  readonly harvestFactor: number
  readonly harvestFactorLabel: string
  readonly matureDurationMinutes: number
  readonly matureDurationLabel: string
  readonly fruitingDurationMinutes: number
  readonly fruitingDurationLabel: string
  readonly ripeHours: number
  readonly ripeAtMinutes: number
  readonly ripeAtLabel: string
  readonly steps: readonly TemporalStepSummary[]
}

function formatFactor(factor: number): string {
  return `${factor.toFixed(2)}×`
}

function generationWord(count: number): string {
  return count === 1 ? 'generation' : 'generations'
}

function modeRule(mode: MatchMode): string {
  const label = MATCH_MODE_LABELS[mode]
  return mode === 'exact'
    ? `In ${label} scoring, every target letter must already exist in its exact slot in at least one pool gene.`
    : `In ${label} scoring, the pool must be able to cover all target letters across the six slots in any order.`
}

export function buildViabilitySummary(
  inputs: ViabilityInputs,
  option: PlanOption,
): ViabilitySummary | null {
  const targetGenome = tryParseGenome(inputs.target)
  if (!targetGenome) return null

  const pool = parsePool(inputs.pool.join(' '))
  const mode = inputs.matchMode
  const reachable = targetReachable(pool, targetGenome, mode)
  const bestGenome = tryParseGenome(option.best)
  const targetAchieved = bestGenome
    ? isGoalReached(bestGenome, targetGenome, mode)
    : option.matched === SLOTS
  const alreadyOwned = option.generations === 0
  const matched = option.matched
  const generations = option.generations
  const status: ViabilityStatus = !reachable
    ? 'unreachable'
    : targetAchieved
      ? 'achieved'
      : 'reachable'

  const optionClause = alreadyOwned
    ? targetAchieved
      ? `${option.best} is already in the pool, so no generations are needed.`
      : `${option.best} is already in the pool, so it needs no generations, but it matches ${matched}/${SLOTS}.`
    : targetAchieved
      ? `${option.best} reaches the target in ${generations} ${generationWord(generations)}.`
      : `This option matches ${matched}/${SLOTS} after ${generations} ${generationWord(generations)}.`

  let headline: string
  let explanation: string
  if (status === 'unreachable') {
    headline = `${VIABILITY_STATUS_LABELS.unreachable} (${MATCH_MODE_LABELS[mode]})`
    explanation = `${modeRule(mode)} ${optionClause} Add donors that cover the target or switch match mode.`
  } else if (status === 'achieved') {
    headline = alreadyOwned
      ? 'Target already owned'
      : VIABILITY_STATUS_LABELS.achieved
    // When the target is already owned the reachability rule adds nothing
    // actionable, so keep the explanation short.
    explanation = alreadyOwned
      ? optionClause
      : `${optionClause} ${modeRule(mode)}`
  } else {
    headline = alreadyOwned
      ? 'Best result already owned; target still reachable'
      : 'Target reachable, not reached by this option'
    explanation = `${modeRule(mode)} ${optionClause} Try more generations, another option, or a different planter.`
  }

  return {
    mode,
    status,
    targetReachable: reachable,
    targetAchieved,
    alreadyOwned,
    needsGenerations: !alreadyOwned,
    matched,
    requiredMatches: SLOTS,
    generations,
    headline,
    explanation,
  }
}

export function buildTemporalSummary(
  option: PlanOption,
  plant: PlantKind,
): TemporalSummary {
  const plan = computeTemporalPlan(
    {
      best: option.best,
      steps: option.steps.map((step) => ({
        centre: step.centre,
        centreIsJunk: step.centreIsJunk,
      })),
    },
    plant,
  )

  return {
    plant,
    plantLabel: plantLabel(plant),
    alreadyOwned: plan.alreadyOwned,
    totalToGenMinutes: plan.totalToGen,
    totalToGenLabel: fmtMinutes(plan.totalToGen),
    harvestGreenGenes: plan.harvest.greenGenes,
    harvestFactor: plan.harvest.factor,
    harvestFactorLabel: formatFactor(plan.harvest.factor),
    matureDurationMinutes: plan.harvest.matureDuration,
    matureDurationLabel: fmtMinutes(plan.harvest.matureDuration),
    fruitingDurationMinutes: plan.harvest.fruitingDuration,
    fruitingDurationLabel: fmtMinutes(plan.harvest.fruitingDuration),
    ripeHours: plan.harvest.ripeHours,
    ripeAtMinutes: plan.ripeAt,
    ripeAtLabel: fmtMinutes(plan.ripeAt),
    steps: plan.steps.map((step) => ({
      index: step.index,
      greenGenes: step.greenGenes,
      factor: step.factor,
      factorLabel: formatFactor(step.factor),
      plantAt: step.plantAt,
      plantAtLabel: fmtMinutes(step.plantAt),
      donorAt: step.donorAt,
      donorAtLabel: fmtMinutes(step.donorAt),
      crossAt: step.crossAt,
      crossAtLabel: fmtMinutes(step.crossAt),
      matureAt: step.matureAt,
      matureAtLabel: fmtMinutes(step.matureAt),
      crossDurationMinutes: step.crossDuration,
      crossDurationLabel: fmtMinutes(step.crossDuration),
    })),
  }
}
