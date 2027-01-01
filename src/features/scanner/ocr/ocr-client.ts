import type { PixelFrame, PixelRect } from '../model'
import { OCR_MODEL_TOTAL_BYTES } from './model-manifest'
import {
  isOcrWorkerResponse,
  type OcrBackend,
  type OcrProgressPhase,
  type OcrRecognitionResult,
  type OcrWorkerRequest,
  type OcrWorkerResponse,
} from './protocol'

export const OCR_CLIENT_PHASES = [
  'idle',
  'loading',
  'ready',
  'error',
  'disposed',
] as const
export type OcrClientPhase = (typeof OCR_CLIENT_PHASES)[number]

export interface OcrClientProgress {
  readonly phase: OcrProgressPhase
  readonly fileName: string | null
  readonly loadedBytes: number
  readonly totalBytes: number
  readonly message: string
}

export interface ScannerOcrClientState {
  readonly phase: OcrClientPhase
  readonly backend: OcrBackend | null
  readonly progress: OcrClientProgress
  readonly error: string | null
  readonly recognizing: boolean
}

export const initialScannerOcrClientState: ScannerOcrClientState = {
  phase: 'idle',
  backend: null,
  progress: {
    phase: 'download',
    fileName: null,
    loadedBytes: 0,
    totalBytes: OCR_MODEL_TOTAL_BYTES,
    message: 'OCR engine has not been loaded.',
  },
  error: null,
  recognizing: false,
}

type Listener = (state: ScannerOcrClientState) => void
type WorkerFactory = () => Worker

interface PendingRecognition {
  readonly resolve: (result: OcrRecognitionResult) => void
  readonly reject: (error: Error) => void
}

export interface ScannerOcrClientOptions {
  readonly workerFactory?: WorkerFactory
}

export class ScannerOcrClient {
  private state: ScannerOcrClientState = initialScannerOcrClientState
  private readonly listeners = new Set<Listener>()
  private readonly workerFactory: WorkerFactory
  private worker: Worker | null = null
  private nextRequestId = 1
  private initPromise: Promise<void> | null = null
  private initResolve: (() => void) | null = null
  private initReject: ((error: Error) => void) | null = null
  private initRequestId: number | null = null
  private activeRecognitionId: number | null = null
  private pendingRecognition: PendingRecognition | null = null

  constructor(options: ScannerOcrClientOptions = {}) {
    this.workerFactory = options.workerFactory ?? createDefaultOcrWorker
  }

  getState(): ScannerOcrClientState {
    return this.state
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    listener(this.state)
    return () => {
      this.listeners.delete(listener)
    }
  }

  initialize(): Promise<void> {
    if (this.state.phase === 'ready') return Promise.resolve()
    if (this.state.phase === 'disposed') {
      return Promise.reject(new Error('The OCR client has been disposed.'))
    }
    if (this.initPromise !== null) return this.initPromise
    if (this.state.phase === 'error') {
      // A failed worker may be dead or wedged; never reuse it for a retry.
      this.discardWorker()
    }
    const worker = this.ensureWorker()
    const requestId = this.allocateRequestId()
    this.initRequestId = requestId
    this.setState({
      ...this.state,
      phase: 'loading',
      error: null,
      progress: {
        ...this.state.progress,
        loadedBytes: 0,
        fileName: null,
        message: 'Starting OCR engine load.',
      },
    })
    this.initPromise = new Promise<void>((resolve, reject) => {
      this.initResolve = resolve
      this.initReject = reject
    })
    this.post(worker, { type: 'init', requestId })
    return this.initPromise
  }

  async recognize(
    frame: PixelFrame,
    crop: PixelRect,
  ): Promise<OcrRecognitionResult> {
    await this.initialize()
    if (this.activeRecognitionId !== null) {
      throw new Error(
        'An OCR recognition request is already in flight or queued.',
      )
    }
    if (frame.data.length !== frame.width * frame.height * 4) {
      throw new Error(
        'The scanner frame pixel data does not match its dimensions.',
      )
    }
    if (crop.width <= 0 || crop.height <= 0) {
      throw new Error('The OCR crop must have a positive width and height.')
    }
    const worker = this.ensureWorker()
    const requestId = this.allocateRequestId()
    const pixels = new Uint8ClampedArray(frame.data)
    const buffer = pixels.buffer
    this.activeRecognitionId = requestId
    this.setState({ ...this.state, recognizing: true, error: null })
    const promise = new Promise<OcrRecognitionResult>((resolve, reject) => {
      this.pendingRecognition = { resolve, reject }
    })
    this.post(
      worker,
      {
        type: 'recognize',
        requestId,
        frame: { width: frame.width, height: frame.height, buffer },
        crop,
      },
      [buffer],
    )
    return promise
  }

  cancelRecognition(): void {
    const requestId = this.activeRecognitionId
    if (requestId === null || this.worker === null) return
    this.post(this.worker, { type: 'cancel', targetRequestId: requestId })
  }

