export const SCANNER_FRAME_CHANNELS = ['red', 'green', 'blue', 'alpha'] as const
export type ScannerFrameChannel = (typeof SCANNER_FRAME_CHANNELS)[number]

export const SCANNER_CHEST_KINDS = [
  'small-stash',
  'small-wooden-box',
  'large-wooden-box',
  'unknown',
] as const
export type ScannerChestKind = (typeof SCANNER_CHEST_KINDS)[number]

// Chest kinds the scanner can act on: containers with a known game format
// and validated crop geometry. `unknown` lattices (any row count outside
// the 1/3/8 game catalog) are detected structurally but must never start
// OCR, because their cell contents and genetics layout are undefined.
export const SCANNER_SUPPORTED_CHEST_KINDS = [
  'small-stash',
  'small-wooden-box',
  'large-wooden-box',
] as const satisfies readonly ScannerChestKind[]
export type ScannerSupportedChestKind =
  (typeof SCANNER_SUPPORTED_CHEST_KINDS)[number]

export function isSupportedChestKind(
  kind: ScannerChestKind,
): kind is ScannerSupportedChestKind {
  return (
    SCANNER_SUPPORTED_CHEST_KINDS as readonly ScannerChestKind[]
  ).includes(kind)
}

export interface PixelFrame {
  readonly width: number
  readonly height: number
  readonly data: Uint8ClampedArray
}

export interface PixelRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface PixelPoint {
  readonly x: number
  readonly y: number
}

export interface GridBounds {
  readonly x0: number
  readonly x1: number
  readonly y0: number
  readonly y1: number
}

export interface BlueRegion {
  readonly bounds: PixelRect
  readonly center: PixelPoint
  readonly fill: number
  readonly area: number
}

export interface CellOccupancy {
  readonly occupied: boolean
  readonly fillRatio: number
  readonly edgeDensity: number
  readonly luminanceSpread: number
}

export interface DetectedGrid {
  readonly kind: ScannerChestKind
  readonly rows: number
  readonly cols: number
  readonly format: string
  readonly xLines: readonly number[]
  readonly yLines: readonly number[]
  readonly bounds: GridBounds
  readonly pitchX: number
  readonly pitchY: number
  readonly confidence: number
}

export interface DetectedCell {
  readonly row: number
  readonly col: number
  readonly bounds: PixelRect
  readonly occupancy: CellOccupancy
  readonly blue: BlueRegion
}

export interface ScanTextParse {
  readonly present: boolean
  readonly labelPresent: boolean
  readonly genes: string | null
  readonly quantity: number | null
}

export interface ScanReading {
  readonly genes: string | null
  readonly row: number | null
  readonly col: number | null
  readonly quantity?: number | null
}

export const SCAN_STABILITY_TICKS = 3 as const

export const SCANNER_SCAN_EVENT_TYPES = ['accepted', 'duplicate'] as const
export type ScannerScanEventType = (typeof SCANNER_SCAN_EVENT_TYPES)[number]

export interface AcceptedScan {
  readonly type: 'accepted'
  readonly key: string
  readonly reading: ScanReading
}

export interface DuplicateScan {
  readonly type: 'duplicate'
  readonly key: string
  readonly reading: ScanReading
}

export type ScanEvent = AcceptedScan | DuplicateScan

export interface ScanStabilityState {
  readonly pendingKey: string | null
  readonly pendingCount: number
  readonly acceptedKeys: ReadonlySet<string>
}

export function createPixelFrame(
  width: number,
  height: number,
  fill: readonly [number, number, number, number] = [0, 0, 0, 255],
): PixelFrame {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4
    data[offset] = fill[0]
    data[offset + 1] = fill[1]
    data[offset + 2] = fill[2]
    data[offset + 3] = fill[3]
  }
  return { width, height, data }
}

export function setFramePixel(
  frame: PixelFrame,
  x: number,
  y: number,
  rgba: readonly [number, number, number, number],
): void {
  if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return
  const offset = (Math.floor(y) * frame.width + Math.floor(x)) * 4
  frame.data[offset] = rgba[0]
  frame.data[offset + 1] = rgba[1]
  frame.data[offset + 2] = rgba[2]
  frame.data[offset + 3] = rgba[3]
}

export function fillFrameRect(
  frame: PixelFrame,
  rect: PixelRect,
  rgba: readonly [number, number, number, number],
): void {
  const x0 = Math.max(0, Math.floor(rect.x))
  const y0 = Math.max(0, Math.floor(rect.y))
  const x1 = Math.min(frame.width, Math.ceil(rect.x + rect.width))
  const y1 = Math.min(frame.height, Math.ceil(rect.y + rect.height))
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      setFramePixel(frame, x, y, rgba)
    }
  }
}
