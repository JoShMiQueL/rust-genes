import type { PixelRect } from '../model'

export interface TextRegion {
  readonly rect: PixelRect
  readonly confidence: number
  readonly pixelCount: number
}

export interface TextRegionExtractionOptions {
  readonly threshold?: number
  readonly dilationRadius?: number
  readonly sourceMargin?: number
  readonly maxRegions?: number
}

interface ComponentBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
  pixels: number
  probabilitySum: number
}

export function extractTextRegions(
  probabilities: ArrayLike<number>,
  mapWidth: number,
  mapHeight: number,
  sourceWidth: number,
  sourceHeight: number,
  options: TextRegionExtractionOptions = {},
): TextRegion[] {
  if (probabilities.length < mapWidth * mapHeight) {
    throw new Error(
      'Detector probability data is shorter than its map dimensions.',
    )
  }
  const threshold = options.threshold ?? 0.3
  const radius = options.dilationRadius ?? 2
  const margin = options.sourceMargin ?? 4
  const maxRegions = options.maxRegions ?? 8
  const foreground = thresholdMap(probabilities, mapWidth, mapHeight, threshold)
  const dilated = dilateMap(foreground, mapWidth, mapHeight, radius)
  const components = connectedComponents(
    dilated,
    probabilities,
    mapWidth,
    mapHeight,
    threshold,
  )
  const merged = mergeLineComponents(components, mapWidth, mapHeight)
  const scaleX = sourceWidth / mapWidth
  const scaleY = sourceHeight / mapHeight

  const regions: TextRegion[] = merged
    .map((component) => {
      const x = Math.max(0, Math.floor(component.minX * scaleX - margin))
      const y = Math.max(0, Math.floor(component.minY * scaleY - margin))
      const right = Math.min(
        sourceWidth,
        Math.ceil((component.maxX + 1) * scaleX + margin),
      )
      const bottom = Math.min(
        sourceHeight,
        Math.ceil((component.maxY + 1) * scaleY + margin),
      )
      return {
        rect: {
          x,
          y,
          width: Math.max(0, right - x),
          height: Math.max(0, bottom - y),
        },
        confidence:
          component.pixels === 0
            ? 0
            : component.probabilitySum / component.pixels,
        pixelCount: component.pixels,
      }
    })
    .filter(
      (region) =>
        region.rect.width >= 3 &&
        region.rect.height >= 3 &&
        region.pixelCount >= 3,
    )

  const centerY = (region: TextRegion): number =>
    region.rect.y + region.rect.height / 2
  const verticallySorted = [...regions].sort(
    (left, right) => centerY(left) - centerY(right),
  )
  const lines: TextRegion[][] = []
  for (const region of verticallySorted) {
    const line = lines.find((candidate) =>
      candidate.some((existing) => {
        const overlap =
          Math.min(
            existing.rect.y + existing.rect.height,
            region.rect.y + region.rect.height,
          ) - Math.max(existing.rect.y, region.rect.y)
        const shorterHeight = Math.max(
          1,
          Math.min(existing.rect.height, region.rect.height),
        )
        return (
          overlap / shorterHeight >= 0.25 ||
          Math.abs(centerY(existing) - centerY(region)) <= shorterHeight * 0.75
        )
      }),
    )
    if (line === undefined) lines.push([region])
    else line.push(region)
  }
  return lines
    .flatMap((line) =>
      [...line].sort((left, right) => left.rect.x - right.rect.x),
    )
    .slice(0, maxRegions)
}

function thresholdMap(
  probabilities: ArrayLike<number>,
  width: number,
  height: number,
  threshold: number,
): Uint8Array {
  const output = new Uint8Array(width * height)
  for (let index = 0; index < output.length; index += 1) {
    output[index] = (probabilities[index] ?? 0) > threshold ? 1 : 0
  }
  return output
}

