import {
  JUNK_GENOME,
  countLetter,
  crossbreed,
  genomeKey,
  genomesEqual,
  isGreen,
  matches,
} from './genetics'
import { Rng, addU64, wrapU64 } from './rng'
import {
  MAX_NEIGHBOURS,
  SLOTS,
  SLOT_INDICES,
  type Genome,
  type SlotIndex,
} from './types'

export const BEAM_WIDTH = 12
export const SAMPLES_PER_NODE = 24

export interface RandomCross {
  readonly centre: number
  readonly centreIsJunk: boolean
  readonly neighbours: readonly number[]
}

export interface CrossStep {
  readonly centre: number
  readonly centreIsJunk: boolean
  readonly neighbours: readonly number[]
  readonly result: Genome
}

export interface Solution {
  readonly steps: readonly CrossStep[]
  readonly best: Genome
  readonly matched: number
  readonly generations: number
}

export interface BeamNode {
  readonly pool: readonly Genome[]
  readonly steps: readonly CrossStep[]
  readonly poolFit: number
  readonly best: Genome
  readonly bestFit: number
}

export function fitness(genome: Genome, target: Genome): number {
  let score = matches(genome, target) * 1000
  for (const slot of SLOT_INDICES) {
    if (countLetter(target, genome[slot]) > 0) score += 40
  }
  for (const slot of SLOT_INDICES) {
    if (genome[slot] === target[slot]) score += 60
  }
  return score
}

function slotCovered(
  pool: readonly Genome[],
  target: Genome,
  slot: SlotIndex,
): boolean {
  return pool.some((genome) => genome[slot] === target[slot])
}

export function bestInPool(pool: readonly Genome[], target: Genome): number {
  let best = 0
  for (const genome of pool) {
    const score = fitness(genome, target)
    if (score > best) best = score
  }
  return best
}

export function bestGenomeInPool(
  pool: readonly Genome[],
  target: Genome,
): Genome {
  let best = pool[0] ?? JUNK_GENOME
  let bestFit = fitness(best, target)
  for (const genome of pool) {
    const score = fitness(genome, target)
    if (score > bestFit) {
      best = genome
      bestFit = score
    }
  }
  return best
}

export function containsGenome(
  pool: readonly Genome[],
  genome: Genome,
): boolean {
  return pool.some((candidate) => genomesEqual(candidate, genome))
}

export function greedyNeighbours(
  pool: readonly Genome[],
  centre: Genome,
  target: Genome,
  maxN: number,
): number[] {
  const picked: number[] = []
  const tally: [number, number, number, number, number, number] = [
    0, 0, 0, 0, 0, 0,
  ]
  let count = 0

  while (count < maxN) {
    let bestPi = 0
    let bestScore = 0
    let found = false

    for (let pi = 0; pi < pool.length; pi++) {
      const genome = pool[pi]
      if (!genome) continue
      let score = 0
      for (const slot of SLOT_INDICES) {
        if (
          centre[slot] !== target[slot] &&
          genome[slot] === target[slot] &&
          tally[slot] < 2
        ) {
          score += tally[slot] === 1 ? 20 : 10
        }
      }
      if (score > 0) {
        for (const slot of SLOT_INDICES) {
          if (genome[slot] !== target[slot] && isGreen(genome[slot])) {
            score += 1
          }
        }
      }
      if (score > bestScore) {
        bestScore = score
        bestPi = pi
        found = true
      }
    }

    if (!found) {
      let bestFill = 0
      let bestFillScore = 0
      for (let pi = 0; pi < pool.length; pi++) {
        const genome = pool[pi]
        if (!genome) continue
        let score = 0
        for (const slot of SLOT_INDICES) {
          if (genome[slot] === target[slot]) score += 2
          else if (isGreen(genome[slot])) score += 1
        }
        if (score > bestFillScore) {
          bestFillScore = score
          bestFill = pi
        }
      }
      if (bestFillScore === 0) break
      picked.push(bestFill)
      count += 1
      continue
    }

    picked.push(bestPi)
    const genome = pool[bestPi]
    if (genome) {
      for (const slot of SLOT_INDICES) {
        if (genome[slot] === target[slot]) {
          tally[slot] += 1
        }
      }
    }
    count += 1
  }

  return picked
}

function genomesAt(
  pool: readonly Genome[],
  indices: readonly number[],
): Genome[] {
  const genomes: Genome[] = []
  for (const index of indices) {
    const genome = pool[index]
    if (genome) genomes.push(genome)
  }
  return genomes
}

