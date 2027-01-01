import {
  scanFrameStructure,
  type DetectedGrid,
  type ScannerChestKind,
} from '../model'
import {
  SCANNER_CORPUS_GRID_KIND_LABELS,
  type ScannerCorpusGridCapture,
  type ScannerCorpusInventory,
  type ScannerCorpusLargeCapture,
} from './inventory'
import { decodePngPixelFrame } from './png'
import { addDeterministicNoise, resizePixelFrame } from './transforms'

export const SCANNER_CORPUS_BOUNDS_POSITION_TOLERANCE_PX = 8
export const SCANNER_CORPUS_BOUNDS_SIZE_TOLERANCE_PX = 12
export const SCANNER_CORPUS_MIN_GRID_CONFIDENCE = 0.4
export const SCANNER_CORPUS_NOISE_AMPLITUDES = [4, 8] as const
export const SCANNER_CORPUS_RESIZE_DIMENSIONS = [
  [1280, 720],
  [2560, 1440],
  [3840, 2160],
] as const

export type ScannerCorpusStructuralClass =
  | 'large-verified'
  | 'large-ocr-review'
  | 'grid-verified'
  | 'grid-negative'
  | 'resize-invariance'
  | 'noise-robustness'

export interface ScannerCorpusCheckResult {
  readonly className: ScannerCorpusStructuralClass
  readonly id: string
  readonly passed: boolean
  readonly details: string
}

function gridDescription(grid: DetectedGrid | null): string {
  if (grid === null) return 'no grid'
  return `${grid.kind} ${grid.format} confidence=${grid.confidence.toFixed(3)} bounds=${grid.bounds.x0},${grid.bounds.y0}-${grid.bounds.x1},${grid.bounds.y1}`
}

function evaluateLargeCapture(
  capture: ScannerCorpusLargeCapture,
  className: 'large-verified' | 'large-ocr-review',
): ScannerCorpusCheckResult {
  const frame = decodePngPixelFrame(capture.path)
  const structure = scanFrameStructure(frame)
  const grid = structure.grid
  const failures: string[] = []
  if (grid === null) failures.push('no grid detected')
  if (grid !== null) {
    if (grid.kind !== 'large-wooden-box') failures.push(`kind=${grid.kind}`)
    if (grid.rows !== 8 || grid.cols !== 6) {
      failures.push(`format=${grid.format}`)
    }
    if (grid.confidence < SCANNER_CORPUS_MIN_GRID_CONFIDENCE) {
      failures.push(`confidence=${grid.confidence.toFixed(3)}`)
    }
  }
  if (
    structure.selectedCell?.row !== capture.row ||
    structure.selectedCell.col !== capture.col
  ) {
    failures.push(
      `selected=${structure.selectedCell ? `r${structure.selectedCell.row}c${structure.selectedCell.col}` : 'none'}`,
    )
  }
  return {
    className,
    id: capture.fileName,
    passed: failures.length === 0,
    details:
      failures.length === 0
        ? gridDescription(grid)
        : `${failures.join('; ')}; ${gridDescription(grid)}`,
  }
}

function annotatedKind(
  grid: ScannerCorpusGridCapture,
): ScannerChestKind | null {
  const annotated = grid.annotation.grids[0]
  const entry = Object.entries(SCANNER_CORPUS_GRID_KIND_LABELS).find(
    ([, label]) => label === annotated?.kind,
  )
  return (entry?.[0] as ScannerChestKind | undefined) ?? null
}

