import { describe, expect, test } from 'bun:test'
import { extractTextRegions } from './text-regions'

describe('extractTextRegions', () => {
  test('scales a conservative component back to source crop coordinates with margins', () => {
    const width = 16
    const height = 16
    const probabilities = new Float32Array(width * height)
    for (let y = 5; y <= 7; y += 1) {
      for (let x = 4; x <= 6; x += 1) {
        probabilities[y * width + x] = 0.9
      }
    }
    const regions = extractTextRegions(probabilities, width, height, 160, 160, {
      dilationRadius: 0,
      sourceMargin: 4,
    })
    expect(regions).toHaveLength(1)
    expect(regions[0]?.rect).toEqual({ x: 36, y: 46, width: 38, height: 38 })
    expect(regions[0]?.confidence).toBeCloseTo(0.9, 5)
  })

  test('keeps vertically separate text lines as separate sorted regions', () => {
    const width = 32
    const height = 32
    const probabilities = new Float32Array(width * height)
    for (let x = 4; x <= 8; x += 1) probabilities[4 * width + x] = 0.8
    for (let x = 9; x <= 13; x += 1) probabilities[4 * width + x] = 0.8
    for (let x = 4; x <= 10; x += 1) probabilities[22 * width + x] = 0.8
    const regions = extractTextRegions(probabilities, width, height, 320, 320, {
      dilationRadius: 0,
      sourceMargin: 0,
    })
    expect(regions).toHaveLength(2)
    expect(regions[0]?.rect.y).toBeLessThan(100)
    expect(regions[1]?.rect.y).toBeGreaterThan(200)
  })

  test('orders fragments on one slightly jittered text line from left to right', () => {
    const width = 64
    const height = 16
    const probabilities = new Float32Array(width * height)
    for (let y = 4; y <= 6; y += 1) {
      for (let x = 4; x <= 7; x += 1) probabilities[y * width + x] = 0.8
    }
    for (let y = 6; y <= 8; y += 1) {
      for (let x = 30; x <= 33; x += 1) probabilities[y * width + x] = 0.8
    }
    for (let y = 5; y <= 7; y += 1) {
      for (let x = 50; x <= 53; x += 1) probabilities[y * width + x] = 0.8
    }
    const regions = extractTextRegions(probabilities, width, height, 640, 160, {
      dilationRadius: 0,
      sourceMargin: 0,
    })
    expect(regions.map((region) => region.rect.x)).toEqual([40, 300, 500])
  })
})
