import { describe, expect, it } from 'bun:test'
import { formatGenome, genomeKey, matchScore, parseGenome } from './genetics'
import { BASE_SEED, buildOptions, parsePool, resolveOption } from './planner'
import { Rng } from './rng'
import {
  BEAM_WIDTH,
  SAMPLES_PER_NODE,
  bestGenomeInPool,
  bestInPool,
  canonicalizePool,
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
  unorderedCoverage,
  type RandomCross,
} from './solver'
import { MAX_NEIGHBOURS, SLOTS, type Genome } from './types'

const g = (value: string): Genome => parseGenome(value)
const s = (genome: Genome): string => formatGenome(genome)

const fixturePool = parsePool('GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY')
const fixtureTarget = g('GGGYYY')

function permute<T>(items: readonly T[], order: readonly number[]): T[] {
  return order.map((index) => {
    const item = items[index]
    if (item === undefined) throw new Error(`missing index ${index}`)
    return item
  })
}

function crossGenomes(cross: RandomCross, pool: readonly Genome[]) {
  return {
    centre: cross.centreIsJunk
      ? null
      : (() => {
          const genome = pool[cross.centre]
          return genome ? s(genome) : null
        })(),
    neighbours: cross.neighbours.map((index) => {
      const genome = pool[index]
      return genome ? s(genome) : ''
    }),
  }
}

