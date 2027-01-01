import { describe, expect, it } from 'bun:test'
import { formatGenome, parseGenome } from './genetics'
import { BASE_SEED, buildOptions, parsePool } from './planner'
import { solve, type Solution } from './solver'
import { MAX_NEIGHBOURS, SLOTS, type MatchMode } from './types'

interface BenchmarkPool {
  readonly name: string
  readonly pool: string
  readonly target: string
}

const benchmarkPools: readonly BenchmarkPool[] = [
  {
    name: 'mixed-fixture',
    pool: 'GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY',
    target: 'GGGYYY',
  },
  { name: 'complementary', pool: 'GGGXXX XXXYYY', target: 'GGGYYY' },
  { name: 'close', pool: 'GGGGYY YYGYYY', target: 'GGGYYY' },
  {
    name: 'sparse',
    pool: 'GGXXXX XXYYXX GXXXYY XXGXXX',
    target: 'GGGYYY',
  },
  { name: 'permuted-target', pool: 'YYYGGG', target: 'GGGYYY' },
  {
    name: 'berries',
    pool: 'GGHYYY GYYHYY YYGGYY HHHYYY',
    target: 'GGGYYY',
  },
  {
    name: 'single-letters',
    pool: 'GXXXXX XGXXXX XXGXXX XXXYXX XXXXYX XXXXXY',
    target: 'GGGYYY',
  },
  {
    name: 'red-mix',
    pool: 'WWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY',
    target: 'WWHHYY',
  },
]

interface CaseResult {
  readonly name: string
  readonly mode: MatchMode
  readonly maxN: number
  readonly matched: number
  readonly generations: number
  readonly ms: number
  readonly solution: Solution
}

function runSuite(): {
  readonly results: readonly CaseResult[]
  readonly totalMs: number
  readonly optionsMs: number
  readonly optionCount: number
} {
  const results: CaseResult[] = []
  const startAll = performance.now()
  for (const [index, entry] of benchmarkPools.entries()) {
    const pool = parsePool(entry.pool)
    const target = parseGenome(entry.target)
    for (const mode of ['exact', 'any-order'] as const) {
      for (const maxN of [1, 2, 3, 8] as const) {
        const seed = BASE_SEED + BigInt(index * 101 + maxN * 7)
        const start = performance.now()
        const solution = solve(pool, target, 4, seed, maxN, mode)
        const ms = performance.now() - start
        results.push({
          name: entry.name,
          mode,
          maxN,
          matched: solution.matched,
          generations: solution.generations,
          ms,
          solution,
        })
      }
    }
  }
  const optionsStart = performance.now()
  let optionCount = 0
  for (const entry of benchmarkPools) {
    const pool = parsePool(entry.pool)
    const target = parseGenome(entry.target)
    for (const mode of ['exact', 'any-order'] as const) {
      for (const maxN of [1, 2, 3, 8] as const) {
        optionCount += buildOptions(pool, target, 4, maxN, mode).length
      }
    }
  }
  const optionsMs = performance.now() - optionsStart
  return {
    results,
    totalMs: performance.now() - startAll - optionsMs,
    optionsMs,
    optionCount,
  }
}

describe('solver benchmark and regression suite', () => {
  it('measures quality and time across pools, modes and planter capacities', () => {
    const suite = runSuite()
    let matchedSum = 0
    let generationsSum = 0
    for (const result of suite.results) {
      expect(result.matched).toBeGreaterThanOrEqual(0)
      expect(result.matched).toBeLessThanOrEqual(SLOTS)
      expect(result.generations).toBeGreaterThanOrEqual(0)
      expect(result.generations).toBeLessThanOrEqual(4)
      expect(result.solution.steps).toHaveLength(result.generations)
      expect(result.solution.mode).toBe(result.mode)
      matchedSum += result.matched
      generationsSum += result.generations
    }

    const permutedAnyOrder = suite.results.find(
      (result) =>
        result.name === 'permuted-target' &&
        result.mode === 'any-order' &&
        result.maxN === MAX_NEIGHBOURS,
    )
    const permutedExact = suite.results.find(
      (result) =>
        result.name === 'permuted-target' &&
        result.mode === 'exact' &&
        result.maxN === MAX_NEIGHBOURS,
    )
    if (!permutedAnyOrder || !permutedExact) {
      throw new Error('missing permuted-target benchmark cases')
    }
    expect(permutedAnyOrder.matched).toBe(SLOTS)
    expect(permutedAnyOrder.generations).toBe(0)
    expect(permutedExact.matched).toBe(0)

    const mixedExact = suite.results.find(
      (result) =>
        result.name === 'mixed-fixture' &&
        result.mode === 'exact' &&
        result.maxN === MAX_NEIGHBOURS,
    )
    if (!mixedExact) throw new Error('missing mixed-fixture benchmark case')
    expect(mixedExact.matched).toBeGreaterThanOrEqual(4)

    expect(suite.results).toHaveLength(benchmarkPools.length * 2 * 4)
    expect(matchedSum).toBeGreaterThanOrEqual(220)
    expect(generationsSum).toBeLessThanOrEqual(20)
    expect(suite.totalMs).toBeLessThan(5000)
    expect(suite.optionsMs).toBeLessThan(10000)
    expect(suite.optionCount).toBeGreaterThan(0)

    const summary = {
      cases: suite.results.length,
      matchedSum,
      generationsSum,
      solveMs: Math.round(suite.totalMs),
      buildOptionsMs: Math.round(suite.optionsMs),
      optionCount: suite.optionCount,
      maxN: [1, 2, 3, 8],
    }
    console.log('solver benchmark summary', JSON.stringify(summary))
    expect(formatGenome(permutedAnyOrder.solution.best)).toBe('YYYGGG')
  })
})
