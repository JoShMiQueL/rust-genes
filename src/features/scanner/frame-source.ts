import { createPixelFrame, fillFrameRect, type PixelFrame } from './model'

export const SCANNER_SOURCE_KINDS = ['display', 'upload', 'simulation'] as const
export type ScannerSourceKind = (typeof SCANNER_SOURCE_KINDS)[number]

export interface ScannerSourceEventMap {
  readonly ended: () => void
  readonly error: (message: string) => void
}

export interface ScannerFrameSource {
  readonly kind: ScannerSourceKind
  readonly label: string
  start(): Promise<void>
  readFrame(): PixelFrame | null
  stop(): Promise<void>
  setEventHandler(events: ScannerSourceEventMap | null): void
}

function canvasPixelFrame(
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
): PixelFrame {
  const data = context.getImageData(0, 0, canvas.width, canvas.height)
  return { width: data.width, height: data.height, data: data.data }
}

function canvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (context === null) throw new Error('Canvas 2D processing is unavailable.')
  return context
}

export interface DisplayCaptureSourceOptions {
  readonly frameRate?: number
  readonly getDisplayMedia?: (
    options: DisplayMediaStreamOptions,
  ) => Promise<MediaStream>
}

export class DisplayCaptureFrameSource implements ScannerFrameSource {
  readonly kind = 'display' as const
  readonly label = 'Screen capture'
  private stream: MediaStream | null = null
  private video: HTMLVideoElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private events: ScannerSourceEventMap | null = null
  private readonly frameRate: number
  private readonly getDisplayMedia: DisplayCaptureSourceOptions['getDisplayMedia']

  constructor(options: DisplayCaptureSourceOptions = {}) {
    this.frameRate = options.frameRate ?? 8
    this.getDisplayMedia = options.getDisplayMedia
  }

  setEventHandler(events: ScannerSourceEventMap | null): void {
    this.events = events
  }

  async start(): Promise<void> {
    const getDisplayMedia =
      this.getDisplayMedia ??
      navigator.mediaDevices?.getDisplayMedia?.bind(navigator.mediaDevices)
    if (getDisplayMedia === undefined) {
      throw new Error('Screen capture is not supported by this browser.')
    }
    const stream = await getDisplayMedia({
      video: { frameRate: { ideal: this.frameRate, max: 10 } },
      audio: false,
    })
    const track = stream.getVideoTracks()[0]
    if (track === undefined) {
      for (const current of stream.getTracks()) current.stop()
      throw new Error('The capture stream did not include a video track.')
    }

    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.srcObject = stream
    try {
      await video.play()
    } catch (error) {
      for (const current of stream.getTracks()) current.stop()
      video.srcObject = null
      throw error
    }

    const width = track.getSettings().width ?? video.videoWidth
    const height = track.getSettings().height ?? video.videoHeight
    if (!width || !height) {
      for (const current of stream.getTracks()) current.stop()
      throw new Error('The capture stream did not expose a frame size.')
    }

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    this.stream = stream
    this.video = video
    this.canvas = canvas
    track.addEventListener('ended', this.handleEnded)
  }

  readFrame(): PixelFrame | null {
    if (this.video === null || this.canvas === null) return null
    if (this.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null
    const context = canvasContext(this.canvas)
    context.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height)
    return canvasPixelFrame(this.canvas, context)
  }

  stop(): Promise<void> {
    if (this.stream !== null) {
      for (const track of this.stream.getTracks()) {
        track.removeEventListener('ended', this.handleEnded)
        track.stop()
      }
    }
    if (this.video !== null) {
      this.video.pause()
      this.video.srcObject = null
    }
    this.stream = null
    this.video = null
    this.canvas = null
    return Promise.resolve()
  }

  private readonly handleEnded = (): void => {
    this.events?.ended()
  }
}

export class UploadedImageFrameSource implements ScannerFrameSource {
  readonly kind = 'upload' as const
  readonly label = 'Uploaded image'
  private events: ScannerSourceEventMap | null = null
  private frame: PixelFrame | null = null

  constructor(private readonly file: File) {}

  setEventHandler(events: ScannerSourceEventMap | null): void {
    this.events = events
  }

  async start(): Promise<void> {
    try {
      const bitmap = await createImageBitmap(this.file)
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const context = canvasContext(canvas)
      context.drawImage(bitmap, 0, 0)
      bitmap.close()
      this.frame = canvasPixelFrame(canvas, context)
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'The image could not be read.'
      this.events?.error(message)
      throw new Error(`Could not decode the uploaded image: ${message}`, {
        cause: error,
      })
    }
  }

  readFrame(): PixelFrame | null {
    return this.frame
  }

  stop(): Promise<void> {
    this.frame = null
    return Promise.resolve()
  }
}

function paintSyntheticScannerFrame(variant: number): PixelFrame {
  const frame = createPixelFrame(960, 540, [24, 25, 27, 255])
  const x0 = 565
  const y0 = 92
  const pitch = 42
  const cols = 6
  const rows = 3
  const x1 = x0 + cols * pitch
  const y1 = y0 + rows * pitch

  // Game-polarity synthetic panel: light cell background with dark lattice
  // ink, matching real Rust inventory captures (luminance ~67 fill, ~22-42
  // lines). Bright-lines-on-dark-fill would be luminance-inverted and can no
  // longer satisfy the detector's line-provenance validation.
  fillFrameRect(
    frame,
    { x: x0 - 3, y: y0 - 3, width: x1 - x0 + 7, height: y1 - y0 + 7 },
    [66, 64, 61, 255],
  )
  for (let col = 0; col <= cols; col += 1) {
    fillFrameRect(
      frame,
      { x: x0 + col * pitch, y: y0, width: 1, height: y1 - y0 + 1 },
      [22, 21, 20, 255],
    )
  }
  for (let row = 0; row <= rows; row += 1) {
    fillFrameRect(
      frame,
      { x: x0, y: y0 + row * pitch, width: x1 - x0 + 1, height: 1 },
      [22, 21, 20, 255],
    )
  }

  if (variant % 4 !== 3) {
    const row = 1 + (variant % rows)
    const col = 1 + ((variant * 2) % cols)
    const cellX = x0 + (col - 1) * pitch
    const cellY = y0 + (row - 1) * pitch
    fillFrameRect(
      frame,
      { x: cellX + 3, y: cellY + 3, width: pitch - 6, height: pitch - 6 },
      [28, 91, 158, 255],
    )
    if (variant % 2 === 0) {
      fillFrameRect(
        frame,
        { x: cellX + 11, y: cellY + 10, width: 20, height: 19 },
        [148, 91, 37, 255],
      )
    }
  }
  return frame
}

export class SimulationFrameSource implements ScannerFrameSource {
  readonly kind = 'simulation' as const
  readonly label = 'Deterministic simulation'
  private running = false
  private reads = 0
  private readonly readsPerVariant: number

  constructor(readsPerVariant = 16) {
    this.readsPerVariant = readsPerVariant
  }

  setEventHandler(events: ScannerSourceEventMap | null): void {
    void events
  }

  start(): Promise<void> {
    this.running = true
    this.reads = 0
    return Promise.resolve()
  }

  readFrame(): PixelFrame | null {
    if (!this.running) return null
    const variant = Math.floor(this.reads / this.readsPerVariant) % 8
    this.reads += 1
    return paintSyntheticScannerFrame(variant)
  }

  stop(): Promise<void> {
    this.running = false
    return Promise.resolve()
  }
}
