import type { PixelRect } from '../model'

export const OCR_BACKENDS = ['webgpu', 'wasm'] as const
export type OcrBackend = (typeof OCR_BACKENDS)[number]

export const OCR_PROGRESS_PHASES = ['download', 'verify', 'compile'] as const
export type OcrProgressPhase = (typeof OCR_PROGRESS_PHASES)[number]

export interface OcrFramePayload {
  readonly width: number
  readonly height: number
  readonly buffer: ArrayBuffer
}

export type OcrWorkerRequest =
  | { readonly type: 'init'; readonly requestId: number }
  | {
      readonly type: 'recognize'
      readonly requestId: number
      readonly frame: OcrFramePayload
      readonly crop: PixelRect
    }
  | { readonly type: 'cancel'; readonly targetRequestId: number }
  | { readonly type: 'dispose' }

export interface OcrRecognizedRegion {
  readonly rect: PixelRect
  readonly text: string
  readonly confidence: number
}

export interface OcrRecognitionTimings {
  readonly cropMs: number
  readonly detectionMs: number
  readonly recognitionMs: number
  readonly totalMs: number
}

export interface OcrRecognitionResult {
  readonly text: string
  readonly regions: readonly OcrRecognizedRegion[]
  readonly confidence: number
  readonly backend: OcrBackend
  readonly crop: PixelRect
  readonly timings: OcrRecognitionTimings
}

export type OcrWorkerResponse =
  | {
      readonly type: 'progress'
      readonly requestId: number
      readonly phase: OcrProgressPhase
      readonly fileName: string | null
      readonly loadedBytes: number
      readonly totalBytes: number
      readonly message: string
    }
  | {
      readonly type: 'ready'
      readonly requestId: number
      readonly backend: OcrBackend
    }
  | ({
      readonly type: 'result'
      readonly requestId: number
    } & OcrRecognitionResult)
  | {
      readonly type: 'cancelled'
      readonly requestId: number
      readonly reason: string
    }
  | {
      readonly type: 'error'
      readonly requestId: number | null
      readonly message: string
    }

export function isOcrWorkerResponse(
  value: unknown,
): value is OcrWorkerResponse {
  if (typeof value !== 'object' || value === null) return false
  const type = (value as { type?: unknown }).type
  return (
    type === 'progress' ||
    type === 'ready' ||
    type === 'result' ||
    type === 'cancelled' ||
    type === 'error'
  )
}

export class OcrRequestCancellation {
  private readonly cancelledIds = new Set<number>()

  cancel(requestId: number): void {
    this.cancelledIds.add(requestId)
  }

  isCancelled(requestId: number): boolean {
    return this.cancelledIds.has(requestId)
  }

  finish(requestId: number): void {
    this.cancelledIds.delete(requestId)
  }
}
