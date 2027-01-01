import {
  JUNK_GENOME,
  countLetter,
  crossbreed,
  genomeKey,
  genomesEqual,
  isGreen,
  matchScore,
} from './genetics'
import { Rng, addU64, wrapU64 } from './rng'
import {
  DEFAULT_MATCH_MODE,
  GENE_INDICES,
  MAX_NEIGHBOURS,
  SLOTS,
  SLOT_INDICES,
  type GeneIndex,
  type Genome,
  type MatchMode,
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
  readonly mode: MatchMode
}

export interface BeamNode {
  readonly pool: readonly Genome[]
  readonly steps: readonly CrossStep[]
  readonly poolFit: number
  readonly best: Genome
  readonly bestFit: number
}

export function canonicalizePool(pool: readonly Genome[]): Genome[] {
  const byKey = new Map<number, Genome>()
  for (const genome of pool) {
    const key = genomeKey(genome)
    if (!byKey.has(key)) byKey.set(key, genome)
  }
  return [...byKey.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, genome]) => genome)
}

export function fitness(
  genome: Genome,
  target: Genome,
  mode: MatchMode = DEFAULT_MATCH_MODE,
): number {
  let score = matchScore(genome, target, mode) * 1000
  for (const slot of SLOT_INDICES) {
    if (countLetter(target, genome[slot]) > 0) score += 40
  }
  if (mode === 'exact') {
    for (const slot of SLOT_INDICES) {
      if (genome[slot] === target[slot]) score += 60
    }
  }
  return score
}

