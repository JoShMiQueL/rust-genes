import type { PixelFrame, PixelRect } from '../model'

export interface PixelDimensions {
  readonly width: number
  readonly height: number
}

export const OCR_DETECTOR_MAX_SIDE = 960
export const OCR_RECOGNITION_HEIGHT = 48
// Wide merged text regions would otherwise produce unbounded recognition
// tensor widths (width scales with region aspect ratio). PP-OCR recognition
// models are trained around 48x320 inputs; beyond this cap the image is
// squeezed horizontally, which is preferable to unbounded memory use.
export const OCR_RECOGNITION_MAX_WIDTH = 320

const DETECTOR_MEAN = [0.485, 0.456, 0.406] as const
const DETECTOR_STD = [0.229, 0.224, 0.225] as const

export function detectorInputDimensions(
  width: number,
  height: number,
  maxSide = OCR_DETECTOR_MAX_SIDE,
): PixelDimensions {
  if (width <= 0 || height <= 0) {
    throw new Error('Detector input dimensions must be positive.')
  }
  const scale = Math.min(1, maxSide / Math.max(width, height))
  // Upstream PaddleOCR DetResizeForTest truncates with int(h * ratio) before
  // rounding to a multiple of 32; mirror that floor-then-round ordering.
  return {
    width: Math.max(32, Math.round(Math.floor(width * scale) / 32) * 32),
    height: Math.max(32, Math.round(Math.floor(height * scale) / 32) * 32),
  }
}

export function recognitionInputDimensions(
  width: number,
  height: number,
  targetHeight = OCR_RECOGNITION_HEIGHT,
): PixelDimensions {
  if (width <= 0 || height <= 0) {
    throw new Error('Recognition input dimensions must be positive.')
  }
  return {
    width: Math.max(
      8,
      Math.min(
        OCR_RECOGNITION_MAX_WIDTH,
        Math.round((width * targetHeight) / height),
      ),
    ),
    height: targetHeight,
  }
}

export function normalizeDetectorPixels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Float32Array {
  assertRgbaLength(pixels, width, height)
  const output = new Float32Array(3 * width * height)
  const plane = width * height
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const rgbaIndex = (y * width + x) * 4
      const outputIndex = y * width + x
      for (let channel = 0; channel < 3; channel += 1) {
        const bgrChannel = pixels[rgbaIndex + (2 - channel)] ?? 0
        const value = bgrChannel / 255
        output[channel * plane + outputIndex] =
          (value - (DETECTOR_MEAN[channel] ?? 0)) / (DETECTOR_STD[channel] ?? 1)
      }
    }
  }
  return output
}

export function normalizeRecognitionPixels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Float32Array {
  assertRgbaLength(pixels, width, height)
  const output = new Float32Array(3 * width * height)
  const plane = width * height
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const rgbaIndex = (y * width + x) * 4
      const outputIndex = y * width + x
      for (let channel = 0; channel < 3; channel += 1) {
        const bgrChannel = pixels[rgbaIndex + (2 - channel)] ?? 0
        output[channel * plane + outputIndex] = (bgrChannel / 255 - 0.5) / 0.5
      }
    }
  }
  return output
}

export function clampCropRect(
  crop: PixelRect,
  frameWidth: number,
  frameHeight: number,
): PixelRect {
  const x = clamp(Math.floor(crop.x), 0, Math.max(0, frameWidth - 1))
  const y = clamp(Math.floor(crop.y), 0, Math.max(0, frameHeight - 1))
  const width = Math.min(Math.floor(crop.width), frameWidth - x)
  const height = Math.min(Math.floor(crop.height), frameHeight - y)
  if (width <= 0 || height <= 0) {
    throw new Error(
      'The OCR crop must overlap the frame by at least one pixel.',
    )
  }
  return { x, y, width, height }
}

export function cropPixelFrame(frame: PixelFrame, crop: PixelRect): PixelFrame {
  const rect = clampCropRect(crop, frame.width, frame.height)
  const data = new Uint8ClampedArray(rect.width * rect.height * 4)
  for (let y = 0; y < rect.height; y += 1) {
    const sourceStart = ((rect.y + y) * frame.width + rect.x) * 4
    const targetStart = y * rect.width * 4
    data.set(
      frame.data.subarray(sourceStart, sourceStart + rect.width * 4),
      targetStart,
    )
  }
  return { width: rect.width, height: rect.height, data }
}

export function resizeRgbaBilinear(
  source: Uint8ClampedArray,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): Uint8ClampedArray {
  assertRgbaLength(source, sourceWidth, sourceHeight)
  const output = new Uint8ClampedArray(targetWidth * targetHeight * 4)
  const xScale = sourceWidth / targetWidth
  const yScale = sourceHeight / targetHeight
  for (let y = 0; y < targetHeight; y += 1) {
    const sourceY = (y + 0.5) * yScale - 0.5
    const y0 = clamp(Math.floor(sourceY), 0, sourceHeight - 1)
    const y1 = clamp(y0 + 1, 0, sourceHeight - 1)
    const yWeight = clamp(sourceY - y0, 0, 1)
    for (let x = 0; x < targetWidth; x += 1) {
      const sourceX = (x + 0.5) * xScale - 0.5
      const x0 = clamp(Math.floor(sourceX), 0, sourceWidth - 1)
      const x1 = clamp(x0 + 1, 0, sourceWidth - 1)
      const xWeight = clamp(sourceX - x0, 0, 1)
      const targetIndex = (y * targetWidth + x) * 4
      for (let channel = 0; channel < 4; channel += 1) {
        const topLeft = sample(source, sourceWidth, x0, y0, channel)
        const topRight = sample(source, sourceWidth, x1, y0, channel)
        const bottomLeft = sample(source, sourceWidth, x0, y1, channel)
        const bottomRight = sample(source, sourceWidth, x1, y1, channel)
        const top = topLeft + (topRight - topLeft) * xWeight
        const bottom = bottomLeft + (bottomRight - bottomLeft) * xWeight
        output[targetIndex + channel] = top + (bottom - top) * yWeight
      }
    }
  }
  return output
}

function sample(
  source: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  channel: number,
): number {
  return source[(y * width + x) * 4 + channel] ?? 0
}

function assertRgbaLength(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): void {
  if (pixels.length !== width * height * 4) {
    throw new Error('RGBA pixel data does not match its dimensions.')
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
