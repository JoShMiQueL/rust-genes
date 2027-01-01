import type { PixelFrame } from '../model'
import { resizeRgbaBilinear } from '../ocr/preprocessing'

export function resizePixelFrame(
  frame: PixelFrame,
  width: number,
  height: number,
): PixelFrame {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1
  ) {
    throw new Error('Transformed frame dimensions must be positive integers.')
  }
  return {
    width,
    height,
    data: resizeRgbaBilinear(
      frame.data,
      frame.width,
      frame.height,
      width,
      height,
    ),
  }
}

export function addDeterministicNoise(
  frame: PixelFrame,
  amplitude: number,
  seed = 0x5eed,
): PixelFrame {
  if (!Number.isInteger(amplitude) || amplitude < 0) {
    throw new Error('Noise amplitude must be a non-negative integer.')
  }
  const data = new Uint8ClampedArray(frame.data)
  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) {
      let value = (x * 374761393 + y * 668265263 + seed) >>> 0
      value = Math.imul(value ^ (value >>> 13), 1274126177) >>> 0
      const fractional = ((value ^ (value >>> 16)) >>> 0) / 4294967295
      const noise = Math.round((fractional * 2 - 1) * amplitude)
      const offset = (y * frame.width + x) * 4
      data[offset] = (data[offset] ?? 0) + noise
      data[offset + 1] = (data[offset + 1] ?? 0) + noise
      data[offset + 2] = (data[offset + 2] ?? 0) + noise
    }
  }
  return { width: frame.width, height: frame.height, data }
}
