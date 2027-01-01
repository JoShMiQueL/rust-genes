import { describe, expect, it } from 'bun:test'
import fixture from './fixtures/solve-js.json'
import { formatGenome, genomeKey, parseGenome } from './genetics'
import {
  BASE_SEED,
  EXTRA_SEED_OFFSET,
  buildOptions,
  parsePool,
  resolveOption,
  type PlanOption,
  type PlanStep,
} from './planner'
import { Rng, addU64 } from './rng'
import {
  BEAM_WIDTH,
  SAMPLES_PER_NODE,
  evalCross,
  fitness,
  greedyCross,
  greedyNeighbours,
  mutateCross,
  nodePoolKey,
  poolFitness,
  randomCross,
  runBeam,
  solve,
  solveOptions,
  type RandomCross,
} from './solver'
import { MAX_NEIGHBOURS, SLOTS, type Genome } from './types'

const g = (value: string): Genome => parseGenome(value)
const s = (genome: Genome): string => formatGenome(genome)

const fixturePool = parsePool('GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY')
const fixtureTarget = g('GGGYYY')

const expectedFixture = fixture
const [firstExpected, secondExpected, thirdExpected] = expectedFixture
if (!firstExpected || !secondExpected || !thirdExpected) {
  throw new Error('solve-js fixture must contain three options')
}

function referenceStep(step: PlanStep) {
  return {
    centre: step.centre,
    centre_is_junk: step.centreIsJunk,
    neighbours: [...step.neighbours],
    result: step.result,
    matched: step.matched,
  }
}

function fixtureOption(option: PlanOption) {
  return {
    best: option.best,
    matched: option.matched,
    generations: option.generations,
    steps: option.steps.map(referenceStep),
    extra: option.extra,
  }
}

const builtOptions = buildOptions(fixturePool, fixtureTarget, 6, MAX_NEIGHBOURS)

describe('solver basics', () => {
  it('keeps genome keys distinct and deterministic', () => {
    expect(genomeKey(g('GGGYYY'))).not.toBe(genomeKey(g('YYYGGG')))
    expect(genomeKey(g('GGGYYY'))).toBe(genomeKey(g('GGGYYY')))
  })

  it('prefers exact matches in fitness', () => {
    const target = g('GGGYYY')
    expect(fitness(target, target)).toBe(6600)
    expect(fitness(g('GGYYYY'), target)).toBe(5540)
    expect(fitness(g('XXXXXX'), target)).toBe(0)
    expect(fitness(target, target)).toBeGreaterThan(
      fitness(g('GGYYYY'), target),
    )
    expect(fitness(g('GGYYYY'), target)).toBeGreaterThan(
      fitness(g('XXXXXX'), target),
    )
  })

  it('computes pool fitness with the planter capacity', () => {
    expect(poolFitness(fixturePool, fixtureTarget)).toBe(14240)
    expect(poolFitness(fixturePool, fixtureTarget, MAX_NEIGHBOURS)).toBe(14240)
    expect(poolFitness(fixturePool, fixtureTarget, 1)).toBe(12240)
  })

  it('builds greedy neighbours and greedy cross as expected', () => {
    const junkNeighbours = greedyNeighbours(
      fixturePool,
      g('XXXXXX'),
      fixtureTarget,
      MAX_NEIGHBOURS,
    )
    expect(junkNeighbours).toEqual([5, 5, 1, 1, 5, 5, 5, 5])
    const firstCentre = fixturePool[0]
    if (!firstCentre) throw new Error('fixture pool is empty')
    expect(
      greedyNeighbours(fixturePool, firstCentre, fixtureTarget, MAX_NEIGHBOURS),
    ).toEqual([4, 4, 1, 1, 5, 5, 5, 5])
    expect(greedyCross(fixturePool, fixtureTarget, MAX_NEIGHBOURS)).toEqual({
      centre: 0,
      centreIsJunk: true,
      neighbours: [5, 5, 1, 1, 5, 5, 5, 5],
    })
  })

  it('draws randomCross and mutateCross in the expected RNG order', () => {
    const rng = new Rng(42n)
    const random = randomCross(rng, 6, 8)
    expect(random).toEqual({
      centre: 5,
      centreIsJunk: true,
      neighbours: [1, 0, 0, 1, 0],
    })

    const greedy = greedyCross(fixturePool, fixtureTarget, MAX_NEIGHBOURS)
    const mutateRng = new Rng(42n)
    const mutated = mutateCross(mutateRng, greedy, 6, 8)
    expect(mutated).toEqual({
      centre: 0,
      centreIsJunk: true,
      neighbours: [5, 5, 0, 1, 1, 5, 5, 5],
    })
    expect(greedy).toEqual({
      centre: 0,
      centreIsJunk: true,
      neighbours: [5, 5, 1, 1, 5, 5, 5, 5],
    })
  })

  it('evaluates crosses without mutating the input pool', () => {
    const before = fixturePool.map(s)
    const cross: RandomCross = {
      centre: 5,
      centreIsJunk: false,
      neighbours: [1, 2, 1, 2],
    }
    const result = evalCross(cross, fixturePool)
    expect(s(result)).toBe('XGGWXH')
    expect(fixturePool.map(s)).toEqual(before)
    expect(cross.neighbours).toEqual([1, 2, 1, 2])
  })

  it('hashes the fixture pool with the u64 node key', () => {
    expect(nodePoolKey(fixturePool)).toBe(9817656840484497545n)
    expect(nodePoolKey([...fixturePool].reverse())).toBe(9817656840484497545n)
  })

  it('uses beam constants 12 and 24', () => {
    expect(BEAM_WIDTH).toBe(12)
    expect(SAMPLES_PER_NODE).toBe(24)
    const beam = runBeam(fixturePool, fixtureTarget, 1, 42n, MAX_NEIGHBOURS)
    expect(beam.length).toBeGreaterThan(0)
    expect(beam.length).toBeLessThanOrEqual(BEAM_WIDTH)
  })
})

