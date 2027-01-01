import { describe, expect, it } from 'bun:test'
import { formatGenome, parseGenome } from './genetics'
import {
  PLANNER_SOLVER_VERSION,
  buildOptions,
  parsePool,
  targetReachable,
  targetReachableExact,
  targetReachableUnordered,
} from './planner'
import { MAX_NEIGHBOURS, SLOTS } from './types'

const s = (pool: readonly ReturnType<typeof parseGenome>[]): string[] =>
  pool.map(formatGenome)

describe('parsePool', () => {
  it('parses a fixture in insertion order', () => {
    const pool = parsePool('GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY')
    expect(s(pool)).toEqual([
      'GWXWHH',
      'XGGHHH',
      'WHYWXH',
      'GYXWHX',
      'WHHYYY',
      'GYHYYY',
    ])
  })

  it('splits on commas, newlines and tabs while ignoring invalid, lowercase and duplicate tokens', () => {
    const pool = parsePool(
      'GWXWHH, xggHHH\nGWXWHH\tGGGYYY GGGYYY BAD GGGYY gggyyy XGGHHH\r\n',
    )
    expect(s(pool)).toEqual(['GWXWHH', 'GGGYYY', 'XGGHHH'])
    expect(parsePool('')).toEqual([])
    expect(parsePool('   ,,\n\t  ')).toEqual([])
  })
})

describe('reachability helpers', () => {
  it('checks exact slot coverage', () => {
    const target = parseGenome('GGGYYY')
    const pool = parsePool('GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY')
    expect(targetReachableExact(pool, target)).toBe(true)
    expect(targetReachableExact(parsePool('GGGXXX'), target)).toBe(false)
    expect(targetReachableExact([], target)).toBe(false)
  })

  it('checks unordered multiset reachability with bipartite matching', () => {
    const target = parseGenome('GGGYYY')
    expect(targetReachableUnordered(parsePool('YYYGGG'), target)).toBe(true)
    expect(targetReachableExact(parsePool('YYYGGG'), target)).toBe(false)
    expect(targetReachableUnordered(parsePool('YYYXXX XXXGGG'), target)).toBe(
      true,
    )
    expect(targetReachableExact(parsePool('YYYXXX XXXGGG'), target)).toBe(false)
    expect(targetReachableUnordered(parsePool('GGGXXX'), target)).toBe(false)
    expect(targetReachableUnordered([], target)).toBe(false)
    expect(
      targetReachableUnordered(
        parsePool('GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY'),
        target,
      ),
    ).toBe(true)
  })

  it('selects reachability by match mode', () => {
    const target = parseGenome('GGGYYY')
    const pool = parsePool('YYYXXX XXXGGG')
    expect(targetReachable(pool, target, 'exact')).toBe(false)
    expect(targetReachable(pool, target, 'any-order')).toBe(true)
  })
})

describe('planner solver version', () => {
  it('exports the version used to check result freshness', () => {
    expect(PLANNER_SOLVER_VERSION).toBe(1)
  })
})

describe('buildOptions', () => {
  it('returns no options for an empty pool', () => {
    expect(buildOptions([], parseGenome('GGGYYY'), 6, MAX_NEIGHBOURS)).toEqual(
      [],
    )
  })

  it('does not add extra options when the exact target is unreachable', () => {
    const options = buildOptions(
      parsePool('GXXXXX'),
      parseGenome('GGGYYY'),
      2,
      MAX_NEIGHBOURS,
      'exact',
    )
    expect(options.length).toBeGreaterThan(0)
    expect(options.every((option) => !option.extra)).toBe(true)
    expect(options.every((option) => option.mode === 'exact')).toBe(true)
  })

  it('solves a permuted multiset end to end in any-order mode', () => {
    const target = parseGenome('GGGYYY')
    const pool = parsePool('YYYGGG')
    const anyOrder = buildOptions(pool, target, 2, MAX_NEIGHBOURS, 'any-order')
    expect(anyOrder.length).toBeGreaterThan(0)
    const first = anyOrder[0]
    if (!first) throw new Error('expected an option')
    expect(first.mode).toBe('any-order')
    expect(first.best).toBe('YYYGGG')
    expect(first.matched).toBe(SLOTS)
    expect(first.generations).toBe(0)
    expect(first.extra).toBe(false)
    expect(first.steps).toEqual([])

    const exact = buildOptions(pool, target, 2, MAX_NEIGHBOURS, 'exact')
    expect(exact.length).toBeGreaterThan(0)
    expect(exact.every((option) => option.mode === 'exact')).toBe(true)
    expect(exact.every((option) => option.matched < SLOTS)).toBe(true)
  })

  it('places improving extra options before base options', () => {
    const target = parseGenome('GGGYYY')
    const pool = parsePool('GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY')
    const options = buildOptions(pool, target, 6, MAX_NEIGHBOURS, 'exact')
    expect(options.length).toBeGreaterThan(0)
    const extras = options.filter((option) => option.extra)
    const base = options.filter((option) => !option.extra)
    expect(base.length).toBeGreaterThan(0)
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
})
