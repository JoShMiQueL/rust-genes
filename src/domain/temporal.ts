import { countLetter } from './genetics'
import {
  plantCrossMinutes,
  plantFruitingMinutes,
  plantMatureMinutes,
  plantRipeHours,
  type PlantKind,
} from './plants'
import type { Genome } from './types'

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

export function fmtMinutes(minutes: number): string {
  const m = Math.max(0, Math.trunc(minutes))
  if (m === 0) return '0 min'
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

export function computeTemporalPlan(
  plan: TemporalPlanInput,
  plant: PlantKind,
): TemporalPlan {
  const crossPlant = plantCrossMinutes(plant)
  const maturePlant = plantMatureMinutes(plant)
  const fruitingPlant = plantFruitingMinutes(plant)

  const bestGreen = countG(plan.best)
  const finalFactor = 100 + 25 * bestGreen
  const matureDuration = Math.floor((maturePlant * 100) / finalFactor)
  const fruitingDuration = Math.floor((fruitingPlant * 100) / finalFactor)
  const harvest: TemporalHarvest = {
    greenGenes: bestGreen,
    factor: finalFactor,
    matureDuration,
    fruitingDuration,
    ripeHours: plantRipeHours(plant),
  }

  if (plan.steps.length === 0) {
    const ripeAt = Math.floor(
      (2100 + crossPlant * 100 + maturePlant * 100 + fruitingPlant * 100) /
        finalFactor,
    )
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
    const factor = 100 + 25 * greenGenes
    const toCross = Math.floor((21 * 100) / factor)
    const donorAt = t + Math.floor((16 * 100) / factor)
    const crossAt = t + toCross
    const crossDuration = Math.floor((crossPlant * 100) / factor)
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
