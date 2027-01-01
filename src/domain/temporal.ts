import { countLetter } from './genetics'
import {
  plantCrossMinutes,
  plantFruitingMinutes,
  plantMatureMinutes,
  plantRipeHours,
  type PlantKind,
} from './plants'
import type { Genome } from './types'

export const MINUTE_ROUNDINGS = ['floor', 'round', 'ceil'] as const
export type MinuteRounding = (typeof MINUTE_ROUNDINGS)[number]
export const DEFAULT_MINUTE_ROUNDING: MinuteRounding = 'round'

export interface TemporalStepInput {
  readonly centre: string | Genome
  readonly centreIsJunk: boolean
}

export interface TemporalPlanInput {
  readonly best: string | Genome
  readonly steps: readonly TemporalStepInput[]
}

export interface TemporalStepSchedule {
  readonly index: number
  readonly greenGenes: number
  readonly factor: number
  readonly plantAt: number
  readonly donorAt: number
  readonly crossAt: number
  readonly matureAt: number
  readonly toCross: number
  readonly crossDuration: number
}

export interface TemporalHarvest {
  readonly greenGenes: number
  readonly factor: number
  readonly matureDuration: number
  readonly fruitingDuration: number
  readonly ripeHours: number
}

export interface TemporalPlan {
  readonly steps: readonly TemporalStepSchedule[]
  readonly totalToGen: number
  readonly harvest: TemporalHarvest
  readonly ripeAt: number
  readonly alreadyOwned: boolean
}

export function countG(value: string | Genome): number {
  if (typeof value === 'string') {
    let count = 0
    for (const char of value) {
      if (char === 'G') count += 1
    }
    return count
  }
  return countLetter(value, 0)
}

export function greenFactor(greenGenes: number): number {
  return 1 + 0.25 * greenGenes
}

export function roundMinutes(
  minutes: number,
  rounding: MinuteRounding = DEFAULT_MINUTE_ROUNDING,
): number {
  const safe = Number.isFinite(minutes) ? Math.max(0, minutes) : 0
  if (rounding === 'floor') return Math.floor(safe)
  if (rounding === 'ceil') return Math.ceil(safe)
  return Math.round(safe)
}

export function fmtMinutes(
  minutes: number,
  rounding: MinuteRounding = DEFAULT_MINUTE_ROUNDING,
): string {
  const total = roundMinutes(minutes, rounding)
  if (total === 0) return '0 min'
  if (total < 60) return `${total} min`
  return `${Math.floor(total / 60)}h ${total % 60}m`
}

export function computeTemporalPlan(
  plan: TemporalPlanInput,
  plant: PlantKind,
): TemporalPlan {
  const crossPlant = plantCrossMinutes(plant)
  const maturePlant = plantMatureMinutes(plant)
  const fruitingPlant = plantFruitingMinutes(plant)

  const bestGreen = countG(plan.best)
  const finalFactor = greenFactor(bestGreen)
  const matureDuration = maturePlant / finalFactor
  const fruitingDuration = fruitingPlant / finalFactor
  const harvest: TemporalHarvest = {
    greenGenes: bestGreen,
    factor: finalFactor,
    matureDuration,
    fruitingDuration,
    ripeHours: plantRipeHours(plant),
  }

  if (plan.steps.length === 0) {
    const ripeAt = (21 + crossPlant + maturePlant + fruitingPlant) / finalFactor
    return {
      steps: [],
      totalToGen: 0,
      harvest,
      ripeAt,
      alreadyOwned: true,
    }
  }

  const steps: TemporalStepSchedule[] = []
  let t = 0
  for (const [index, step] of plan.steps.entries()) {
    const greenGenes = step.centreIsJunk ? 0 : countG(step.centre)
    const factor = greenFactor(greenGenes)
    const toCross = 21 / factor
    const donorAt = t + 16 / factor
    const crossAt = t + toCross
    const crossDuration = crossPlant / factor
    const matureAt = crossAt + crossDuration
    steps.push({
      index,
      greenGenes,
      factor,
      plantAt: t,
      donorAt,
      crossAt,
      matureAt,
      toCross,
      crossDuration,
    })
    t = matureAt
  }

  return {
    steps,
    totalToGen: t,
    harvest,
    ripeAt: t + matureDuration + fruitingDuration,
    alreadyOwned: false,
  }
}
