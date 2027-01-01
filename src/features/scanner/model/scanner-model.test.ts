import { describe, expect, it } from 'bun:test'
import {
  createPixelFrame,
  detectBlueRegions,
  detectChestGrid,
  detectSelectedCell,
  fillFrameRect,
  hasGeneticsLabel,
  initialScanStabilityState,
  observeScanReading,
  observeScanSequence,
  parseScanText,
  parseScannedGenes,
  parseScannedQuantity,
  scanFrameStructure,
  scanReadingKey,
  type PixelFrame,
  type ScanReading,
} from './index'

interface SyntheticGridOptions {
  readonly width: number
  readonly height: number
  readonly rows: number
  readonly cols: number
  readonly pitchX: number
  readonly pitchY?: number
  readonly x0?: number
  readonly y0?: number
  readonly contrast?: number
  readonly noise?: number
  readonly selected?: readonly [number, number]
  readonly occupied?: boolean
}

function deterministicNoise(x: number, y: number, amplitude: number): number {
  if (amplitude === 0) return 0
  let value = (x * 374761393 + y * 668265263) >>> 0
  value = Math.imul(value ^ (value >>> 13), 1274126177) >>> 0
  const fractional = ((value ^ (value >>> 16)) >>> 0) / 4294967295
  return Math.round((fractional * 2 - 1) * amplitude)
}

function makeSyntheticGrid(options: SyntheticGridOptions): {
  readonly frame: PixelFrame
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
  readonly pitchX: number
  readonly pitchY: number
} {
  const frame = createPixelFrame(
    options.width,
    options.height,
    [24, 25, 27, 255],
  )
  const pitchX = options.pitchX
  const pitchY = options.pitchY ?? options.pitchX
  const x0 = options.x0 ?? Math.round(options.width * 0.58)
  const y0 = options.y0 ?? Math.round(options.height * 0.16)
  const x1 = x0 + options.cols * pitchX
  const y1 = y0 + options.rows * pitchY
  const noise = options.noise ?? 0
  const contrast = options.contrast ?? 82

  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const delta = deterministicNoise(x, y, noise)
      fillFrameRect(frame, { x, y, width: 1, height: 1 }, [
        31 + delta,
        32 + delta,
        34 + delta,
        255,
      ])
    }
  }

  const line = Math.max(18, 34 + contrast)
  const lineWidth = Math.max(1, Math.round(Math.min(pitchX, pitchY) / 34))
  for (let col = 0; col <= options.cols; col += 1) {
    fillFrameRect(
      frame,
      {
        x: x0 + col * pitchX - Math.floor(lineWidth / 2),
        y: y0,
        width: lineWidth,
        height: y1 - y0 + 1,
      },
      [line, line + 5, line + 9, 255],
    )
  }
  for (let row = 0; row <= options.rows; row += 1) {
    fillFrameRect(
      frame,
      {
        x: x0,
        y: y0 + row * pitchY - Math.floor(lineWidth / 2),
        width: x1 - x0 + 1,
        height: lineWidth,
      },
      [line, line + 5, line + 9, 255],
    )
  }

  if (options.selected !== undefined) {
    const [row, col] = options.selected
    const cellX = x0 + (col - 1) * pitchX
    const cellY = y0 + (row - 1) * pitchY
    fillFrameRect(
      frame,
      {
        x: cellX + 3,
        y: cellY + 3,
        width: pitchX - 6,
        height: pitchY - 6,
      },
      [28, 91, 158, 255],
    )
    if (options.occupied === true) {
      fillFrameRect(
        frame,
        {
          x: cellX + pitchX * 0.25,
          y: cellY + pitchY * 0.22,
          width: pitchX * 0.5,
          height: pitchY * 0.48,
        },
        [148, 91, 37, 255],
      )
    }
  }

  return { frame, x0, y0, x1, y1, pitchX, pitchY }
}

