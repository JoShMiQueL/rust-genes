import { describe, expect, test } from 'bun:test'
import { ctcGreedyDecode } from './ctc'

describe('ctcGreedyDecode', () => {
  test('collapses repeated labels and drops blank timesteps', () => {
    const dictionary = ['G', 'Y', 'H']
    const logits = [
      0, 5, 1, 0, 0, 5, 1, 0, 8, 1, 1, 0, 0, 1, 5, 0, 0, 1, 5, 0, 0, 1, 1, 5,
    ]
    const decoded = ctcGreedyDecode(logits, 6, 4, dictionary)
    expect(decoded.text).toBe('GYH')
    expect(decoded.emittedTokens).toBe(3)
    expect(decoded.confidence).toBeGreaterThan(0.9)
  })

  test('repeats a character when a blank separates occurrences', () => {
    const logits = [0, 5, 1, 8, 1, 1, 0, 5, 1]
    expect(ctcGreedyDecode(logits, 3, 3, ['G']).text).toBe('GG')
  })

  test('ignores classes outside the dictionary without throwing', () => {
    const logits = [0, 1, 1, 8]
    expect(ctcGreedyDecode(logits, 1, 4, ['G', 'Y']).text).toBe('')
  })
})
