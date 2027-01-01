import { detectChestGrid, type GridDetectionOptions } from './lattice'
import { detectSelectedCell } from './selection'
import type { DetectedCell, DetectedGrid, PixelFrame } from './types'

export interface FrameStructure {
  readonly grid: DetectedGrid | null
  readonly selectedCell: DetectedCell | null
}

export function scanFrameStructure(
  frame: PixelFrame,
  options: GridDetectionOptions = {},
): FrameStructure {
  const grid = detectChestGrid(frame, options)
  return {
    grid,
    selectedCell: grid === null ? null : detectSelectedCell(frame, grid),
  }
}