  dispose(): void {
    const worker = this.worker
    this.worker = null
    if (worker !== null) {
      try {
        worker.postMessage({ type: 'dispose' } satisfies OcrWorkerRequest)
      } catch {
        // The worker is terminated immediately below; dispose is best effort.
      }
      worker.terminate()
    }
    this.rejectRecognition(new Error('The OCR client was disposed.'))
    this.rejectInitialize(new Error('The OCR client was disposed.'))
    this.initPromise = null
    this.setState({
      ...this.state,
      phase: 'disposed',
      recognizing: false,
    })
    this.listeners.clear()
  }

  private ensureWorker(): Worker {
    if (this.worker !== null) return this.worker
    const worker = this.workerFactory()
    worker.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (!isOcrWorkerResponse(event.data)) return
      this.handleWorkerResponse(event.data)
    })
    worker.addEventListener('error', (event) => {
      this.fail(`OCR worker error: ${event.message || 'unknown error'}`)
    })
    worker.addEventListener('messageerror', () => {
      this.fail('OCR worker sent a message that could not be deserialized.')
    })
    this.worker = worker
    return worker
  }

  private handleWorkerResponse(message: OcrWorkerResponse): void {
    if (message.type === 'progress') {
      this.setState({
        ...this.state,
        progress: {
          phase: message.phase,
          fileName: message.fileName,
          loadedBytes: message.loadedBytes,
          totalBytes: message.totalBytes,
          message: message.message,
        },
      })
      return
    }
    if (message.type === 'ready') {
      if (message.requestId !== this.initRequestId) return
      this.setState({
        ...this.state,
        phase: 'ready',
        backend: message.backend,
        error: null,
        progress: {
          ...this.state.progress,
          loadedBytes: this.state.progress.totalBytes,
          fileName: null,
          message: `OCR engine ready on ${message.backend}.`,
        },
      })
      this.resolveInitialize()
      return
    }
    if (message.type === 'result') {
      if (message.requestId !== this.activeRecognitionId) return
      const pending = this.pendingRecognition
      this.clearRecognition()
      pending?.resolve({
        text: message.text,
        regions: message.regions,
        confidence: message.confidence,
        backend: message.backend,
        crop: message.crop,
        timings: message.timings,
      })
      return
    }
    if (message.type === 'cancelled') {
      if (message.requestId !== this.activeRecognitionId) return
      const pending = this.pendingRecognition
      this.clearRecognition()
      pending?.reject(new Error(message.reason))
      return
    }
    if (message.type === 'error') {
      if (
        this.activeRecognitionId !== null &&
        message.requestId === this.activeRecognitionId
      ) {
        const pending = this.pendingRecognition
        this.clearRecognition()
        this.setState({ ...this.state, error: message.message })
        pending?.reject(new Error(message.message))
        return
      }
      if (
        this.initRequestId !== null &&
        (message.requestId === null || message.requestId === this.initRequestId)
      ) {
        this.discardWorker()
        this.setState({
          ...this.state,
          phase: 'error',
          error: message.message,
        })
        this.rejectInitialize(new Error(message.message))
        return
      }
      this.setState({ ...this.state, error: message.message })
    }
  }

  private fail(message: string): void {
    this.discardWorker()
    this.setState({
      ...this.state,
      phase: 'error',
      error: message,
      recognizing: false,
    })
    this.rejectInitialize(new Error(message))
    this.rejectRecognition(new Error(message))
  }

  private discardWorker(): void {
    const worker = this.worker
    this.worker = null
    if (worker !== null) {
      try {
        worker.terminate()
      } catch {
        // Best effort; the worker is dropped either way.
      }
    }
  }

  private clearRecognition(): void {
    this.activeRecognitionId = null
    this.pendingRecognition = null
    this.setState({ ...this.state, recognizing: false })
  }

  private rejectRecognition(error: Error): void {
    const pending = this.pendingRecognition
    this.activeRecognitionId = null
    this.pendingRecognition = null
    pending?.reject(error)
  }

  private resolveInitialize(): void {
    const resolve = this.initResolve
    this.initResolve = null
    this.initReject = null
    resolve?.()
  }

  private rejectInitialize(error: Error): void {
    const reject = this.initReject
    this.initResolve = null
    this.initReject = null
    this.initPromise = null
    reject?.(error)
  }

  private allocateRequestId(): number {
    const id = this.nextRequestId
    this.nextRequestId += 1
    return id
  }

  private post(
    worker: Worker,
    message: OcrWorkerRequest,
    transfer: Transferable[] = [],
  ): void {
    worker.postMessage(message, transfer)
  }

  private setState(state: ScannerOcrClientState): void {
    this.state = state
    for (const listener of this.listeners) listener(state)
  }
}

function createDefaultOcrWorker(): Worker {
  return new Worker(new URL('./ocr-worker.ts', import.meta.url), {
    type: 'module',
  })
}