export function greedyCross(
  pool: readonly Genome[],
  target: Genome,
  maxN: number,
): RandomCross {
  let best: RandomCross = { centre: 0, centreIsJunk: true, neighbours: [] }
  let bestMatches = 0
  const minNeighbours = maxN < 2 ? 1 : 2

  const junkNeighbours = greedyNeighbours(pool, JUNK_GENOME, target, maxN)
  if (junkNeighbours.length >= minNeighbours) {
    const result = crossbreed(JUNK_GENOME, genomesAt(pool, junkNeighbours))
    const matched = matches(result, target)
    if (matched > bestMatches) {
      bestMatches = matched
      best = {
        centre: 0,
        centreIsJunk: true,
        neighbours: junkNeighbours,
      }
    }
  }

  for (let ci = 0; ci < pool.length; ci++) {
    const centre = pool[ci]
    if (!centre) continue
    const neighbours = greedyNeighbours(pool, centre, target, maxN)
    if (neighbours.length < minNeighbours) continue
    const result = crossbreed(centre, genomesAt(pool, neighbours))
    const matched = matches(result, target)
    if (matched > bestMatches) {
      bestMatches = matched
      best = { centre: ci, centreIsJunk: false, neighbours }
    }
  }

  return best
}

export function randomCross(
  rng: Rng,
  poolLen: number,
  maxN: number,
): RandomCross {
  const donorCount = 1 + rng.below(3)
  const neighbours: number[] = []
  for (let d = 0; d < donorCount; d++) {
    const donor = rng.below(poolLen)
    const copies = 2 + rng.below(3)
    for (let c = 0; c < copies; c++) {
      if (neighbours.length < maxN) neighbours.push(donor)
    }
  }
  const shuffled = rng.shuffle(neighbours)
  const junk = rng.below(2) === 0
  const centre = rng.below(poolLen)
  return { centre, centreIsJunk: junk, neighbours: shuffled }
}

export function mutateCross(
  rng: Rng,
  cross: RandomCross,
  poolLen: number,
  maxN: number,
): RandomCross {
  const neighbours: number[] = []
  for (const index of cross.neighbours) {
    if (rng.below(3) === 0) neighbours.push(rng.below(poolLen))
    else neighbours.push(index)
  }
  const roll = rng.below(4)
  if (roll === 0 && neighbours.length < maxN) {
    neighbours.push(rng.below(poolLen))
  } else if (roll === 1 && neighbours.length > 1) {
    neighbours.pop()
  }
  const junk = rng.below(4) === 0 ? !cross.centreIsJunk : cross.centreIsJunk
  const centre = rng.below(3) === 0 ? rng.below(poolLen) : cross.centre
  return { centre, centreIsJunk: junk, neighbours }
}

export function evalCross(
  cross: RandomCross,
  pool: readonly Genome[],
  _target?: Genome,
): Genome {
  const centre = cross.centreIsJunk
    ? JUNK_GENOME
    : (pool[cross.centre] ?? JUNK_GENOME)
  return crossbreed(centre, genomesAt(pool, cross.neighbours))
}

export function poolFitness(
  pool: readonly Genome[],
  target: Genome,
  maxN: number = MAX_NEIGHBOURS,
): number {
  let score = bestInPool(pool, target)
  const greedy = greedyCross(pool, target, maxN)
  const result = evalCross(greedy, pool)
  score += matches(result, target) * 2000
  for (const slot of SLOT_INDICES) {
    if (slotCovered(pool, target, slot)) score += 300
  }
  return score
}

export function nodePoolKey(pool: readonly Genome[]): bigint {
  const keys = pool.map(genomeKey).sort((a, b) => a - b)
  let hash = 1469598103934665603n
  for (const key of keys) {
    hash = wrapU64((hash ^ BigInt(key)) * 1099511628211n)
  }
  return hash
}

function stableSort<T>(
  items: readonly T[],
  compare: (a: T, b: T) => number,
): T[] {
  return items
    .map((value, index) => ({ value, index }))
    .sort((a, b) => compare(a.value, b.value) || a.index - b.index)
    .map((entry) => entry.value)
}

function makeNode(
  pool: readonly Genome[],
  steps: readonly CrossStep[],
  target: Genome,
  maxN: number,
): BeamNode {
  const best = bestGenomeInPool(pool, target)
  return {
    pool,
    steps,
    poolFit: poolFitness(pool, target, maxN),
    best,
    bestFit: fitness(best, target),
  }
}