function dilateMap(
  input: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  if (radius <= 0) return input.slice()
  const output = new Uint8Array(input.length)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (input[y * width + x] !== 1) continue
      for (let dy = -radius; dy <= radius; dy += 1) {
        const targetY = y + dy
        if (targetY < 0 || targetY >= height) continue
        for (let dx = -radius; dx <= radius; dx += 1) {
          const targetX = x + dx
          if (targetX < 0 || targetX >= width) continue
          output[targetY * width + targetX] = 1
        }
      }
    }
  }
  return output
}

function connectedComponents(
  dilated: Uint8Array,
  probabilities: ArrayLike<number>,
  width: number,
  height: number,
  threshold: number,
): ComponentBox[] {
  const visited = new Uint8Array(dilated.length)
  const components: ComponentBox[] = []
  const stack: number[] = []
  for (let start = 0; start < dilated.length; start += 1) {
    if (dilated[start] !== 1 || visited[start] === 1) continue
    const component: ComponentBox = {
      minX: width,
      minY: height,
      maxX: 0,
      maxY: 0,
      pixels: 0,
      probabilitySum: 0,
    }
    visited[start] = 1
    stack.push(start)
    while (stack.length > 0) {
      const index = stack.pop()
      if (index === undefined) break
      const x = index % width
      const y = Math.floor(index / width)
      component.minX = Math.min(component.minX, x)
      component.minY = Math.min(component.minY, y)
      component.maxX = Math.max(component.maxX, x)
      component.maxY = Math.max(component.maxY, y)
      if ((probabilities[index] ?? 0) > threshold) {
        component.pixels += 1
        component.probabilitySum += probabilities[index] ?? 0
      }
      for (let dy = -1; dy <= 1; dy += 1) {
        const nextY = y + dy
        if (nextY < 0 || nextY >= height) continue
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue
          const nextX = x + dx
          if (nextX < 0 || nextX >= width) continue
          const next = nextY * width + nextX
          if (dilated[next] === 1 && visited[next] === 0) {
            visited[next] = 1
            stack.push(next)
          }
        }
      }
    }
    if (component.pixels > 0) components.push(component)
  }
  return components
}

function mergeLineComponents(
  components: readonly ComponentBox[],
  width: number,
  height: number,
): ComponentBox[] {
  const sorted = [...components].sort((left, right) => {
    const vertical = left.minY - right.minY
    return vertical === 0 ? left.minX - right.minX : vertical
  })
  const merged: ComponentBox[] = []
  for (const component of sorted) {
    const target = merged.find((candidate) =>
      shouldMergeLineComponents(candidate, component, width, height),
    )
    if (target === undefined) {
      merged.push({ ...component })
    } else {
      mergeComponentInto(target, component)
    }
  }
  return merged
}

function shouldMergeLineComponents(
  left: ComponentBox,
  right: ComponentBox,
  width: number,
  height: number,
): boolean {
  const overlapStart = Math.max(left.minY, right.minY)
  const overlapEnd = Math.min(left.maxY, right.maxY)
  const overlap = Math.max(0, overlapEnd - overlapStart + 1)
  const shorterHeight = Math.max(
    1,
    Math.min(left.maxY - left.minY + 1, right.maxY - right.minY + 1),
  )
  if (overlap / shorterHeight < 0.35) return false
  const horizontalGap =
    right.minX > left.maxX
      ? right.minX - left.maxX - 1
      : left.minX > right.maxX
        ? left.minX - right.maxX - 1
        : 0
  const scaleGap = Math.max(width, height) * 0.025
  const lineGap = Math.max(
    scaleGap,
    ((left.maxY - left.minY + 1 + right.maxY - right.minY + 1) / 2) * 1.5,
  )
  return horizontalGap <= lineGap
}

function mergeComponentInto(target: ComponentBox, source: ComponentBox): void {
  target.minX = Math.min(target.minX, source.minX)
  target.minY = Math.min(target.minY, source.minY)
  target.maxX = Math.max(target.maxX, source.maxX)
  target.maxY = Math.max(target.maxY, source.maxY)
  target.pixels += source.pixels
  target.probabilitySum += source.probabilitySum
}
