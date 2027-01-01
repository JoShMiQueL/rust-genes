import { describe, expect, test } from 'bun:test'
import {
  clampCropRect,
  cropPixelFrame,
  detectorInputDimensions,
  normalizeDetectorPixels,
  normalizeRecognitionPixels,
  recognitionInputDimensions,
} from './preprocessing'
import { createPixelFrame, setFramePixel } from '../model'

describe('OCR preprocessing dimensions', () => {
  test('uses conservative detector dimensions that are multiples of 32', () => {
    expect(detectorInputDimensions(200, 50)).toEqual({ width: 192, height: 64 })
    expect(detectorInputDimensions(4000, 1000)).toEqual({
      width: 960,
      height: 256,
    })
    expect(detectorInputDimensions(5, 3)).toEqual({ width: 32, height: 32 })
  })

  test('keeps recognition aspect ratio at height 48', () => {
    expect(recognitionInputDimensions(200, 50)).toEqual({
      width: 192,
      height: 48,
    })
    expect(recognitionInputDimensions(1, 100)).toEqual({ width: 8, height: 48 })
  })
})

describe('OCR tensor normalization', () => {
  test('normalizes detector pixels as BGR NCHW with ImageNet statistics', () => {
    const pixels = new Uint8ClampedArray([255, 128, 0, 255])
    const output = normalizeDetectorPixels(pixels, 1, 1)
    expect(output[0]).toBeCloseTo((0 - 0.485) / 0.229, 5)
    expect(output[1]).toBeCloseTo((128 / 255 - 0.456) / 0.224, 5)
    expect(output[2]).toBeCloseTo((1 - 0.406) / 0.225, 5)
  })

  test('normalizes recognition pixels as BGR NCHW in [-1, 1]', () => {
    const pixels = new Uint8ClampedArray([255, 128, 0, 255, 0, 128, 255, 255])
    const output = normalizeRecognitionPixels(pixels, 2, 1)
    expect(output[0]).toBeCloseTo(-1, 5)
    expect(output[1]).toBeCloseTo(1, 5)
    expect(output[2]).toBeCloseTo(128 / 127.5 - 1, 4)
    expect(output[3]).toBeCloseTo(128 / 127.5 - 1, 4)
    expect(output[4]).toBeCloseTo(1, 5)
    expect(output[5]).toBeCloseTo(-1, 5)
  })
})

describe('OCR crop helpers', () => {
  test('clamps crop rectangles to the frame', () => {
    expect(
      clampCropRect({ x: -5, y: 2, width: 12, height: 20 }, 10, 10),
    ).toEqual({ x: 0, y: 2, width: 10, height: 8 })
  })

  test('copies crop pixels in row order', () => {
    const frame = createPixelFrame(4, 3)
    setFramePixel(frame, 2, 1, [10, 20, 30, 255])
    const crop = cropPixelFrame(frame, { x: 2, y: 1, width: 2, height: 2 })
    expect(crop.width).toBe(2)
    expect(crop.height).toBe(2)
    expect(Array.from(crop.data.slice(0, 4))).toEqual([10, 20, 30, 255])
  })
})