interface RawLatticeOptions {
  readonly width: number
  readonly height: number
  readonly rows: number
  readonly cols: number
  readonly pitch: number
  readonly x0: number
  readonly y0: number
  readonly verticals: boolean
  readonly horizontals: boolean
  // Real Rust inventory lines are dark valleys on a lighter panel, unlike
  // the bright ideal lines of makeSyntheticGrid.
  readonly darkLines?: boolean
  readonly blueCell?: readonly [number, number]
  readonly blueFill?: boolean
}

function makeRawLattice(options: RawLatticeOptions): PixelFrame {
  const frame = createPixelFrame(
    options.width,
    options.height,
    [70, 68, 64, 255],
  )
  const x1 = options.x0 + options.cols * options.pitch
  const y1 = options.y0 + options.rows * options.pitch
  const line: readonly [number, number, number, number] =
    options.darkLines === true ? [22, 21, 20, 255] : [150, 152, 158, 255]
  if (options.verticals) {
    for (let col = 0; col <= options.cols; col += 1) {
      fillFrameRect(
        frame,
        {
          x: options.x0 + col * options.pitch - 1,
          y: options.y0,
          width: 2,
          height: y1 - options.y0 + 1,
        },
        line,
      )
    }
  }
  if (options.horizontals) {
    for (let row = 0; row <= options.rows; row += 1) {
      fillFrameRect(
        frame,
        {
          x: options.x0,
          y: options.y0 + row * options.pitch - 1,
          width: x1 - options.x0 + 1,
          height: 2,
        },
        line,
      )
    }
  }
  if (options.blueCell !== undefined) {
    const [row, col] = options.blueCell
    fillFrameRect(
      frame,
      {
        x: options.x0 + (col - 1) * options.pitch + 3,
        y: options.y0 + (row - 1) * options.pitch + 3,
        width: options.pitch - 6,
        height: options.pitch - 6,
      },
      [28, 91, 158, 255],
    )
  }
  return frame
}

describe('OCR text parsers', () => {
  it('parses exact, noisy, separated and labelled gene text', () => {
    expect(parseScannedGenes('GGGYYY')).toBe('GGGYYY')
    expect(parseScannedGenes('Genetics GGGYYY')).toBe('GGGYYY')
    expect(parseScannedGenes('genetics: G-G-G-Y-Y-Y')).toBe('GGGYYY')
    expect(parseScannedGenes('Genetics   G G Y H W X')).toBe('GGYHWX')
    expect(parseScannedGenes('badge noise: G!G@G#Y$Y%Y')).toBe('GGGYYY')
  })

  it('rejects ambiguous overlong gene readings instead of truncating them', () => {
    expect(parseScannedGenes('GGGYY')).toBeNull()
    expect(parseScannedGenes('Genetics GGGYY')).toBeNull()
    expect(parseScannedGenes('no plant here')).toBeNull()
    expect(parseScannedGenes('Genetics GGGYYYX')).toBeNull()
    expect(parseScannedGenes('HHHHHHGGG')).toBeNull()
    expect(parseScannedGenes('HHHHHH GGG')).toBeNull()
    expect(parseScannedGenes('G-G-G-Y-Y-Y-X')).toBeNull()
  })

  it('extracts a clearly delimited six-gene sequence from surrounding noise', () => {
    expect(parseScannedGenes('noise [G-G-G-Y-Y-Y] trailing')).toBe('GGGYYY')
    expect(parseScannedGenes('badge noise: G!G@G#Y$Y%Y')).toBe('GGGYYY')
    expect(parseScannedGenes('nearby text GGGYYY trailing words')).toBe(
      'GGGYYY',
    )
  })

  it('strips exact and missing-space genetics labels without eating genes', () => {
    expect(hasGeneticsLabel('GENETIC')).toBe(true)
    expect(hasGeneticsLabel('GENETICS')).toBe(true)
    expect(hasGeneticsLabel('gEnEtIcS')).toBe(true)
    expect(hasGeneticsLabel('GENETICSOTHER')).toBe(false)
    expect(parseScannedGenes('GENETICGGGYYY')).toBe('GGGYYY')
    expect(parseScannedGenes('GENETICSGGGYYY')).toBe('GGGYYY')
    expect(parseScannedGenes('gEnEtIcSgGgYyY')).toBe('GGGYYY')
    expect(parseScannedGenes('GENETICS: G-G-G-Y-Y-Y')).toBe('GGGYYY')
  })

  it('uses x-prefixed quantities up to the Rust stack maximum and conservative bare quantities', () => {
    expect(parseScannedQuantity('x1')).toBe(1)
    expect(parseScannedQuantity('X 2')).toBe(2)
    expect(parseScannedQuantity('x10+')).toBe(10)
    expect(parseScannedQuantity('x999')).toBe(999)
    expect(parseScannedQuantity('x1000')).toBe(1000)
    expect(parseScannedQuantity('x1001')).toBeNull()
    expect(parseScannedQuantity('x0')).toBeNull()
    expect(parseScannedQuantity('quantity 7')).toBe(7)
    expect(parseScannedQuantity('12')).toBe(12)
    expect(parseScannedQuantity('99')).toBe(99)
    expect(parseScannedQuantity('100')).toBeNull()
    expect(parseScannedQuantity('empty')).toBeNull()
    expect(parseScannedQuantity('123')).toBeNull()
  })

  it('combines label presence, genes and quantity semantics', () => {
    expect(parseScanText('Genetics GGGYYY', 'x2')).toEqual({
      present: true,
      labelPresent: true,
      genes: 'GGGYYY',
      quantity: 2,
    })
    expect(parseScanText('Genetics')).toEqual({
      present: true,
      labelPresent: true,
      genes: null,
      quantity: null,
    })
    expect(parseScanText('GGGYYY').present).toBe(true)
    expect(parseScanText('nothing visible').present).toBe(false)
  })
})

