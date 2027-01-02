import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import type { PixelFrame } from '../model'

export function decodePngPixelFrame(path: string): PixelFrame {
  const png = PNG.sync.read(readFileSync(path))
  return {
    width: png.width,
    height: png.height,
    data: new Uint8ClampedArray(
      png.data.buffer,
      png.data.byteOffset,
      png.data.byteLength,
    ),
  }
}
