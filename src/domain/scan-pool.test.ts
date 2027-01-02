import { describe, expect, it } from 'bun:test'
import { scanReadingPoolEntry } from './scan-pool'

describe('scanReadingPoolEntry', () => {
  it('maps a verified reading to a normalized pool entry', () => {
    expect(scanReadingPoolEntry({ genes: 'GGGYYY', quantity: 3 })).toEqual({
      genome: 'GGGYYY',
    })
  })

  it('normalizes whitespace and case', () => {
    expect(scanReadingPoolEntry({ genes: ' gggyyy ', quantity: null })).toEqual(
      { genome: 'GGGYYY' },
    )
  })

  it('returns null when the reading has no genes', () => {
    expect(scanReadingPoolEntry({ genes: null, quantity: 2 })).toBeNull()
  })

  it('returns null for invalid gene strings', () => {
    expect(scanReadingPoolEntry({ genes: 'GGG', quantity: null })).toBeNull()
    expect(
      scanReadingPoolEntry({ genes: 'GGGYYY!', quantity: null }),
    ).toBeNull()
    expect(
      scanReadingPoolEntry({ genes: 'GGGYYYX', quantity: null }),
    ).toBeNull()
  })

  it('ignores quantity for the pool entry payload', () => {
    // The pool stores unique donor genomes; quantity has no pool field.
    expect(scanReadingPoolEntry({ genes: 'GYYXWX', quantity: 1 })).toEqual(
      scanReadingPoolEntry({ genes: 'GYYXWX', quantity: 999 }),
    )
  })
})