describe('chest lattice detection', () => {
  const cases = [
    { width: 1280, height: 720, rows: 3, cols: 6, pitchX: 42 },
    { width: 1920, height: 1080, rows: 8, cols: 6, pitchX: 58 },
    // 7 columns exceeds the game container cap, so this case opts out of
    // the default maxCols=6 limit explicitly.
    { width: 2560, height: 1440, rows: 4, cols: 7, pitchX: 78, maxCols: 7 },
    { width: 1600, height: 1000, rows: 5, cols: 5, pitchX: 52, pitchY: 58 },
  ] as const

  it('detects synthetic grids at multiple pitches, scales and aspect ratios', () => {
    for (const testCase of cases) {
      const synthetic = makeSyntheticGrid(testCase)
      const grid = detectChestGrid(
        synthetic.frame,
        'maxCols' in testCase ? { maxCols: testCase.maxCols } : {},
      )
      expect(grid, `${testCase.width}x${testCase.height}`).not.toBeNull()
      expect(grid?.rows).toBe(testCase.rows)
      expect(grid?.cols).toBe(testCase.cols)
      expect(grid?.format).toBe(`${testCase.rows}x${testCase.cols}`)
      expect(
        Math.abs((grid?.pitchX ?? 0) - synthetic.pitchX),
      ).toBeLessThanOrEqual(2)
      expect(
        Math.abs((grid?.pitchY ?? 0) - synthetic.pitchY),
      ).toBeLessThanOrEqual(2)
      expect(
        Math.abs((grid?.bounds.x0 ?? 0) - synthetic.x0),
      ).toBeLessThanOrEqual(3)
      expect(
        Math.abs((grid?.bounds.y0 ?? 0) - synthetic.y0),
      ).toBeLessThanOrEqual(3)
      expect(grid?.confidence ?? 0).toBeGreaterThan(0.8)
    }
  })

  it('tolerates low contrast and moderate deterministic pixel noise', () => {
    const synthetic = makeSyntheticGrid({
      width: 1280,
      height: 720,
      rows: 3,
      cols: 6,
      pitchX: 44,
      contrast: 30,
      noise: 10,
    })
    const grid = detectChestGrid(synthetic.frame)
    expect(grid).not.toBeNull()
    expect(grid?.rows).toBe(3)
    expect(grid?.cols).toBe(6)
  })

  it('returns null for frames without a regular grid', () => {
    expect(
      detectChestGrid(createPixelFrame(1280, 720, [30, 30, 32, 255])),
    ).toBeNull()

    const noisy = createPixelFrame(1280, 720, [30, 30, 32, 255])
    for (let y = 0; y < noisy.height; y += 1) {
      for (let x = 0; x < noisy.width; x += 1) {
        const delta = deterministicNoise(x, y, 18)
        fillFrameRect(noisy, { x, y, width: 1, height: 1 }, [
          30 + delta,
          30 + delta,
          32 + delta,
          255,
        ])
      }
    }
    expect(detectChestGrid(noisy)).toBeNull()
  })
})