describe('solver core cases', () => {
  it('solves an already solved target with zero steps', () => {
    const target = g('GGGYYY')
    const solution = solve([target], target, 4, 42n, MAX_NEIGHBOURS)
    expect(solution.matched).toBe(SLOTS)
    expect(solution.generations).toBe(0)
    expect(solution.steps).toHaveLength(0)
  })

  it('finds a simple combination with at least 3 matches', () => {
    const target = g('GGGYYY')
    const solution = solve(
      [g('GGGXXX'), g('XXXYYY')],
      target,
      6,
      7n,
      MAX_NEIGHBOURS,
    )
    expect(solution.matched).toBeGreaterThanOrEqual(3)
    expect(s(solution.best)).toBe('GGGXXX')
    expect(solution.generations).toBe(0)
    expect(solution.steps).toHaveLength(0)
  })

  it('finds a strong result when one cross is close', () => {
    const target = g('GGGYYY')
    const solution = solve(
      [g('GGGGYY'), g('YYGYYY')],
      target,
      4,
      3n,
      MAX_NEIGHBOURS,
    )
    expect(solution.matched).toBeGreaterThanOrEqual(5)
    expect(s(solution.best)).toBe('GGGGYY')
    expect(solution.generations).toBe(0)
  })

  it('reaches good fitness from junk-like donors', () => {
    const target = g('GGGYYY')
    const solution = solve(
      [g('GGXXXX'), g('XXYYXX'), g('GXXXYY'), g('XXGXXX')],
      target,
      8,
      99n,
      MAX_NEIGHBOURS,
    )
    expect(solution.matched).toBeGreaterThanOrEqual(3)
    expect(s(solution.best)).toBe('GXXXYY')
    expect(solution.generations).toBe(0)
  })

  it('respects the generation budget', () => {
    const target = g('GGGYYY')
    const solution = solve([g('GXXXXX')], target, 2, 5n, MAX_NEIGHBOURS)
    expect(solution.steps.length).toBeLessThanOrEqual(2)
    expect(solution.generations).toBeLessThanOrEqual(2)
    expect(s(solution.best)).toBe('GXXXXX')
    expect(solution.matched).toBe(1)
  })
})

describe('solveOptions and buildOptions fixture', () => {
  it('returns the deduped base options for gens=6', () => {
    const base = solveOptions(
      fixturePool,
      fixtureTarget,
      6,
      BASE_SEED,
      3,
      MAX_NEIGHBOURS,
    )
    expect(base).toHaveLength(1)
    const [option] = base
    if (!option) throw new Error('expected a base option')
    const resolved = resolveOption(fixturePool, fixtureTarget, option, false)
    expect(resolved.best).toBe('GYHYYY')
    expect(resolved.matched).toBe(4)
    expect(resolved.generations).toBe(0)
    expect(resolved.steps).toEqual([])
  })

  it('returns the three fixture solutions for the extended seed and budget', () => {
    const extra = solveOptions(
      fixturePool,
      fixtureTarget,
      10,
      addU64(BASE_SEED, EXTRA_SEED_OFFSET),
      3,
      MAX_NEIGHBOURS,
    )
    expect(
      extra.map((option) => ({
        best: s(option.best),
        matched: option.matched,
        generations: option.generations,
      })),
    ).toEqual([
      { best: 'GGHYYY', matched: 5, generations: 9 },
      { best: 'GGHYYY', matched: 5, generations: 10 },
      { best: 'GYHYYY', matched: 4, generations: 0 },
    ])
    expect(
      extra.map((option) =>
        resolveOption(fixturePool, fixtureTarget, option, true).steps.map(
          referenceStep,
        ),
      ),
    ).toEqual([firstExpected.steps, secondExpected.steps, thirdExpected.steps])
  })

  it('buildOptions returns the exact fixture options', () => {
    expect(builtOptions).toHaveLength(3)
    expect(
      builtOptions.map((option) => ({
        best: option.best,
        matched: option.matched,
        generations: option.generations,
        extra: option.extra,
      })),
    ).toEqual([
      { best: 'GGHYYY', matched: 5, generations: 9, extra: true },
      { best: 'GGHYYY', matched: 5, generations: 10, extra: true },
      { best: 'GYHYYY', matched: 4, generations: 0, extra: false },
    ])
    const fixtureOptions = builtOptions.map(fixtureOption)
    expect(fixtureOptions).toEqual(expectedFixture)
    expect(JSON.stringify(fixtureOptions)).toBe(JSON.stringify(expectedFixture))
  })

  it('does not mutate the pool or target', () => {
    expect(fixturePool.map(s)).toEqual([
      'GWXWHH',
      'XGGHHH',
      'WHYWXH',
      'GYXWHX',
      'WHHYYY',
      'GYHYYY',
    ])
    expect(s(fixtureTarget)).toBe('GGGYYY')
  })
})