export function evaluateGridCapture(
  capture: ScannerCorpusGridCapture,
): ScannerCorpusCheckResult {
  const frame = decodePngPixelFrame(capture.path)
  const annotated = capture.annotation.grids[0]
  const structure = scanFrameStructure(frame)
  const grid = structure.grid
  const failures: string[] = []
  if (annotated === undefined) {
    failures.push('annotation has no chest grid')
  } else {
    if (
      frame.width !== capture.annotation.capture.width ||
      frame.height !== capture.annotation.capture.height
    ) {
      failures.push(
        `capture dimensions ${frame.width}x${frame.height}, annotation ${capture.annotation.capture.width}x${capture.annotation.capture.height}`,
      )
    }
    const expectedKind = annotatedKind(capture)
    if (grid === null) failures.push('no grid detected')
    if (grid !== null) {
      if (grid.kind !== expectedKind) failures.push(`kind=${grid.kind}`)
      if (grid.rows !== annotated.rows || grid.cols !== annotated.cols) {
        failures.push(
          `format=${grid.format}, expected ${annotated.rows}x${annotated.cols}`,
        )
      }
      if (grid.confidence < SCANNER_CORPUS_MIN_GRID_CONFIDENCE) {
        failures.push(`confidence=${grid.confidence.toFixed(3)}`)
      }
      const width = grid.bounds.x1 - grid.bounds.x0
      const height = grid.bounds.y1 - grid.bounds.y0
      if (
        Math.abs(grid.bounds.x0 - annotated.x) >
          SCANNER_CORPUS_BOUNDS_POSITION_TOLERANCE_PX ||
        Math.abs(grid.bounds.y0 - annotated.y) >
          SCANNER_CORPUS_BOUNDS_POSITION_TOLERANCE_PX ||
        Math.abs(width - annotated.w) >
          SCANNER_CORPUS_BOUNDS_SIZE_TOLERANCE_PX ||
        Math.abs(height - annotated.h) > SCANNER_CORPUS_BOUNDS_SIZE_TOLERANCE_PX
      ) {
        failures.push(
          `bounds=${grid.bounds.x0},${grid.bounds.y0} ${width}x${height}, expected ${annotated.x},${annotated.y} ${annotated.w}x${annotated.h}`,
        )
      }
    }
    if (annotated.selectedCell === null) {
      if (structure.selectedCell !== null) {
        failures.push(
          `unexpected selected=r${structure.selectedCell.row}c${structure.selectedCell.col}`,
        )
      }
    } else if (
      structure.selectedCell?.row !== annotated.selectedCell.row ||
      structure.selectedCell.col !== annotated.selectedCell.col
    ) {
      failures.push(
        `selected=${structure.selectedCell ? `r${structure.selectedCell.row}c${structure.selectedCell.col}` : 'none'}, expected r${annotated.selectedCell.row}c${annotated.selectedCell.col}`,
      )
    }
  }
  return {
    className: 'grid-verified',
    id: capture.fileName,
    passed: failures.length === 0,
    details:
      failures.length === 0
        ? gridDescription(grid)
        : `${failures.join('; ')}; ${gridDescription(grid)}`,
  }
}

export function evaluateNegativeCapture(
  path: string,
  fileName: string,
): ScannerCorpusCheckResult {
  const frame = decodePngPixelFrame(path)
  const grid = scanFrameStructure(frame).grid
  // Strict interpretation: a negative capture must not produce lattice
  // structure at all. Any detected grid is a failure, including kind
  // `unknown`: unsupported kinds are structurally real lattice detections
  // and production scan-session behaviour must gate them out separately,
  // so passing them here would hide lattice false positives.
  return {
    className: 'grid-negative',
    id: fileName,
    passed: grid === null,
    details: gridDescription(grid),
  }
}

interface ResizeNoiseCase {
  readonly label: string
  readonly path: string
  readonly kind: ScannerChestKind
  readonly rows: number
  readonly cols: number
  readonly row: number
  readonly col: number
}

function representativeCases(
  inventory: ScannerCorpusInventory,
): ResizeNoiseCase[] {
  const cases: ResizeNoiseCase[] = []
  const large = inventory.largeVerified[0]
  if (large !== undefined) {
    cases.push({
      label: `large/${large.fileName}`,
      path: large.path,
      kind: 'large-wooden-box',
      rows: 8,
      cols: 6,
      row: large.row,
      col: large.col,
    })
  }
  for (const wanted of ['Small Wooden Box', 'Small Stash'] as const) {
    const capture = inventory.gridVerified.find(
      (candidate) =>
        candidate.annotation.grids[0]?.kind === wanted &&
        candidate.annotation.grids[0].selectedCell !== null,
    )
    const annotated = capture?.annotation.grids[0]
    const selected = annotated?.selectedCell
    if (capture !== undefined && annotated !== undefined && selected != null) {
      cases.push({
        label: `${wanted}/${capture.fileName}`,
        path: capture.path,
        kind: wanted === 'Small Stash' ? 'small-stash' : 'small-wooden-box',
        rows: annotated.rows,
        cols: annotated.cols,
        row: selected.row,
        col: selected.col,
      })
    }
  }
  return cases
}