describe('lattice negative-space rejection', () => {
  const base = {
    width: 960,
    height: 540,
    rows: 3,
    cols: 6,
    pitch: 42,
    x0: 565,
    y0: 90,
  } as const

  it('rejects vertical-only structure instead of fabricating horizontal lines', () => {
    // Regression: the detector used to synthesize evenly spaced horizontal
    // positions from vertical-line support when horizontal fitting failed,
    // manufacturing a 3x6 grid (confidence ~0.015) out of nothing.
    const frame = makeRawLattice({
      ...base,
      verticals: true,
      horizontals: false,
    })
    expect(detectChestGrid(frame)).toBeNull()
    expect(scanFrameStructure(frame).grid).toBeNull()
  })

  it('rejects vertical lines plus a bare blue selection with no horizontal lattice lines', () => {
    // The selection is itself a rectangle: its hard top/bottom edges must
    // not masquerade as horizontal lattice lines.
    const frame = makeRawLattice({
      ...base,
      verticals: true,
      horizontals: false,
      blueCell: [2, 3],
    })
    expect(detectChestGrid(frame)).toBeNull()
  })

  it('rejects blue rectangle edge patterns with no real lattice lines', () => {
    const frame = createPixelFrame(960, 540, [70, 68, 64, 255])
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 6; col += 1) {
        fillFrameRect(
          frame,
          {
            x: 565 + col * 42 + 3,
            y: 90 + row * 42 + 3,
            width: 36,
            height: 36,
          },
          [28, 91, 158, 255],
        )
      }
    }
    expect(detectChestGrid(frame)).toBeNull()
  })

  it('still detects real-style dark valley lines on a lighter panel', () => {
    const frame = makeRawLattice({
      ...base,
      verticals: true,
      horizontals: true,
      darkLines: true,
      blueCell: [1, 1],
    })
    const grid = detectChestGrid(frame)
    expect(grid).not.toBeNull()
    expect(grid?.rows).toBe(3)
    expect(grid?.cols).toBe(6)
    expect(grid?.confidence ?? 0).toBeGreaterThan(0.5)
  })
})

