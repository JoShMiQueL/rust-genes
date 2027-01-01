import { describe, expect, it } from 'bun:test'
import { formatGenome, parseGenome } from './genetics'
import {
  BASE_SEED,
  EXTRA_GENERATIONS,
  EXTRA_SEED_OFFSET,
  MAX_OPTION_GENERATIONS,
  OPTIONS_LIMIT,
  buildOptions,
  parsePool,
  targetReachableExact,
  targetReachableUnordered,
} from './planner'
import { MAX_NEIGHBOURS } from './types'

const s = (pool: readonly ReturnType<typeof parseGenome>[]): string[] =>
  pool.map(formatGenome)

describe('parsePool', () => {
  it('parses the legacy fixture in order', () => {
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

  it('checks unordered reachability with bipartite matching', () => {
    const target = parseGenome('GGGYYY')
    expect(targetReachableUnordered(parsePool('YYYGGG'), target)).toBe(true)
    expect(targetReachableExact(parsePool('YYYGGG'), target)).toBe(false)
    expect(targetReachableUnordered(parsePool('GGGXXX'), target)).toBe(false)
    expect(targetReachableUnordered([], target)).toBe(false)
    expect(
      targetReachableUnordered(
        parsePool('GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY'),
        target,
      ),
    ).toBe(true)
  })
})

describe('planner constants and buildOptions', () => {
  it('exposes the legacy seed and offset constants', () => {
    expect(BASE_SEED).toBe(88172645463325252n)
    expect(EXTRA_SEED_OFFSET).toBe(99991n)
    expect(OPTIONS_LIMIT).toBe(3)
    expect(EXTRA_GENERATIONS).toBe(4)
    expect(MAX_OPTION_GENERATIONS).toBe(12)
  })

  it('returns no options for an empty pool', () => {
    expect(buildOptions([], parseGenome('GGGYYY'), 6, MAX_NEIGHBOURS)).toEqual(
      [],
    )
  })

  it('does not add extra options when the target is unreachable', () => {
    const options = buildOptions(
      parsePool('GXXXXX'),
      parseGenome('GGGYYY'),
      2,
      MAX_NEIGHBOURS,
    )
    expect(options.every((option) => !option.extra)).toBe(true)
  })
})
