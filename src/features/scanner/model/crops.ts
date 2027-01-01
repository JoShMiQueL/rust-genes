import type { PixelRect } from './types'

// Gene-band and quantity crop geometry.
//
// PROVISIONAL: the gene-band position is reference-proportional geometry
// measured against the 1920x1080 reference frame, because every corpus
// capture available so far is 1920x1080 at default UI scale. The crop scales
// linearly with frame dimensions, but it has NOT been validated at other
// resolutions or UI scales yet. Once varied-resolution corpus evidence exists
// (M4.5), this geometry must be re-measured and ideally re-derived from
// structural tooltip detection instead of reference proportions.
export const GENE_BAND_REFERENCE_FRAME_WIDTH = 1920
export const GENE_BAND_REFERENCE_FRAME_HEIGHT = 1080
export const GENE_BAND_REFERENCE_CROP = {
  x0: 690,
  y0: 286,
  x1: 1000,
  y1: 328,
} as const

// OCR readability improves when small game text is upscaled before detection
// (PP-OCR reads roughly 10 px+ glyphs comfortably). The pump crops first and
// upscales by this factor, mirroring the oracle's 2-3x behavior.
export const GENE_BAND_OCR_SCALE = 3
export const QUANTITY_OCR_SCALE = 3

export function locateGeneBandCrop(
  frameWidth: number,
  frameHeight: number,
): PixelRect {
  const scaleX = frameWidth / GENE_BAND_REFERENCE_FRAME_WIDTH
  const scaleY = frameHeight / GENE_BAND_REFERENCE_FRAME_HEIGHT
  const x = GENE_BAND_REFERENCE_CROP.x0 * scaleX
  const y = GENE_BAND_REFERENCE_CROP.y0 * scaleY
  return {
    x,
    y,
    width: (GENE_BAND_REFERENCE_CROP.x1 - GENE_BAND_REFERENCE_CROP.x0) * scaleX,
    height:
      (GENE_BAND_REFERENCE_CROP.y1 - GENE_BAND_REFERENCE_CROP.y0) * scaleY,
  }
}

// Quantity crop geometry, relative to the detected selected cell bounds so it
// follows resolution and UI scale instead of hardcoded screen coordinates.
// Matches oracle behavior: the count badge sits in the lower-right area of
// the occupied slot.
export function locateQuantityCrop(cellBounds: PixelRect): PixelRect {
  return {
    x: cellBounds.x + cellBounds.width * 0.42,
    y: cellBounds.y + cellBounds.height * 0.56,
    width: cellBounds.width * 0.56,
    height: cellBounds.height * 0.4,
  }
}
