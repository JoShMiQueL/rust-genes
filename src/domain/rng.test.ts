import { describe, expect, it } from 'bun:test'
import { Rng, addU64, wrapU64 } from './rng'

const vectors = [
  {
    seed: 42n,
    next: [
      13679457532755275413n,
      2949826092126892291n,
      5139283748462763858n,
      6349198060258255764n,
    ],
    below: [1, 1, 0, 0, 4, 0, 1, 2],
    shuffled: [0, 9, 5, 8, 6, 4, 7, 2, 1, 3],
  },
  {
    seed: 123456789n,
    next: [
      2466975172287755897n,
      8832083440362974766n,
      3534771765162737125n,
      9592110948284743397n,
    ],
    below: [5, 0, 1, 5, 1, 4, 0, 4],
    shuffled: [8, 3, 9, 2, 4, 6, 1, 5, 0, 7],
  },
  {
    seed: 88172645463325252n,
    next: [
      15612197681958299479n,
      12582457836300522786n,
      14358194747775990121n,
      6833535005108048849n,
    ],
    below: [1, 0, 1, 5, 1, 2, 0, 1],
    shuffled: [6, 2, 5, 0, 4, 7, 8, 1, 3, 9],
  },
]

describe('SplitMix64 RNG', () => {
  it('matches the legacy next() golden vectors', () => {
    for (const vector of vectors) {
      const rng = new Rng(vector.seed)
      const values = Array.from({ length: 4 }, () => rng.next())
      expect(values).toEqual(vector.next)
    }
  })

  it('matches the legacy below(6) golden vectors', () => {
    for (const vector of vectors) {
      const rng = new Rng(vector.seed)
      const values = Array.from({ length: 8 }, () => rng.below(6))
      expect(values).toEqual(vector.below)
    }
  })

  it('shuffles Fisher-Yates in the legacy order without mutating input', () => {
    for (const vector of vectors) {
      const rng = new Rng(vector.seed)
      const input = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
      const shuffled = rng.shuffle(input)
      expect(shuffled).toEqual(vector.shuffled)
      expect(input).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    }
  })

  it('wraps u64 additions and masks seeds', () => {
    expect(wrapU64(-1n)).toBe((1n << 64n) - 1n)
    expect(addU64((1n << 64n) - 1n, 1n)).toBe(0n)
    expect(addU64(88172645463325252n, 7919n)).toBe(88172645463333171n)
    const wrapped = new Rng((1n << 64n) + 42n)
    expect(wrapped.next()).toBe(13679457532755275413n)
  })

  it('rejects invalid below() bounds', () => {
    const rng = new Rng(1n)
    expect(() => rng.below(0)).toThrow(RangeError)
    expect(() => rng.below(-1)).toThrow(RangeError)
    expect(() => rng.below(1.5)).toThrow(RangeError)
  })
})