// Regression probes for the partial/staggered periodic-edge false-positive
// class: item or content rectangle edges are periodic at the cell pitch,
// and the aggregate continuity measurement used to accept them as lattice
// lines because different fitted lines compensated for each other at any
// scanline. Per-line evidence validation must reject any lattice whose
// individual lines do not persist across the grid span, while real
// continuous lines (and blue-occluded neutral interruptions) still pass.
// Geometry mirrors the independent review reproduction at 1920x1080.
describe('lattice partial and staggered edge rejection', () => {
  const probeW = 1920
  const probeH = 1080
  const probeX0 = 1257
  const probeY0 = 823
  const probePitch = 92
  const probeCols = 6
  const probeX1 = probeX0 + probeCols * probePitch
  const darkLine = [22, 21, 20, 255] as const
  const panel = [70, 68, 64, 255] as const
  const blue = [28, 91, 158, 255] as const

  function probeBase(): PixelFrame {
    return createPixelFrame(probeW, probeH, panel)
  }
  function probeVline(
    frame: PixelFrame,
    x: number,
    y0: number,
    y1: number,
  ): void {
    fillFrameRect(
      frame,
      { x: x - 1, y: y0, width: 2, height: y1 - y0 + 1 },
      darkLine,
    )
  }
  function probeHline(
    frame: PixelFrame,
    x0: number,
    x1: number,
    y: number,
  ): void {
    fillFrameRect(
      frame,
      { x: x0, y: y - 1, width: x1 - x0 + 1, height: 2 },
      darkLine,
    )
  }
  function probeVerticals(frame: PixelFrame, rows = 1, y0 = probeY0): void {
    for (let col = 0; col <= probeCols; col += 1) {
      probeVline(frame, probeX0 + col * probePitch, y0, y0 + rows * probePitch)
    }
  }
  function probeHorizontals(frame: PixelFrame, rows = 1, y0 = probeY0): void {
    for (let row = 0; row <= rows; row += 1) {
      probeHline(frame, probeX0, probeX1, y0 + row * probePitch)
    }
  }
  function probeSelection(
    frame: PixelFrame,
    col = 6,
    row = 1,
    y0 = probeY0,
  ): void {
    fillFrameRect(
      frame,
      {
        x: probeX0 + (col - 1) * probePitch + 3,
        y: y0 + (row - 1) * probePitch + 3,
        width: probePitch - 6,
        height: probePitch - 6,
      },
      blue,
    )
  }

  it('still detects a positive tiny one-row full lattice', () => {
    const frame = probeBase()
    probeVerticals(frame)
    probeHorizontals(frame)
    probeSelection(frame)
    const grid = detectChestGrid(frame)
    expect(grid).not.toBeNull()
    expect(grid?.kind).toBe('small-stash')
    expect(grid?.format).toBe('1x6')
  })

  it('rejects first-cell-only horizontal segments with full verticals', () => {
    const frame = probeBase()
    probeVerticals(frame)
    probeHline(frame, probeX0, probeX0 + probePitch, probeY0)
    probeHline(frame, probeX0, probeX0 + probePitch, probeY0 + probePitch)
    probeSelection(frame)
    expect(detectChestGrid(frame)).toBeNull()
  })

  it('rejects selected-cell-only horizontal segments with full verticals', () => {
    const frame = probeBase()
    probeVerticals(frame)
    const segmentX = probeX0 + 5 * probePitch
    probeHline(frame, segmentX, segmentX + probePitch, probeY0)
    probeHline(frame, segmentX, segmentX + probePitch, probeY0 + probePitch)
    probeSelection(frame)
    expect(detectChestGrid(frame)).toBeNull()
  })

  it('rejects staggered alternating one-cell horizontal item edges', () => {
    const frame = probeBase()
    probeVerticals(frame)
    for (let col = 0; col < probeCols; col += 1) {
      const x = probeX0 + col * probePitch + 10
      if (col % 2 === 0) {
        probeHline(frame, x, x + probePitch - 20, probeY0)
      } else {
        probeHline(frame, x, x + probePitch - 20, probeY0 + probePitch)
      }
    }
    probeSelection(frame)
    expect(detectChestGrid(frame)).toBeNull()
  })

  it('rejects full-width alternating-row one-cell horizontal edges', () => {
    // Even when fragments span complete cell widths, no individual line
    // persists across the grid: per-line coverage and gap limits must
    // reject what the aggregate measurement cannot.
    const frame = probeBase()
    probeVerticals(frame)
    for (let col = 0; col < probeCols; col += 1) {
      const x0 = probeX0 + col * probePitch
      if (col % 2 === 0) {
        probeHline(frame, x0, x0 + probePitch, probeY0)
      } else {
        probeHline(frame, x0, x0 + probePitch, probeY0 + probePitch)
      }
    }
    probeSelection(frame)
    expect(detectChestGrid(frame)).toBeNull()
  })

  it('rejects periodic non-blue rectangle edges with full verticals', () => {
    const frame = probeBase()
    probeVerticals(frame)
    for (let col = 0; col < probeCols; col += 1) {
      fillFrameRect(
        frame,
        {
          x: probeX0 + col * probePitch + 12,
          y: probeY0 + 12,
          width: probePitch - 24,
          height: probePitch - 24,
        },
        [115, 91, 55, 255],
      )
    }
    probeSelection(frame)
    expect(detectChestGrid(frame)).toBeNull()
  })

  it('rejects staggered one-cell vertical item edges with full horizontals', () => {
    // Vertical analog: alternating one-cell-tall fragments must not chain
    // into lattice lines either.
    const rows = 3
    const y0 = 637
    const frame = probeBase()
    probeHorizontals(frame, rows, y0)
    for (let col = 0; col <= probeCols; col += 1) {
      for (let row = 0; row < rows; row += 1) {
        if ((col + row) % 2 === 0) {
          probeVline(
            frame,
            probeX0 + col * probePitch,
            y0 + row * probePitch + 10,
            y0 + (row + 1) * probePitch - 10,
          )
        }
      }
    }
    probeSelection(frame, 6, 1, y0)
    expect(detectChestGrid(frame)).toBeNull()
  })

  it('still detects a positive three-row full lattice', () => {
    const y0 = 637
    const frame = probeBase()
    probeVerticals(frame, 3, y0)
    probeHorizontals(frame, 3, y0)
    probeSelection(frame, 6, 1, y0)
    const grid = detectChestGrid(frame)
    expect(grid).not.toBeNull()
    expect(grid?.kind).toBe('small-wooden-box')
    expect(grid?.format).toBe('3x6')
  })
})