export function runBeam(
  initial: readonly Genome[],
  target: Genome,
  maxGenerations: number,
  seed: bigint,
  maxN: number,
): BeamNode[] {
  const rng = new Rng(seed)
  const initialPool: Genome[] = []
  for (const genome of initial) {
    if (!containsGenome(initialPool, genome)) initialPool.push(genome)
  }

  const start = makeNode(initialPool, [], target, maxN)
  let beam: BeamNode[] = [start]

  for (let generation = 0; generation < maxGenerations; generation++) {
    const candidates: BeamNode[] = []
    for (const node of beam) {
      if (matches(node.best, target) === SLOTS) {
        candidates.push(node)
        continue
      }
      for (let sample = 0; sample < SAMPLES_PER_NODE; sample++) {
        let cross: RandomCross
        if (sample === 0) {
          cross = greedyCross(node.pool, target, maxN)
        } else if (sample < SAMPLES_PER_NODE / 2) {
          const greedy = greedyCross(node.pool, target, maxN)
          cross = mutateCross(rng, greedy, node.pool.length, maxN)
        } else {
          cross = randomCross(rng, node.pool.length, maxN)
        }
        const result = evalCross(cross, node.pool)
        if (containsGenome(node.pool, result)) continue
        const newPool = [...node.pool, result]
        const newSteps: CrossStep[] = [
          ...node.steps,
          {
            centre: cross.centre,
            centreIsJunk: cross.centreIsJunk,
            neighbours: [...cross.neighbours],
            result,
          },
        ]
        candidates.push(makeNode(newPool, newSteps, target, maxN))
      }
    }

    const sorted = stableSort(candidates, (a, b) => b.poolFit - a.poolFit)
    const nextBeam: BeamNode[] = []
    const seen = new Set<bigint>()
    for (const candidate of sorted) {
      const key = nodePoolKey(candidate.pool)
      if (seen.has(key)) continue
      seen.add(key)
      nextBeam.push(candidate)
      if (nextBeam.length >= BEAM_WIDTH) break
    }
    if (nextBeam.length === 0) break
    beam = nextBeam
    const first = beam[0]
    if (first && matches(first.best, target) === SLOTS) break
  }

  return beam
}

export function trimSolution(
  initial: readonly Genome[],
  target: Genome,
  solution: Solution,
): Solution {
  if (containsGenome(initial, solution.best)) {
    return {
      steps: [],
      best: solution.best,
      matched: matches(solution.best, target),
      generations: 0,
    }
  }
  let keep = solution.steps.length
  for (let i = 0; i < solution.steps.length; i++) {
    const step = solution.steps[i]
    if (step && genomesEqual(step.result, solution.best)) {
      keep = i + 1
      break
    }
  }
  return {
    steps: solution.steps.slice(0, keep),
    best: solution.best,
    matched: matches(solution.best, target),
    generations: keep,
  }
}

function solveTrimmed(
  initial: readonly Genome[],
  target: Genome,
  maxGenerations: number,
  seed: bigint,
  maxN: number,
): Solution {
  if (initial.length === 0) {
    return {
      steps: [],
      best: JUNK_GENOME,
      matched: matches(JUNK_GENOME, target),
      generations: 0,
    }
  }
  const beam = runBeam(initial, target, maxGenerations, seed, maxN)
  const sorted = stableSort(beam, (a, b) => {
    const scoreA = matches(a.best, target) * 100000 + a.poolFit
    const scoreB = matches(b.best, target) * 100000 + b.poolFit
    return scoreB - scoreA
  })
  const winner = sorted[0] ?? beam[0]
  if (!winner) {
    throw new Error('runBeam returned no nodes')
  }
  return trimSolution(initial, target, {
    steps: winner.steps,
    best: winner.best,
    matched: matches(winner.best, target),
    generations: winner.steps.length,
  })
}

export function solve(
  initial: readonly Genome[],
  target: Genome,
  maxGenerations: number,
  seed: bigint,
  maxN: number,
): Solution {
  return solveTrimmed(initial, target, maxGenerations, seed, maxN)
}

export function solveOptions(
  initial: readonly Genome[],
  target: Genome,
  maxGenerations: number,
  seed: bigint,
  limit: number,
  maxN: number,
): Solution[] {
  const half = maxGenerations > 1 ? Math.floor(maxGenerations / 2) : 1
  const quarter = maxGenerations > 2 ? Math.floor(maxGenerations / 4) : 1
  const candidates: Solution[] = [
    solveTrimmed(initial, target, maxGenerations, seed, maxN),
    solveTrimmed(initial, target, maxGenerations, addU64(seed, 7919n), maxN),
    solveTrimmed(initial, target, maxGenerations, addU64(seed, 15838n), maxN),
    solveTrimmed(initial, target, half, seed, maxN),
    solveTrimmed(initial, target, quarter, addU64(seed, 7919n), maxN),
  ]

  const sorted = stableSort(candidates, (a, b) => {
    if (a.matched !== b.matched) return b.matched - a.matched
    if (a.generations !== b.generations) return a.generations - b.generations
    return 0
  })

  const out: Solution[] = []
  for (const candidate of sorted) {
    if (out.length >= limit) break
    const duplicate = out.some(
      (previous) =>
        genomesEqual(previous.best, candidate.best) &&
        previous.generations === candidate.generations,
    )
    if (duplicate) continue
    out.push(candidate)
  }
  return out
}