describe('solver basics', () => {
  it('keeps genome keys distinct and deterministic', () => {
    expect(genomeKey(g('GGGYYY'))).not.toBe(genomeKey(g('YYYGGG')))
    expect(genomeKey(g('GGGYYY'))).toBe(genomeKey(g('GGGYYY')))
  })

  it('scores exact matches positionally and any-order by multiset overlap', () => {
    const target = g('GGGYYY')
    expect(fitness(target, target, 'exact')).toBe(6600)
    expect(fitness(g('GGYYYY'), target, 'exact')).toBe(5540)
    expect(fitness(g('XXXXXX'), target, 'exact')).toBe(0)
    expect(fitness(g('YYYGGG'), target, 'exact')).toBe(240)
    expect(fitness(g('YYYGGG'), target, 'any-order')).toBe(6240)
    expect(fitness(g('GGGXXX'), target, 'any-order')).toBe(3120)
    expect(fitness(g('YYYGGG'), target, 'any-order')).toBeGreaterThan(
      fitness(g('GGGXXX'), target, 'any-order'),
    )
    expect(fitness(target, target, 'exact')).toBeGreaterThan(
      fitness(g('YYYGGG'), target, 'exact'),
    )
  })

  it('selects the best pool genome according to the match mode', () => {
    const target = g('GGGYYY')
    const pool = [g('GGGXXX'), g('YYYGGG')]
    expect(s(bestGenomeInPool(pool, target, 'exact'))).toBe('GGGXXX')
    expect(s(bestGenomeInPool(pool, target, 'any-order'))).toBe('YYYGGG')
    expect(bestInPool(pool, target, 'any-order')).toBeGreaterThan(
      bestInPool(pool, target, 'exact'),
    )
  })

  it('computes unordered coverage with bipartite matching', () => {
    const target = g('GGGYYY')
    expect(unorderedCoverage([g('YYYXXX'), g('XXXGGG')], target)).toBe(6)
    expect(unorderedCoverage([g('GGGXXX')], target)).toBe(3)
    expect(unorderedCoverage([], target)).toBe(0)
    expect(unorderedCoverage([g('YYYGGG')], target)).toBe(6)
  })

  it('builds greedy neighbours and greedy cross deterministically', () => {
    const junkNeighbours = greedyNeighbours(
      fixturePool,
      g('XXXXXX'),
      fixtureTarget,
      MAX_NEIGHBOURS,
    )
    expect(junkNeighbours.length).toBeGreaterThan(0)
    expect(junkNeighbours.length).toBeLessThanOrEqual(MAX_NEIGHBOURS)
    expect(
      junkNeighbours.every((index) => index >= 0 && index < fixturePool.length),
    ).toBe(true)

    const greedy = greedyCross(fixturePool, fixtureTarget, MAX_NEIGHBOURS)
    expect(greedy.centreIsJunk || greedy.centre < fixturePool.length).toBe(true)
    expect(
      greedy.neighbours.every(
        (index) => index >= 0 && index < fixturePool.length,
      ),
    ).toBe(true)
  })

  it('evaluates cross candidates without mutating the input pool', () => {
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

  it('draws randomCross and mutateCross in the expected RNG order', () => {
    const rng = new Rng(42n)
    const random = randomCross(rng, 6, 8)
    expect(random).toEqual({
      centre: 5,
      centreIsJunk: true,
      neighbours: [1, 0, 0, 1, 0],
    })

    const input: RandomCross = {
      centre: 0,
      centreIsJunk: true,
      neighbours: [5, 5, 1, 1, 5, 5, 5, 5],
    }
    const mutateRng = new Rng(42n)
    const mutated = mutateCross(mutateRng, input, 6, 8)
    expect(mutated).toEqual({
      centre: 0,
      centreIsJunk: true,
      neighbours: [5, 5, 0, 1, 1, 5, 5, 5],
    })
    expect(input.neighbours).toEqual([5, 5, 1, 1, 5, 5, 5, 5])
  })

  it('hashes pools with the u64 node key independently of order', () => {
    expect(nodePoolKey(fixturePool)).toBe(9817656840484497545n)
    expect(nodePoolKey([...fixturePool].reverse())).toBe(
      nodePoolKey(fixturePool),
    )
  })

  it('canonicalizes pools by genomeKey and keeps uniqueness', () => {
    const canonical = canonicalizePool([...fixturePool, ...fixturePool])
    expect(canonical).toHaveLength(fixturePool.length)
    const keys = canonical.map(genomeKey)
    expect(keys).toEqual([...keys].sort((a, b) => a - b))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('uses planter capacity and goal mode in poolFitness', () => {
    expect(poolFitness(fixturePool, fixtureTarget, 8, 'exact')).toBeGreaterThan(
      poolFitness(fixturePool, fixtureTarget, 1, 'exact'),
    )
    const anyOrderPool = [g('YYYXXX'), g('XXXGGG')]
    expect(
      poolFitness(anyOrderPool, fixtureTarget, 8, 'any-order'),
    ).toBeGreaterThan(poolFitness(anyOrderPool, fixtureTarget, 8, 'exact'))
  })

  it('bounds beam width and uses positive sampling constants', () => {
    expect(BEAM_WIDTH).toBeGreaterThan(0)
    expect(SAMPLES_PER_NODE).toBeGreaterThan(0)
    const beam = runBeam(fixturePool, fixtureTarget, 1, 42n, MAX_NEIGHBOURS)
    expect(beam.length).toBeGreaterThan(0)
    expect(beam.length).toBeLessThanOrEqual(BEAM_WIDTH)
  })
})

describe('any-order goal semantics', () => {
  it('treats a permuted target as solved only in any-order mode', () => {
    const pool = [g('YYYGGG')]
    const exact = solve(pool, fixtureTarget, 4, 42n, MAX_NEIGHBOURS, 'exact')
    const anyOrder = solve(
      pool,
      fixtureTarget,
      4,
      42n,
      MAX_NEIGHBOURS,
      'any-order',
    )
    expect(exact.mode).toBe('exact')
    expect(exact.matched).toBe(0)
    expect(s(anyOrder.best)).toBe('YYYGGG')
    expect(anyOrder.matched).toBe(SLOTS)
    expect(anyOrder.generations).toBe(0)
    expect(anyOrder.mode).toBe('any-order')
  })

  it('chooses a different best genome when the goal is multiset-based', () => {
    const pool = [g('GGGXXX'), g('YYYGGG')]
    const exact = solve(pool, fixtureTarget, 4, 42n, MAX_NEIGHBOURS, 'exact')
    const anyOrder = solve(
      pool,
      fixtureTarget,
      4,
      42n,
      MAX_NEIGHBOURS,
      'any-order',
    )
    expect(s(exact.best)).toBe('GGGXXX')
    expect(exact.matched).toBe(3)
    expect(s(anyOrder.best)).toBe('YYYGGG')
    expect(anyOrder.matched).toBe(SLOTS)
  })

  it('builds different greedy crosses for exact and any-order goals', () => {
    const pool = [g('YYYGGG')]
    const exactCross = greedyCross(pool, fixtureTarget, MAX_NEIGHBOURS, 'exact')
    const anyOrderCross = greedyCross(
      pool,
      fixtureTarget,
      MAX_NEIGHBOURS,
      'any-order',
    )
    const exactResult = evalCross(exactCross, pool)
    const anyOrderResult = evalCross(anyOrderCross, pool)
    expect(matchScore(exactResult, fixtureTarget, 'exact')).toBe(0)
    expect(matchScore(anyOrderResult, fixtureTarget, 'any-order')).toBe(SLOTS)
    expect(s(anyOrderResult)).toBe('YYYGGG')
  })
})

describe('pool canonicalization and insertion order', () => {
  it('produces identical solver results and options for every pool permutation', () => {
    const permutations = [
      permute(fixturePool, [5, 4, 3, 2, 1, 0]),
      permute(fixturePool, [1, 2, 3, 4, 5, 0]),
      permute(fixturePool, [3, 0, 5, 2, 4, 1]),
    ]
    const baseSolution = solve(
      fixturePool,
      fixtureTarget,
      6,
      BASE_SEED,
      MAX_NEIGHBOURS,
      'exact',
    )
    const baseOptions = buildOptions(
      fixturePool,
      fixtureTarget,
      6,
      MAX_NEIGHBOURS,
      'exact',
    )
    const baseSolveOptions = solveOptions(
      fixturePool,
      fixtureTarget,
      6,
      BASE_SEED,
      3,
      MAX_NEIGHBOURS,
      'exact',
    )
    const baseResolved = resolveOption(
      fixturePool,
      fixtureTarget,
      baseSolution,
      false,
    )
    const baseFitness = poolFitness(
      fixturePool,
      fixtureTarget,
      MAX_NEIGHBOURS,
      'exact',
    )
    const baseGreedy = crossGenomes(
      greedyCross(fixturePool, fixtureTarget, MAX_NEIGHBOURS, 'exact'),
      fixturePool,
    )

    for (const pool of permutations) {
      expect(
        solve(pool, fixtureTarget, 6, BASE_SEED, MAX_NEIGHBOURS, 'exact'),
      ).toEqual(baseSolution)
      expect(
        solveOptions(
          pool,
          fixtureTarget,
          6,
          BASE_SEED,
          3,
          MAX_NEIGHBOURS,
          'exact',
        ),
      ).toEqual(baseSolveOptions)
      expect(
        buildOptions(pool, fixtureTarget, 6, MAX_NEIGHBOURS, 'exact'),
      ).toEqual(baseOptions)
      expect(resolveOption(pool, fixtureTarget, baseSolution, false)).toEqual(
        baseResolved,
      )
      expect(poolFitness(pool, fixtureTarget, MAX_NEIGHBOURS, 'exact')).toBe(
        baseFitness,
      )
      expect(
        crossGenomes(
          greedyCross(pool, fixtureTarget, MAX_NEIGHBOURS, 'exact'),
          pool,
        ),
      ).toEqual(baseGreedy)
      expect(bestGenomeInPool(pool, fixtureTarget, 'exact')).toEqual(
        bestGenomeInPool(fixturePool, fixtureTarget, 'exact'),
      )
    }
  })

  it('produces identical any-order results for pool permutations and duplicates', () => {
    const pool = [g('YYYXXX'), g('XXXGGG')]
    const reversed = [...pool].reverse()
    const duplicated = [...pool, ...pool]
    const base = solve(pool, fixtureTarget, 2, 42n, MAX_NEIGHBOURS, 'any-order')
    expect(
      solve(reversed, fixtureTarget, 2, 42n, MAX_NEIGHBOURS, 'any-order'),
    ).toEqual(base)
    expect(
      solve(duplicated, fixtureTarget, 2, 42n, MAX_NEIGHBOURS, 'any-order'),
    ).toEqual(base)
    expect(
      buildOptions(pool, fixtureTarget, 2, MAX_NEIGHBOURS, 'any-order'),
    ).toEqual(
      buildOptions(reversed, fixtureTarget, 2, MAX_NEIGHBOURS, 'any-order'),
    )
  })
})

describe('solver core behavior', () => {
  it('solves an already solved target with zero steps', () => {
    const target = g('GGGYYY')
    const solution = solve([target], target, 4, 42n, MAX_NEIGHBOURS)
    expect(solution.matched).toBe(SLOTS)
    expect(solution.generations).toBe(0)
    expect(solution.steps).toHaveLength(0)
    expect(solution.mode).toBe('exact')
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
    expect(solution.generations).toBeLessThanOrEqual(6)
    expect(solution.steps).toHaveLength(solution.generations)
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
    expect(solution.generations).toBeLessThanOrEqual(4)
  })

  it('reaches good fitness from sparse donors', () => {
    const target = g('GGGYYY')
    const solution = solve(
      [g('GGXXXX'), g('XXYYXX'), g('GXXXYY'), g('XXGXXX')],
      target,
      8,
      99n,
      MAX_NEIGHBOURS,
    )
    expect(solution.matched).toBeGreaterThanOrEqual(3)
    expect(solution.generations).toBeLessThanOrEqual(8)
  })

  it('respects the generation budget', () => {
    const target = g('GGGYYY')
    const solution = solve([g('GXXXXX')], target, 2, 5n, MAX_NEIGHBOURS)
    expect(solution.steps.length).toBeLessThanOrEqual(2)
    expect(solution.generations).toBeLessThanOrEqual(2)
    expect(solution.steps).toHaveLength(solution.generations)
  })
})

describe('solveOptions and buildOptions', () => {
  it('returns sorted, unique options in the requested mode', () => {
    for (const mode of ['exact', 'any-order'] as const) {
      const options = solveOptions(
        fixturePool,
        fixtureTarget,
        6,
        BASE_SEED,
        3,
        MAX_NEIGHBOURS,
        mode,
      )
      expect(options.length).toBeGreaterThan(0)
      expect(options.length).toBeLessThanOrEqual(3)
      expect(options.every((option) => option.mode === mode)).toBe(true)
      for (let i = 1; i < options.length; i++) {
        const previous = options[i - 1]
        const current = options[i]
        if (!previous || !current) continue
        expect(
          previous.matched > current.matched ||
            (previous.matched === current.matched &&
              previous.generations <= current.generations),
        ).toBe(true)
      }
      const signatures = options.map(
        (option) => `${s(option.best)}/${option.generations}`,
      )
      expect(new Set(signatures).size).toBe(signatures.length)
    }
  })

  it('returns no options for an empty pool', () => {
    expect(buildOptions([], parseGenome('GGGYYY'), 6, MAX_NEIGHBOURS)).toEqual(
      [],
    )
  })

  it('places improving extra options before base options', () => {
    const options = buildOptions(
      fixturePool,
      fixtureTarget,
      6,
      MAX_NEIGHBOURS,
      'exact',
    )
    expect(options.length).toBeGreaterThan(0)
    expect(options.every((option) => option.mode === 'exact')).toBe(true)
    const firstBaseIndex = options.findIndex((option) => !option.extra)
    expect(firstBaseIndex).toBeGreaterThanOrEqual(0)
    const extras = options.filter((option) => option.extra)
    const base = options.filter((option) => !option.extra)
    if (extras.length > 0) {
      expect(
        options.slice(0, extras.length).every((option) => option.extra),
      ).toBe(true)
      const firstBase = base[0]
      if (!firstBase) throw new Error('expected a base option')
      expect(extras.every((option) => option.matched > firstBase.matched)).toBe(
        true,
      )
    }
  })

  it('resolves any-order options with overlap scores end to end', () => {
    const pool = [g('YYYGGG')]
    const options = buildOptions(
      pool,
      fixtureTarget,
      2,
      MAX_NEIGHBOURS,
      'any-order',
    )
    expect(options.length).toBeGreaterThan(0)
    const first = options[0]
    if (!first) throw new Error('expected an option')
    expect(first.mode).toBe('any-order')
    expect(first.best).toBe('YYYGGG')
    expect(first.matched).toBe(SLOTS)
    expect(first.generations).toBe(0)
    expect(first.steps).toEqual([])

    const exactOptions = buildOptions(
      pool,
      fixtureTarget,
      2,
      MAX_NEIGHBOURS,
      'exact',
    )
    expect(exactOptions.length).toBeGreaterThan(0)
    expect(exactOptions.every((option) => option.mode === 'exact')).toBe(true)
    expect(exactOptions.every((option) => option.matched < SLOTS)).toBe(true)
  })

  it('does not add extra options when the exact target is unreachable', () => {
    const options = buildOptions(
      parsePool('GXXXXX'),
      fixtureTarget,
      2,
      MAX_NEIGHBOURS,
      'exact',
    )
    expect(options.length).toBeGreaterThan(0)
    expect(options.every((option) => !option.extra)).toBe(true)
  })
})
