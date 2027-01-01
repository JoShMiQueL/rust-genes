import {
  JUNK_GENOME,
  formatGenome,
  genomesEqual,
  matches,
  tryParseGenome,
} from './genetics'
import { addU64 } from './rng'
import { solveOptions, type Solution } from './solver'
import { SLOTS, SLOT_INDICES, type Genome } from './types'

export const BASE_SEED = 88172645463325252n
export const EXTRA_SEED_OFFSET = 99991n
export const OPTIONS_LIMIT = 3
export const EXTRA_GENERATIONS = 4
export const MAX_OPTION_GENERATIONS = 12

export interface PlanStep {
  readonly centre: string
  readonly centreIsJunk: boolean
  readonly neighbours: readonly string[]
  readonly result: string
  readonly matched: number
}

export interface PlanOption {
  readonly best: string
  readonly matched: number
  readonly generations: number
  readonly steps: readonly PlanStep[]
  readonly extra: boolean
}

export function parsePool(raw: string): Genome[] {
  const pool: Genome[] = []
  const normalized = raw
    .replace(/,/g, ' ')
    .replace(/\n/g, ' ')
    .replace(/\t/g, ' ')
  for (const part of normalized.split(' ')) {
    const token = part.trim()
    if (token === '') continue
    const genome = tryParseGenome(token)
    if (genome && !pool.some((existing) => genomesEqual(existing, genome))) {
      pool.push(genome)
    }
  }
  return pool
}

export function targetReachableExact(
  pool: readonly Genome[],
  target: Genome,
): boolean {
  for (const slot of SLOT_INDICES) {
    if (!pool.some((genome) => genome[slot] === target[slot])) return false
  }
  return true
}

export function targetReachableUnordered(
  pool: readonly Genome[],
  target: Genome,
): boolean {
  let masks: boolean[] = new Array<boolean>(64).fill(false)
  masks[0] = true
  for (const targetSlot of SLOT_INDICES) {
    const letter = target[targetSlot]
    const next = new Array<boolean>(64).fill(false)
    for (let mask = 0; mask < 64; mask++) {
      if (!masks[mask]) continue
      for (const slot of SLOT_INDICES) {
        const bit = 1 << slot
        if ((mask & bit) !== 0) continue
        if (pool.some((genome) => genome[slot] === letter)) {
          next[mask | bit] = true
        }
      }
    }
    masks = next
  }
  return masks[63] ?? false
}

export function resolveOption(
  initial: readonly Genome[],
  target: Genome,
  solution: Solution,
  extra: boolean,
): PlanOption {
  const evolving: Genome[] = [...initial]
  const steps: PlanStep[] = []

  for (const step of solution.steps) {
    const centre = step.centreIsJunk
      ? ''
      : formatGenome(evolving[step.centre] ?? JUNK_GENOME)
    const neighbours = step.neighbours.map((index) =>
      formatGenome(evolving[index] ?? JUNK_GENOME),
    )
    evolving.push(step.result)
    steps.push({
      centre,
      centreIsJunk: step.centreIsJunk,
      neighbours,
      result: formatGenome(step.result),
      matched: matches(step.result, target),
    })
  }

  return {
    best: formatGenome(solution.best),
    matched: solution.matched,
    generations: solution.generations,
    steps,
    extra,
  }
}

export function buildOptions(
  pool: readonly Genome[],
  target: Genome,
  gens: number,
  maxN: number,
): PlanOption[] {
  if (pool.length === 0) return []
  const base = solveOptions(pool, target, gens, BASE_SEED, OPTIONS_LIMIT, maxN)
  const out: PlanOption[] = []
  const firstBase = base[0]
  if (!firstBase) return out

  if (
    firstBase.matched < SLOTS &&
    gens < MAX_OPTION_GENERATIONS &&
    targetReachableExact(pool, target)
  ) {
    const extraGens =
      gens + EXTRA_GENERATIONS > MAX_OPTION_GENERATIONS
        ? MAX_OPTION_GENERATIONS
        : gens + EXTRA_GENERATIONS
    const extras = solveOptions(
      pool,
      target,
      extraGens,
      addU64(BASE_SEED, EXTRA_SEED_OFFSET),
      OPTIONS_LIMIT,
      maxN,
    )
    for (const extraSolution of extras) {
      if (extraSolution.matched > firstBase.matched) {
        out.push(resolveOption(pool, target, extraSolution, true))
      }
    }
  }

  for (const option of base) {
    out.push(resolveOption(pool, target, option, false))
  }
  return out
}