export function unorderedCoverage(
  pool: readonly Genome[],
  target: Genome,
): number {
  let masks: boolean[] = new Array<boolean>(64).fill(false)
  masks[0] = true
  for (const targetSlot of SLOT_INDICES) {
    const letter = target[targetSlot]
    const next = [...masks]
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
  let best = 0
  for (let mask = 0; mask < 64; mask++) {
    if (!masks[mask]) continue
    let count = 0
    for (const slot of SLOT_INDICES) {
      if ((mask & (1 << slot)) !== 0) count += 1
    }
    if (count > best) best = count
  }
  return best
}

function slotCovered(
  pool: readonly Genome[],
  target: Genome,
  slot: SlotIndex,
): boolean {
  return pool.some((genome) => genome[slot] === target[slot])
}

function coverageScore(
  pool: readonly Genome[],
  target: Genome,
  mode: MatchMode,
): number {
  if (mode === 'any-order') return unorderedCoverage(pool, target)
  let covered = 0
  for (const slot of SLOT_INDICES) {
    if (slotCovered(pool, target, slot)) covered += 1
  }
  return covered
}

export function bestInPool(
  pool: readonly Genome[],
  target: Genome,
  mode: MatchMode = DEFAULT_MATCH_MODE,
): number {
  let best = 0
  for (const genome of pool) {
    const score = fitness(genome, target, mode)
    if (score > best) best = score
  }
  return best
}

export function bestGenomeInPool(
  pool: readonly Genome[],
  target: Genome,
  mode: MatchMode = DEFAULT_MATCH_MODE,
): Genome {
  let best = pool[0] ?? JUNK_GENOME
  let bestFit = fitness(best, target, mode)
  let bestKey = genomeKey(best)
  for (const genome of pool) {
    const score = fitness(genome, target, mode)
    const key = genomeKey(genome)
    if (score > bestFit || (score === bestFit && key < bestKey)) {
      best = genome
      bestFit = score
      bestKey = key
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

function arrangeTargetForCentre(
  pool: readonly Genome[],
  centre: Genome,
  target: Genome,
): Genome {
  const remaining: [number, number, number, number, number] = [0, 0, 0, 0, 0]
  for (const letter of GENE_INDICES) {
    remaining[letter] = countLetter(target, letter)
  }
  const desired: GeneIndex[] = new Array<GeneIndex>(SLOTS).fill(0)
  const assigned: boolean[] = new Array<boolean>(SLOTS).fill(false)

  for (const slot of SLOT_INDICES) {
    const letter = centre[slot]
    if (remaining[letter] > 0) {
      desired[slot] = letter
      remaining[letter] -= 1
      assigned[slot] = true
    }
  }

  for (const slot of SLOT_INDICES) {
    if (assigned[slot]) continue
    let bestLetter: GeneIndex | null = null
    let bestSupport = -1
    for (const letter of GENE_INDICES) {
      if (remaining[letter] <= 0) continue
      let support = 0
      for (const genome of pool) {
        if (genome[slot] === letter) support += 1
      }
      if (support > bestSupport) {
        bestSupport = support
        bestLetter = letter
      }
    }
    const letter = bestLetter ?? 0
    desired[slot] = letter
    remaining[letter] -= 1
    assigned[slot] = true
  }

  return [
    desired[0] ?? 0,
    desired[1] ?? 0,
    desired[2] ?? 0,
    desired[3] ?? 0,
    desired[4] ?? 0,
    desired[5] ?? 0,
  ]
}

export function greedyNeighbours(
  pool: readonly Genome[],
  centre: Genome,
  target: Genome,
  maxN: number,
  mode: MatchMode = DEFAULT_MATCH_MODE,
): number[] {
  const goal =
    mode === 'any-order' ? arrangeTargetForCentre(pool, centre, target) : target
  const picked: number[] = []
  const tally: [number, number, number, number, number, number] = [
    0, 0, 0, 0, 0, 0,
  ]
  let count = 0

  while (count < maxN) {
    let bestPi = 0
    let bestScore = 0
    let bestKey = Number.POSITIVE_INFINITY
    let found = false

    for (let pi = 0; pi < pool.length; pi++) {
      const genome = pool[pi]
      if (!genome) continue
      let score = 0
      for (const slot of SLOT_INDICES) {
        if (
          centre[slot] !== goal[slot] &&
          genome[slot] === goal[slot] &&
          tally[slot] < 2
        ) {
          score += tally[slot] === 1 ? 20 : 10
        }
      }
      if (score > 0) {
        for (const slot of SLOT_INDICES) {
          if (genome[slot] !== goal[slot] && isGreen(genome[slot])) {
            score += 1
          }
        }
      }
      const key = genomeKey(genome)
      if (
        score > bestScore ||
        (score === bestScore && score > 0 && key < bestKey)
      ) {
        bestScore = score
        bestPi = pi
        bestKey = key
        found = true
      }
    }

    if (!found) {
      let bestFill = 0
      let bestFillScore = 0
      let bestFillKey = Number.POSITIVE_INFINITY
      for (let pi = 0; pi < pool.length; pi++) {
        const genome = pool[pi]
        if (!genome) continue
        let score = 0
        for (const slot of SLOT_INDICES) {
          if (genome[slot] === goal[slot]) score += 2
          else if (isGreen(genome[slot])) score += 1
        }
        const key = genomeKey(genome)
        if (
          score > bestFillScore ||
          (score === bestFillScore && score > 0 && key < bestFillKey)
        ) {
          bestFillScore = score
          bestFill = pi
          bestFillKey = key
        }
      }
      if (bestFillScore === 0) break
      const currentScore = matchScore(
        crossbreed(centre, genomesAt(pool, picked)),
        target,
        mode,
      )
      const nextScore = matchScore(
        crossbreed(centre, genomesAt(pool, [...picked, bestFill])),
        target,
        mode,
      )
      if (nextScore <= currentScore) break
      picked.push(bestFill)
      count += 1
      continue
    }

    picked.push(bestPi)
    const genome = pool[bestPi]
    if (genome) {
      for (const slot of SLOT_INDICES) {
        if (genome[slot] === goal[slot]) {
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
  mode: MatchMode = DEFAULT_MATCH_MODE,
): RandomCross {
  let best: RandomCross = { centre: 0, centreIsJunk: true, neighbours: [] }
  let bestMatches = 0
  let bestCentreKey = Number.POSITIVE_INFINITY
  const minNeighbours = maxN < 2 ? 1 : 2

  const junkNeighbours = greedyNeighbours(pool, JUNK_GENOME, target, maxN, mode)
  if (junkNeighbours.length >= minNeighbours) {
    const result = crossbreed(JUNK_GENOME, genomesAt(pool, junkNeighbours))
    const matched = matchScore(result, target, mode)
    if (matched > bestMatches) {
      bestMatches = matched
      best = {
        centre: 0,
        centreIsJunk: true,
        neighbours: junkNeighbours,
      }
      bestCentreKey = Number.POSITIVE_INFINITY
    }
  }

  for (let ci = 0; ci < pool.length; ci++) {
    const centre = pool[ci]
    if (!centre) continue
    const neighbours = greedyNeighbours(pool, centre, target, maxN, mode)
    if (neighbours.length < minNeighbours) continue
    const result = crossbreed(centre, genomesAt(pool, neighbours))
    const matched = matchScore(result, target, mode)
    const centreKey = genomeKey(centre)
    if (
      matched > bestMatches ||
      (matched === bestMatches &&
        !best.centreIsJunk &&
        centreKey < bestCentreKey)
    ) {
      bestMatches = matched
      best = { centre: ci, centreIsJunk: false, neighbours }
      bestCentreKey = centreKey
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
  mode: MatchMode = DEFAULT_MATCH_MODE,
): number {
  let score = bestInPool(pool, target, mode)
  const greedy = greedyCross(pool, target, maxN, mode)
  const result = evalCross(greedy, pool)
  score += matchScore(result, target, mode) * 2000
  score += coverageScore(pool, target, mode) * 300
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
  mode: MatchMode,
): BeamNode {
  const best = bestGenomeInPool(pool, target, mode)
  return {
    pool,
    steps,
    poolFit: poolFitness(pool, target, maxN, mode),
    best,
    bestFit: fitness(best, target, mode),
  }
}

export function runBeam(
  initial: readonly Genome[],
  target: Genome,
  maxGenerations: number,
  seed: bigint,
  maxN: number,
  mode: MatchMode = DEFAULT_MATCH_MODE,
): BeamNode[] {
  const rng = new Rng(seed)
  const initialPool = canonicalizePool(initial)

  const start = makeNode(initialPool, [], target, maxN, mode)
  let beam: BeamNode[] = [start]

  for (let generation = 0; generation < maxGenerations; generation++) {
    const candidates: BeamNode[] = []
    for (const node of beam) {
      if (matchScore(node.best, target, mode) === SLOTS) {
        candidates.push(node)
        continue
      }
      for (let sample = 0; sample < SAMPLES_PER_NODE; sample++) {
        let cross: RandomCross
        if (sample === 0) {
          cross = greedyCross(node.pool, target, maxN, mode)
        } else if (sample < SAMPLES_PER_NODE / 2) {
          const greedy = greedyCross(node.pool, target, maxN, mode)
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
        candidates.push(makeNode(newPool, newSteps, target, maxN, mode))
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
    if (first && matchScore(first.best, target, mode) === SLOTS) break
  }

  return beam
}

export function trimSolution(
  initial: readonly Genome[],
  target: Genome,
  solution: Solution,
): Solution {
  const { mode } = solution
  if (containsGenome(initial, solution.best)) {
    return {
      steps: [],
      best: solution.best,
      matched: matchScore(solution.best, target, mode),
      generations: 0,
      mode,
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
    matched: matchScore(solution.best, target, mode),
    generations: keep,
    mode,
  }
}

function solveTrimmed(
  initial: readonly Genome[],
  target: Genome,
  maxGenerations: number,
  seed: bigint,
  maxN: number,
  mode: MatchMode,
): Solution {
  if (initial.length === 0) {
    return {
      steps: [],
      best: JUNK_GENOME,
      matched: matchScore(JUNK_GENOME, target, mode),
      generations: 0,
      mode,
    }
  }
  const beam = runBeam(initial, target, maxGenerations, seed, maxN, mode)
  const sorted = stableSort(beam, (a, b) => {
    const scoreA = matchScore(a.best, target, mode) * 100000 + a.poolFit
    const scoreB = matchScore(b.best, target, mode) * 100000 + b.poolFit
    return scoreB - scoreA
  })
  const winner = sorted[0] ?? beam[0]
  if (!winner) {
    throw new Error('runBeam returned no nodes')
  }
  return trimSolution(initial, target, {
    steps: winner.steps,
    best: winner.best,
    matched: matchScore(winner.best, target, mode),
    generations: winner.steps.length,
    mode,
  })
}

export function solve(
  initial: readonly Genome[],
  target: Genome,
  maxGenerations: number,
  seed: bigint,
  maxN: number,
  mode: MatchMode = DEFAULT_MATCH_MODE,
): Solution {
  return solveTrimmed(initial, target, maxGenerations, seed, maxN, mode)
}

export function solveOptions(
  initial: readonly Genome[],
  target: Genome,
  maxGenerations: number,
  seed: bigint,
  limit: number,
  maxN: number,
  mode: MatchMode = DEFAULT_MATCH_MODE,
): Solution[] {
  const half = maxGenerations > 1 ? Math.floor(maxGenerations / 2) : 1
  const quarter = maxGenerations > 2 ? Math.floor(maxGenerations / 4) : 1
  const candidates: Solution[] = [
    solveTrimmed(initial, target, maxGenerations, seed, maxN, mode),
    solveTrimmed(
      initial,
      target,
      maxGenerations,
      addU64(seed, 7919n),
      maxN,
      mode,
    ),
    solveTrimmed(
      initial,
      target,
      maxGenerations,
      addU64(seed, 15838n),
      maxN,
      mode,
    ),
    solveTrimmed(initial, target, half, seed, maxN, mode),
    solveTrimmed(initial, target, quarter, addU64(seed, 7919n), maxN, mode),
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