describe('blue selection and cell occupancy', () => {
  it('maps the blue slot to multiple row and column positions', () => {
    const positions = [
      [1, 1],
      [2, 4],
      [3, 6],
    ] as const
    for (const [row, col] of positions) {
      const synthetic = makeSyntheticGrid({
        width: 1280,
        height: 720,
        rows: 3,
        cols: 6,
        pitchX: 44,
        selected: [row, col],
        occupied: true,
      })
      const grid = detectChestGrid(synthetic.frame)
      expect(grid).not.toBeNull()
      if (grid === null) continue
      const cell = detectSelectedCell(synthetic.frame, grid)
      expect(cell).not.toBeNull()
      expect(cell?.row).toBe(row)
      expect(cell?.col).toBe(col)
      const structure = scanFrameStructure(synthetic.frame)
      expect(structure.selectedCell?.row).toBe(row)
      expect(structure.selectedCell?.col).toBe(col)
    }
  })

  it('skips a larger blue distractor outside the grid and keeps scanning', () => {
    const synthetic = makeSyntheticGrid({
      width: 1280,
      height: 720,
      rows: 3,
      cols: 6,
      pitchX: 44,
      selected: [2, 3],
      occupied: true,
    })
    fillFrameRect(
      synthetic.frame,
      { x: 80, y: 260, width: 96, height: 90 },
      [30, 95, 165, 255],
    )
    const grid = detectChestGrid(synthetic.frame)
    expect(grid).not.toBeNull()
    if (grid === null) return

    const regions = detectBlueRegions(synthetic.frame)
    expect(regions.length).toBeGreaterThanOrEqual(2)
    expect(regions[0]?.bounds.x).toBe(80)
    const cell = detectSelectedCell(synthetic.frame, grid)
    expect(cell?.row).toBe(2)
    expect(cell?.col).toBe(3)
    expect(cell?.blue.center.x ?? 0).toBeGreaterThan(grid.bounds.x0)
  })

  it('distinguishes occupied and empty cells with the occupancy heuristic', () => {
    const base = {
      width: 1280,
      height: 720,
      rows: 3,
      cols: 6,
      pitchX: 44,
      selected: [2, 3] as const,
    }
    const emptySynthetic = makeSyntheticGrid({ ...base, occupied: false })
    const occupiedSynthetic = makeSyntheticGrid({ ...base, occupied: true })
    const emptyGrid = detectChestGrid(emptySynthetic.frame)
    const occupiedGrid = detectChestGrid(occupiedSynthetic.frame)
    expect(emptyGrid).not.toBeNull()
    expect(occupiedGrid).not.toBeNull()
    if (emptyGrid === null || occupiedGrid === null) return

    const empty = detectSelectedCell(emptySynthetic.frame, emptyGrid)
    const occupied = detectSelectedCell(occupiedSynthetic.frame, occupiedGrid)
    expect(empty?.occupancy.occupied).toBe(false)
    expect(occupied?.occupancy.occupied).toBe(true)
    expect(occupied?.occupancy.fillRatio ?? 0).toBeGreaterThan(
      empty?.occupancy.fillRatio ?? 1,
    )
  })

  it('detects blue components without requiring a lattice', () => {
    const frame = createPixelFrame(320, 240, [20, 20, 20, 255])
    fillFrameRect(
      frame,
      { x: 100, y: 80, width: 28, height: 24 },
      [30, 95, 165, 255],
    )
    const regions = detectBlueRegions(frame)
    expect(regions.length).toBe(1)
    expect(regions[0]?.center.x).toBeCloseTo(114, 0)
    expect(regions[0]?.center.y).toBeCloseTo(92, 0)
  })
})

