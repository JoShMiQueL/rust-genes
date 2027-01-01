import {
  JUNK_GENOME,
  formatGenome,
  genomesEqual,
  matchScore,
  tryParseGenome,
} from './genetics'
import { addU64 } from './rng'
import {
  canonicalizePool,
  solveOptions,
  unorderedCoverage,
  type Solution,
} from './solver'
import {
  DEFAULT_MATCH_MODE,
  SLOTS,
  SLOT_INDICES,
  type Genome,
  type MatchMode,
} from './types'

export const PLANNER_SOLVER_VERSION = 1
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
  readonly mode: MatchMode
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
  return unorderedCoverage(pool, target) === SLOTS
}

export function targetReachable(
  pool: readonly Genome[],
  target: Genome,
  mode: MatchMode = DEFAULT_MATCH_MODE,
): boolean {
  return mode === 'any-order'
    ? targetReachableUnordered(pool, target)
    : targetReachableExact(pool, target)
}

export function resolveOption(
  initial: readonly Genome[],
  target: Genome,
  solution: Solution,
  extra: boolean,
): PlanOption {
  const { mode } = solution
  const evolving: Genome[] = canonicalizePool(initial)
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
      matched: matchScore(step.result, target, mode),
    })
  }

  return {
    best: formatGenome(solution.best),
    matched: solution.matched,
    generations: solution.generations,
    steps,
    extra,
    mode,
  }
}

export function buildOptions(
  pool: readonly Genome[],
  target: Genome,
  gens: number,
  maxN: number,
  mode: MatchMode = DEFAULT_MATCH_MODE,
): PlanOption[] {
  if (pool.length === 0) return []
  const canonicalPool = canonicalizePool(pool)
  const base = solveOptions(
    canonicalPool,
    target,
    gens,
    BASE_SEED,
    OPTIONS_LIMIT,
    maxN,
    mode,
  )
  const out: PlanOption[] = []
  const firstBase = base[0]
  if (!firstBase) return out

  if (
    firstBase.matched < SLOTS &&
    gens < MAX_OPTION_GENERATIONS &&
    targetReachable(canonicalPool, target, mode)
  ) {
    const extraGens =
      gens + EXTRA_GENERATIONS > MAX_OPTION_GENERATIONS
        ? MAX_OPTION_GENERATIONS
        : gens + EXTRA_GENERATIONS
    const extras = solveOptions(
      canonicalPool,
      target,
      extraGens,
      addU64(BASE_SEED, EXTRA_SEED_OFFSET),
      OPTIONS_LIMIT,
      maxN,
      mode,
    )
    for (const extraSolution of extras) {
      if (extraSolution.matched > firstBase.matched) {
        out.push(resolveOption(canonicalPool, target, extraSolution, true))
      }
    }
  }

  for (const option of base) {
    out.push(resolveOption(canonicalPool, target, option, false))
  }
  return out
}