function evaluateTransformedCase(
  testCase: ResizeNoiseCase,
  className: 'resize-invariance' | 'noise-robustness',
  variant: string,
  transform: (
    frame: ReturnType<typeof decodePngPixelFrame>,
  ) => ReturnType<typeof decodePngPixelFrame>,
): ScannerCorpusCheckResult {
  const frame = transform(decodePngPixelFrame(testCase.path))
  const structure = scanFrameStructure(frame)
  const grid = structure.grid
  const selectedMatches =
    structure.selectedCell?.row === testCase.row &&
    structure.selectedCell.col === testCase.col
  const passed =
    grid !== null &&
    grid.kind === testCase.kind &&
    grid.rows === testCase.rows &&
    grid.cols === testCase.cols &&
    grid.confidence >= SCANNER_CORPUS_MIN_GRID_CONFIDENCE &&
    selectedMatches
  return {
    className,
    id: `${testCase.label} @ ${variant}`,
    passed,
    details: `${gridDescription(grid)} selected=${structure.selectedCell ? `r${structure.selectedCell.row}c${structure.selectedCell.col}` : 'none'}, expected r${testCase.row}c${testCase.col}`,
  }
}

export function evaluateStructuralCorpus(
  inventory: ScannerCorpusInventory,
): ScannerCorpusCheckResult[] {
  const results: ScannerCorpusCheckResult[] = []
  for (const capture of inventory.largeVerified) {
    results.push(evaluateLargeCapture(capture, 'large-verified'))
  }
  for (const capture of inventory.largeOcrReview) {
    results.push(evaluateLargeCapture(capture, 'large-ocr-review'))
  }
  for (const capture of inventory.gridVerified) {
    results.push(evaluateGridCapture(capture))
  }
  for (const capture of inventory.gridNegative) {
    results.push(evaluateNegativeCapture(capture.path, capture.fileName))
  }
  for (const testCase of representativeCases(inventory)) {
    for (const [width, height] of SCANNER_CORPUS_RESIZE_DIMENSIONS) {
      results.push(
        evaluateTransformedCase(
          testCase,
          'resize-invariance',
          `${width}x${height}`,
          (frame) => resizePixelFrame(frame, width, height),
        ),
      )
    }
    for (const amplitude of SCANNER_CORPUS_NOISE_AMPLITUDES) {
      results.push(
        evaluateTransformedCase(
          testCase,
          'noise-robustness',
          `noise${amplitude}`,
          (frame) => addDeterministicNoise(frame, amplitude),
        ),
      )
    }
  }
  return results
}

export function summarizeCorpusChecks(
  results: readonly ScannerCorpusCheckResult[],
): Record<string, { total: number; passed: number; failed: number }> {
  const summary: Record<
    string,
    { total: number; passed: number; failed: number }
  > = {}
  for (const result of results) {
    const entry = summary[result.className] ?? {
      total: 0,
      passed: 0,
      failed: 0,
    }
    entry.total += 1
    if (result.passed) entry.passed += 1
    else entry.failed += 1
    summary[result.className] = entry
  }
  return summary
}

export function formatCorpusSummary(
  results: readonly ScannerCorpusCheckResult[],
): string {
  const summary = summarizeCorpusChecks(results)
  return Object.entries(summary)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(
      ([className, entry]) =>
        `${className}: ${entry.passed}/${entry.total} passed, ${entry.failed} failed`,
    )
    .join('\n')
}