describe('scan stability state machine', () => {
  const reading = (overrides: Partial<ScanReading> = {}): ScanReading => ({
    genes: 'GGGYYY',
    row: 2,
    col: 3,
    quantity: 1,
    ...overrides,
  })

  it('builds keys from genes and one-based row/column', () => {
    expect(scanReadingKey(reading())).toBe('GGGYYY@2,3')
    expect(scanReadingKey(reading({ row: null }))).toBeNull()
    expect(scanReadingKey(reading({ genes: 'GGG' }))).toBeNull()
  })

  it('accepts exactly once after three consecutive stable observations', () => {
    let state = initialScanStabilityState()
    const first = observeScanReading(state, reading())
    expect(first.event).toBeNull()
    state = first.state
    const second = observeScanReading(state, reading())
    expect(second.event).toBeNull()
    state = second.state
    const third = observeScanReading(state, reading())
    expect(third.event?.type).toBe('accepted')
    expect(third.event?.key).toBe('GGGYYY@2,3')
    state = third.state
    const fourth = observeScanReading(state, reading())
    expect(fourth.event).toBeNull()
  })

  it('resets pending observations on blanks', () => {
    let state = initialScanStabilityState()
    state = observeScanReading(state, reading()).state
    state = observeScanReading(state, reading()).state
    state = observeScanReading(state, null).state
    expect(state.pendingCount).toBe(0)
    state = observeScanReading(state, reading()).state
    expect(state.pendingCount).toBe(1)
    expect(observeScanReading(state, reading()).event).toBeNull()
  })

  it('does not emit unstable or invalid changing readings', () => {
    const sequence = observeScanSequence([
      reading(),
      reading({ genes: 'GGYYYY' }),
      reading(),
      null,
      reading({ genes: 'invalid' }),
      reading(),
      reading(),
    ])
    expect(sequence.events).toHaveLength(0)
  })

  it('surfaces repeat sightings of an accepted key as duplicates', () => {
    const sequence = observeScanSequence([
      reading(),
      reading(),
      reading(),
      null,
      reading(),
      reading(),
      reading(),
    ])
    expect(sequence.events.map((event) => event.type)).toEqual([
      'accepted',
      'duplicate',
    ])
  })

  it('emits a duplicate only once per continuous sighting', () => {
    const sequence = observeScanSequence([
      reading(),
      reading(),
      reading(),
      null,
      reading(),
      reading(),
      reading(),
      reading(),
      reading(),
    ])
    expect(sequence.events).toHaveLength(2)
  })

  it('accepts the same genes in a different cell as a different key', () => {
    const sequence = observeScanSequence([
      reading(),
      reading(),
      reading(),
      null,
      reading({ row: 3 }),
      reading({ row: 3 }),
      reading({ row: 3 }),
    ])
    expect(sequence.events.map((event) => event.key)).toEqual([
      'GGGYYY@2,3',
      'GGGYYY@3,3',
    ])
  })
})
