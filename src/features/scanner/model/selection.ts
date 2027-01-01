import type {
  BlueRegion,
  CellOccupancy,
  DetectedCell,
  DetectedGrid,
  PixelFrame,
  PixelPoint,
  PixelRect,
} from './types'

export function isSelectionBlue(
  red: number,
  green: number,
  blue: number,
): boolean {
  return (
    red >= 10 &&
    red <= 90 &&
    green >= 45 &&
    green <= 165 &&
    blue >= 85 &&
    blue <= 220 &&
    blue > red * 1.65 &&
    blue > green * 1.08
  )
}

function pixelBlueAt(frame: PixelFrame, x: number, y: number): boolean {
  const offset = (y * frame.width + x) * 4
  return isSelectionBlue(
    frame.data[offset] ?? 0,
    frame.data[offset + 1] ?? 0,
    frame.data[offset + 2] ?? 0,
  )
}

export function detectBlueRegions(frame: PixelFrame): BlueRegion[] {
  if (frame.width <= 0 || frame.height <= 0) return []
  const step = Math.max(1, Math.round(frame.height / 540))
  const gridWidth = Math.ceil(frame.width / step)
  const gridHeight = Math.ceil(frame.height / step)
  const mask = new Uint8Array(gridWidth * gridHeight)

  for (let gy = 0; gy < gridHeight; gy += 1) {
    const y = Math.min(frame.height - 1, gy * step)
    for (let gx = 0; gx < gridWidth; gx += 1) {
      const x = Math.min(frame.width - 1, gx * step)
      if (pixelBlueAt(frame, x, y)) mask[gy * gridWidth + gx] = 1
    }
  }

  const seen = new Uint8Array(gridWidth * gridHeight)
  const queueX = new Int32Array(gridWidth * gridHeight)
  const queueY = new Int32Array(gridWidth * gridHeight)
  const regions: BlueRegion[] = []

  for (let startY = 0; startY < gridHeight; startY += 1) {
    for (let startX = 0; startX < gridWidth; startX += 1) {
      const startIndex = startY * gridWidth + startX
      if ((mask[startIndex] ?? 0) === 0 || (seen[startIndex] ?? 0) !== 0) {
        continue
      }
      let head = 0
      let tail = 0
      queueX[tail] = startX
      queueY[tail] = startY
      tail += 1
      seen[startIndex] = 1
      let area = 0
      let minX = startX
      let maxX = startX
      let minY = startY
      let maxY = startY

      while (head < tail) {
        const x = queueX[head] ?? 0
        const y = queueY[head] ?? 0
        head += 1
        area += 1
        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x)
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)

        const neighbours: readonly (readonly [number, number])[] = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]
        for (const [dx, dy] of neighbours) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= gridWidth || ny >= gridHeight) continue
          const index = ny * gridWidth + nx
          if ((mask[index] ?? 0) !== 0 && (seen[index] ?? 0) === 0) {
            seen[index] = 1
            queueX[tail] = nx
            queueY[tail] = ny
            tail += 1
          }
        }
      }

      const coarseWidth = maxX - minX + 1
      const coarseHeight = maxY - minY + 1
      const width = coarseWidth * step
      const height = coarseHeight * step
      const aspect = width / Math.max(1, height)
      const minimumSize = Math.max(5, frame.height * 0.014)
      if (
        width < minimumSize ||
        height < minimumSize ||
        aspect < 0.35 ||
        aspect > 2.2
      ) {
        continue
      }
      regions.push({
        bounds: {
          x: minX * step,
          y: minY * step,
          width,
          height,
        },
        center: {
          x: (minX + maxX + 1) * step * 0.5,
          y: (minY + maxY + 1) * step * 0.5,
        },
        fill: area / Math.max(1, coarseWidth * coarseHeight),
        area: area * step * step,
      })
    }
  }

  return regions.sort((a, b) => b.area - a.area)
}

function lineIndexBefore(lines: readonly number[], value: number): number {
  let count = 0
  for (const line of lines) {
    if (line < value) count += 1
  }
  return count
}

