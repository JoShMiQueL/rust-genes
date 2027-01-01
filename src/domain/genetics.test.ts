import { describe, expect, it } from 'bun:test'
import {
  JUNK_GENOME,
  GenomeParseError,
  countLetter,
  crossbreed,
  crossbreedSlot,
  formatGenome,
  genomeKey,
  genomesEqual,
  isGoalReached,
  isGreen,
  matchScore,
  matches,
  multisetOverlap,
  parseGenome,
  tryParseGenome,
  weight10,
} from './genetics'
import { GENE_COUNT, MAX_NEIGHBOURS, SLOTS, type Genome } from './types'

const g = (value: string): Genome => parseGenome(value)
const s = (genome: Genome): string => formatGenome(genome)

describe('genome parsing and formatting', () => {
  it('roundtrips a valid genome', () => {
    const genome = g('GGGYYY')
    expect(genome).toEqual([0, 0, 0, 1, 1, 1])
    expect(s(genome)).toBe('GGGYYY')
    expect(JUNK_GENOME).toEqual([4, 4, 4, 4, 4, 4])
    expect(s(JUNK_GENOME)).toBe('XXXXXX')
  })

  it('rejects wrong lengths strictly', () => {
    for (const input of ['', 'GGG', 'GGGGGGG']) {
      expect(() => parseGenome(input)).toThrow(GenomeParseError)
      try {
        parseGenome(input)
      } catch (error) {
        expect(error).toBeInstanceOf(GenomeParseError)
        expect((error as GenomeParseError).kind).toBe('length')
      }
      expect(tryParseGenome(input)).toBeNull()
    }
  })

  it('rejects invalid or lowercase genes strictly', () => {
    for (const input of ['GGGYYZ', 'gggyyy', 'GGGYY ', 'GGGYY1']) {
      expect(() => parseGenome(input)).toThrow(GenomeParseError)
      try {
        parseGenome(input)
      } catch (error) {
        expect((error as GenomeParseError).kind).toBe('gene')
      }
      expect(tryParseGenome(input)).toBeNull()
    }
  })

  it('exposes the domain constants and gene weights', () => {
    expect(SLOTS).toBe(6)
    expect(GENE_COUNT).toBe(5)
    expect(MAX_NEIGHBOURS).toBe(8)
    expect(
      [0, 1, 2, 3, 4].map((index) => isGreen(index as 0 | 1 | 2 | 3 | 4)),
    ).toEqual([true, true, true, false, false])
    expect(
      [0, 1, 2, 3, 4].map((index) => weight10(index as 0 | 1 | 2 | 3 | 4)),
    ).toEqual([6, 6, 6, 10, 10])
  })
})

describe('genome helpers', () => {
  it('counts exact matches, letters and multiset overlap', () => {
    expect(matches(g('GGGYYY'), g('GGYYYY'))).toBe(5)
    expect(countLetter(g('GGGYYY'), 0)).toBe(3)
    expect(multisetOverlap(g('GGGYYY'), g('YYYGGG'))).toBe(6)
    expect(multisetOverlap(g('GGGYYY'), g('GGYYYY'))).toBe(5)
    expect(genomesEqual(g('GGGYYY'), g('GGGYYY'))).toBe(true)
    expect(genomesEqual(g('GGGYYY'), g('GGGYYH'))).toBe(false)
  })

  it('builds the base-8 genome key', () => {
    expect(genomeKey(g('GGGYYY'))).toBe(73)
    expect(genomeKey(g('GGGYYY'))).toBe(genomeKey(g('GGGYYY')))
    expect(genomeKey(g('GGGYYY'))).not.toBe(genomeKey(g('YYYGGG')))
  })

  it('evaluates exact and any-order goals with different primary semantics', () => {
    const target = g('GGGYYY')
    const permuted = g('YYYGGG')
    expect(matches(permuted, target)).toBe(0)
    expect(multisetOverlap(permuted, target)).toBe(6)
    expect(matchScore(permuted, target)).toBe(0)
    expect(matchScore(permuted, target, 'any-order')).toBe(6)
    expect(isGoalReached(permuted, target)).toBe(false)
    expect(isGoalReached(permuted, target, 'any-order')).toBe(true)
    expect(isGoalReached(target, target)).toBe(true)
    expect(isGoalReached(target, target, 'any-order')).toBe(true)

    const partial = g('GGYYYY')
    expect(matchScore(partial, target)).toBe(5)
    expect(matchScore(partial, target, 'any-order')).toBe(5)
  })
})

describe('crossbreed', () => {
  it('keeps the centre when a single green neighbour cannot beat it', () => {
    expect(s(crossbreed(g('XXXXXX'), [g('GGGGGG')]))).toBe('XXXXXX')
  })

  it('replaces red slots with two green neighbours', () => {
    expect(s(crossbreed(g('XXXXXX'), [g('GGGGGG'), g('GGGGGG')]))).toBe(
      'GGGGGG',
    )
  })

  it('replaces green slots with one red neighbour', () => {
    expect(s(crossbreed(g('GGGGGG'), [g('WWWWWW')]))).toBe('WWWWWW')
  })

  it('does not stack different green letters', () => {
    expect(s(crossbreed(g('HHHHHH'), [g('GGGGGG'), g('YYYYYY')]))).toBe(
      'HHHHHH',
    )
  })

  it('resolves slots independently with the game-rules fixture', () => {
    const out = crossbreed(g('XXXXXX'), [
      g('GGGHHH'),
      g('GGGWWW'),
      g('HHHYYY'),
      g('WWWYYY'),
    ])
    expect(s(out)).toBe('GGGYYY')
  })

  it('breaks ties by planting order', () => {
    const a = g('GGGHHH')
    const b = g('HHHYYY')
    expect(s(crossbreed(g('XXXXXX'), [a, a, b, b]))).toBe('GGGHHH')
  })

  it('breaks letter ties by the first letter to reach the top total', () => {
    const gx = g('GXXXXX')
    const yx = g('YXXXXX')
    expect(crossbreed(g('XXXXXX'), [gx, gx, yx, yx])[0]).toBe(0)
    expect(crossbreed(g('XXXXXX'), [yx, yx, gx, gx])[0]).toBe(1)
    expect(crossbreed(g('XXXXXX'), [gx, yx, gx, yx])[0]).toBe(0)
    expect(crossbreed(g('XXXXXX'), [yx, gx, yx, gx])[0]).toBe(1)
  })

  it('leaves the centre unchanged without neighbours', () => {
    const centre = g('GGGYYY')
    expect(genomesEqual(crossbreed(centre, []), centre)).toBe(true)
  })

  it('requires strictly beating the centre weight', () => {
    const centre = g('XXXXXX')
    const red = g('WWWWWW')
    expect(s(crossbreed(centre, [red]))).toBe('XXXXXX')
    expect(s(crossbreed(centre, [red, red]))).toBe('WWWWWW')
    expect(crossbreedSlot(centre, [red], 0)).toBe(4)
    expect(crossbreedSlot(centre, [red, red], 0)).toBe(3)
  })

  it('does not mutate its inputs', () => {
    const centre = g('GGGYYY')
    const neighbours = [g('GGGHHH'), g('WWWYYY')]
    const beforeCentre = s(centre)
    const beforeNeighbours = neighbours.map(s)
    const out = crossbreed(centre, neighbours)
    expect(s(out)).toBe('WWWYYY')
    expect(s(centre)).toBe(beforeCentre)
    expect(neighbours.map(s)).toEqual(beforeNeighbours)
  })
})