export function gridCellBounds(
  grid: DetectedGrid,
  row: number,
  col: number,
): PixelRect | null {
  if (row < 1 || col < 1 || row > grid.rows || col > grid.cols) return null
  const x0 = grid.xLines[col - 1]
  const x1 = grid.xLines[col]
  const y0 = grid.yLines[row - 1]
  const y1 = grid.yLines[row]
  if (
    x0 === undefined ||
    x1 === undefined ||
    y0 === undefined ||
    y1 === undefined
  ) {
    return null
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

export function locateGridCell(
  grid: DetectedGrid,
  point: PixelPoint,
): {
  readonly row: number
  readonly col: number
  readonly bounds: PixelRect
} | null {
  if (
    point.x <= grid.bounds.x0 ||
    point.x >= grid.bounds.x1 ||
    point.y <= grid.bounds.y0 ||
    point.y >= grid.bounds.y1
  ) {
    return null
  }
  const col = lineIndexBefore(grid.xLines, point.x)
  const row = lineIndexBefore(grid.yLines, point.y)
  if (col < 1 || col > grid.cols || row < 1 || row > grid.rows) return null
  const bounds = gridCellBounds(grid, row, col)
  if (bounds === null) return null
  return { row, col, bounds }
}

function luminance(frame: PixelFrame, x: number, y: number): number | null {
  const xx = Math.max(0, Math.min(frame.width - 1, Math.round(x)))
  const yy = Math.max(0, Math.min(frame.height - 1, Math.round(y)))
  const offset = (yy * frame.width + xx) * 4
  const red = frame.data[offset] ?? 0
  const green = frame.data[offset + 1] ?? 0
  const blue = frame.data[offset + 2] ?? 0
  if (isSelectionBlue(red, green, blue)) return null
  return (red + green + blue) / 3
}

export function estimateCellOccupancy(
  frame: PixelFrame,
  bounds: PixelRect,
): CellOccupancy {
  const insetX = Math.max(1, Math.floor(bounds.width * 0.12))
  const insetY = Math.max(1, Math.floor(bounds.height * 0.12))
  const x0 = Math.max(0, Math.floor(bounds.x + insetX))
  const y0 = Math.max(0, Math.floor(bounds.y + insetY))
  const x1 = Math.min(
    frame.width - 1,
    Math.ceil(bounds.x + bounds.width - insetX),
  )
  const y1 = Math.min(
    frame.height - 1,
    Math.ceil(bounds.y + bounds.height - insetY),
  )
  if (x1 <= x0 || y1 <= y0) {
    return {
      occupied: false,
      fillRatio: 0,
      edgeDensity: 0,
      luminanceSpread: 0,
    }
  }

  const step = Math.max(1, Math.floor(Math.min(x1 - x0, y1 - y0) / 24))
  const samples: number[] = []
  let sampleCount = 0
  let blueCount = 0
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      sampleCount += 1
      const value = luminance(frame, x, y)
      if (value === null) blueCount += 1
      else samples.push(value)
    }
  }
  if (sampleCount < 4) {
    return {
      occupied: false,
      fillRatio: 0,
      edgeDensity: 0,
      luminanceSpread: 0,
    }
  }

  const sorted = [...samples].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0
  const meanDeviation =
    samples.length === 0
      ? 0
      : samples.reduce((total, value) => total + Math.abs(value - median), 0) /
        samples.length
  const different = samples.filter(
    (value) => Math.abs(value - median) > 18,
  ).length
  const variedRatio = samples.length === 0 ? 0 : different / samples.length
  const blueCoverage = blueCount / sampleCount
  const nonBlueRatio = 1 - blueCoverage
  const fillRatio =
    blueCoverage > 0.25 ? Math.max(variedRatio, nonBlueRatio) : variedRatio

  let edgeCount = 0
  let edgePairs = 0
  for (let y = y0; y < y1; y += step) {
    for (let x = x0 + step; x < x1; x += step) {
      const current = luminance(frame, x, y)
      const previous = luminance(frame, x - step, y)
      if (current !== null && previous !== null) {
        if (Math.abs(current - previous) > 22) edgeCount += 1
        edgePairs += 1
      }
    }
  }
  const edgeDensity = edgePairs === 0 ? 0 : edgeCount / edgePairs
  const occupied = fillRatio > 0.1 || edgeDensity > 0.055 || meanDeviation > 14

  return {
    occupied,
    fillRatio,
    edgeDensity,
    luminanceSpread: meanDeviation,
  }
}

export function detectSelectedCell(
  frame: PixelFrame,
  grid: DetectedGrid,
): DetectedCell | null {
  for (const blue of detectBlueRegions(frame)) {
    const located = locateGridCell(grid, blue.center)
    if (located === null) continue
    return {
      row: located.row,
      col: located.col,
      bounds: located.bounds,
      occupancy: estimateCellOccupancy(frame, located.bounds),
      blue,
    }
  }
  return null
}
