import * as ort from 'onnxruntime-web/webgpu'
import ortWasmModuleUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import ortWasmBinaryUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import type { PixelFrame, PixelRect } from '../model'
import { ctcGreedyDecode } from './ctc'
import {
  artifactByKey,
  hexSha256,
  OCR_MODEL_ARTIFACTS,
  OCR_MODEL_TOTAL_BYTES,
  type OcrModelArtifact,
} from './model-manifest'
import {
  clampCropRect,
  cropPixelFrame,
  detectorInputDimensions,
  normalizeDetectorPixels,
  normalizeRecognitionPixels,
  recognitionInputDimensions,
  resizeRgbaBilinear,
} from './preprocessing'
import {
  OcrRequestCancellation,
  type OcrBackend,
  type OcrRecognitionResult,
  type OcrWorkerRequest,
  type OcrWorkerResponse,
} from './protocol'
import { extractTextRegions } from './text-regions'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = {
  mjs: absoluteUrl(ortWasmModuleUrl),
  wasm: absoluteUrl(ortWasmBinaryUrl),
}

interface OcrEngineSessions {
  readonly detector: ort.InferenceSession
  readonly recognizer: ort.InferenceSession
  readonly dictionary: readonly string[]
  readonly backend: OcrBackend
}

interface RecognizeRequest {
  readonly type: 'recognize'
  readonly requestId: number
  readonly frame: {
    readonly width: number
    readonly height: number
    readonly buffer: ArrayBuffer
  }
  readonly crop: PixelRect
}

let sessions: OcrEngineSessions | null = null
let initialization: Promise<OcrEngineSessions> | null = null
let inferenceActive = false
let queuedRecognition: RecognizeRequest | null = null
const cancellation = new OcrRequestCancellation()

const workerScope = globalThis as unknown as {
  postMessage(message: OcrWorkerResponse, transfer?: Transferable[]): void
  onmessage: ((event: MessageEvent<OcrWorkerRequest>) => void) | null
  close(): void
}

workerScope.onmessage = (event) => {
  const message = event.data
  if (message.type === 'init') {
    void initialize(message.requestId)
    return
  }
  if (message.type === 'recognize') {
    enqueueRecognition(message)
    return
  }
  if (message.type === 'cancel') {
    cancelRecognition(message.targetRequestId)
    return
  }
  if (message.type === 'dispose') {
    void disposeEngine()
  }
}

async function initialize(requestId: number): Promise<void> {
  if (sessions !== null) {
    post({ type: 'ready', requestId, backend: sessions.backend })
    return
  }
  initialization ??= loadEngine(requestId)
  try {
    sessions = await initialization
    post({ type: 'ready', requestId, backend: sessions.backend })
  } catch (error) {
    initialization = null
    post({ type: 'error', requestId, message: errorMessage(error) })
  }
}

async function loadEngine(requestId: number): Promise<OcrEngineSessions> {
  const bytes = new Map<string, Uint8Array>()
  let completedBytes = 0
  for (const artifact of OCR_MODEL_ARTIFACTS) {
    const artifactBytes = await fetchVerifiedArtifact(
      artifact,
      completedBytes,
      requestId,
    )
    bytes.set(artifact.key, artifactBytes)
    completedBytes += artifact.byteSize
  }

  emitProgress(
    requestId,
    'compile',
    null,
    OCR_MODEL_TOTAL_BYTES,
    'Compiling detector and recognizer sessions.',
  )
  const detectorBytes = requiredBytes(bytes, 'detector')
  const recognizerBytes = requiredBytes(bytes, 'recognizer')
  const dictionaryBytes = requiredBytes(bytes, 'dictionary')
  const dictionary = new TextDecoder()
    .decode(dictionaryBytes)
    .split(/\r?\n/)
    .filter((line) => line.length > 0)

  try {
    const detector = await ort.InferenceSession.create(detectorBytes, {
      executionProviders: ['webgpu'],
    })
    try {
      const recognizer = await ort.InferenceSession.create(recognizerBytes, {
        executionProviders: ['webgpu'],
      })
      return { detector, recognizer, dictionary, backend: 'webgpu' }
    } catch (error) {
      await releaseQuietly(detector)
      throw error
    }
  } catch {
    emitProgress(
      requestId,
      'compile',
      null,
      OCR_MODEL_TOTAL_BYTES,
      'WebGPU unavailable or rejected; compiling the WASM fallback.',
    )
    const detector = await ort.InferenceSession.create(detectorBytes, {
      executionProviders: ['wasm'],
    })
    try {
      const recognizer = await ort.InferenceSession.create(recognizerBytes, {
        executionProviders: ['wasm'],
      })
      return { detector, recognizer, dictionary, backend: 'wasm' }
    } catch (error) {
      await releaseQuietly(detector)
      throw error
    }
  }
}

async function fetchVerifiedArtifact(
  artifact: OcrModelArtifact,
  baseLoadedBytes: number,
  requestId: number,
): Promise<Uint8Array> {
  const response = await fetch(artifact.url)
  if (!response.ok) {
    throw new Error(
      `Could not fetch ${artifact.file}: HTTP ${response.status}.`,
    )
  }
  const bytes = await readResponseBytes(response, (received) => {
    emitProgress(
      requestId,
      'download',
      artifact.file,
      baseLoadedBytes + received,
      `Loading ${artifact.file}.`,
    )
  })
  emitProgress(
    requestId,
    'verify',
    artifact.file,
    baseLoadedBytes + bytes.byteLength,
    `Verifying ${artifact.file}.`,
  )
  if (bytes.byteLength !== artifact.byteSize) {
    throw new Error(
      `${artifact.file} size mismatch: expected ${artifact.byteSize} bytes, received ${bytes.byteLength}.`,
    )
  }
  const digest = hexSha256(
    await crypto.subtle.digest('SHA-256', bytes.buffer as ArrayBuffer),
  )
  if (digest !== artifact.sha256) {
    throw new Error(
      `${artifact.file} SHA-256 mismatch: expected ${artifact.sha256}, received ${digest}.`,
    )
  }
  return bytes
}

async function readResponseBytes(
  response: Response,
  onBytes: (received: number) => void,
): Promise<Uint8Array> {
  if (response.body === null) {
    const buffer = await response.arrayBuffer()
    onBytes(buffer.byteLength)
    return new Uint8Array(buffer)
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value === undefined) continue
    chunks.push(value)
    received += value.byteLength
    onBytes(received)
  }
  const output = new Uint8Array(received)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

function enqueueRecognition(message: RecognizeRequest): void {
  if (!inferenceActive) {
    void runRecognition(message)
    return
  }
  const replaced = queuedRecognition
  queuedRecognition = message
  if (replaced !== null) {
    cancellation.cancel(replaced.requestId)
    post({
      type: 'cancelled',
      requestId: replaced.requestId,
      reason: 'Superseded by a newer OCR request.',
    })
  }
}

function cancelRecognition(requestId: number): void {
  cancellation.cancel(requestId)
  if (queuedRecognition?.requestId === requestId) {
    queuedRecognition = null
    post({
      type: 'cancelled',
      requestId,
      reason: 'Cancelled before inference started.',
    })
  }
}

async function runRecognition(message: RecognizeRequest): Promise<void> {
  inferenceActive = true
  try {
    if (cancellation.isCancelled(message.requestId)) {
      post({
        type: 'cancelled',
        requestId: message.requestId,
        reason: 'Cancelled before inference started.',
      })
      return
    }
    const engine = sessions ?? (await initialization)
    if (engine === null || engine === undefined) {
      throw new Error('OCR engine is not initialized.')
    }
    const result = await recognizeWithEngine(engine, message)
    if (cancellation.isCancelled(message.requestId)) {
      post({
        type: 'cancelled',
        requestId: message.requestId,
        reason:
          'Cancelled while inference was in flight; stale result discarded.',
      })
      return
    }
    post({ type: 'result', requestId: message.requestId, ...result })
  } catch (error) {
    if (!cancellation.isCancelled(message.requestId)) {
      post({
        type: 'error',
        requestId: message.requestId,
        message: errorMessage(error),
      })
    }
  } finally {
    cancellation.finish(message.requestId)
    inferenceActive = false
    const next = queuedRecognition
    queuedRecognition = null
    if (next !== null) {
      if (cancellation.isCancelled(next.requestId)) {
        post({
          type: 'cancelled',
          requestId: next.requestId,
          reason: 'Cancelled before inference started.',
        })
      } else {
        void runRecognition(next)
      }
    }
  }
}

async function recognizeWithEngine(
  engine: OcrEngineSessions,
  message: RecognizeRequest,
): Promise<OcrRecognitionResult> {
  const totalStart = performance.now()
  const frame: PixelFrame = {
    width: message.frame.width,
    height: message.frame.height,
    data: new Uint8ClampedArray(message.frame.buffer),
  }
  if (frame.data.length !== frame.width * frame.height * 4) {
    throw new Error('The OCR frame pixel buffer does not match its dimensions.')
  }
  const crop = clampCropRect(message.crop, frame.width, frame.height)
  const cropStart = performance.now()
  const cropped = await extractCrop(frame, crop)
  const cropMs = performance.now() - cropStart

  const detectionStart = performance.now()
  const detectorDimensions = detectorInputDimensions(
    cropped.width,
    cropped.height,
  )
  const detectorPixels = resizeRgba(
    cropped,
    detectorDimensions.width,
    detectorDimensions.height,
  )
  const detectorInput = normalizeDetectorPixels(
    detectorPixels,
    detectorDimensions.width,
    detectorDimensions.height,
  )
  const detectorTensor = new ort.Tensor('float32', detectorInput, [
    1,
    3,
    detectorDimensions.height,
    detectorDimensions.width,
  ])
  const detectorOutput = await engine.detector.run({ x: detectorTensor })
  const probabilityTensor = firstTensor(detectorOutput)
  const probabilityData = probabilityTensor.data
  if (!(probabilityData instanceof Float32Array)) {
    throw new Error('Detector output was not a float32 tensor.')
  }
  const textRegions = extractTextRegions(
    probabilityData,
    detectorDimensions.width,
    detectorDimensions.height,
    cropped.width,
    cropped.height,
  )
  const detectionMs = performance.now() - detectionStart

  const recognitionStart = performance.now()
  const recognizedRegions = []
  for (const region of textRegions) {
    if (cancellation.isCancelled(message.requestId)) break
    const regionPixels = cropPixelFrame(cropped, region.rect)
    const recognitionDimensions = recognitionInputDimensions(
      regionPixels.width,
      regionPixels.height,
    )
    const resized = resizeRgba(
      regionPixels,
      recognitionDimensions.width,
      recognitionDimensions.height,
    )
    const recognitionInput = normalizeRecognitionPixels(
      resized,
      recognitionDimensions.width,
      recognitionDimensions.height,
    )
    const recognitionTensor = new ort.Tensor('float32', recognitionInput, [
      1,
      3,
      recognitionDimensions.height,
      recognitionDimensions.width,
    ])
    const recognitionOutput = await engine.recognizer.run({
      x: recognitionTensor,
    })
    const logitsTensor = firstTensor(recognitionOutput)
    const logits = logitsTensor.data
    if (!(logits instanceof Float32Array)) {
      throw new Error('Recognizer output was not a float32 tensor.')
    }
    const sequenceLength = Number(logitsTensor.dims[1] ?? 0)
    const classCount = Number(logitsTensor.dims[2] ?? 0)
    const decoded = ctcGreedyDecode(
      logits,
      sequenceLength,
      classCount,
      engine.dictionary,
    )
    if (decoded.text.length > 0) {
      recognizedRegions.push({
        rect: region.rect,
        text: decoded.text,
        confidence: decoded.confidence,
      })
    }
  }
  const recognitionMs = performance.now() - recognitionStart
  const confidence =
    recognizedRegions.length === 0
      ? 0
      : recognizedRegions.reduce(
          (total, region) => total + region.confidence,
          0,
        ) / recognizedRegions.length
  return {
    text: recognizedRegions.map((region) => region.text).join(' '),
    regions: recognizedRegions,
    confidence,
    backend: engine.backend,
    crop,
    timings: {
      cropMs,
      detectionMs,
      recognitionMs,
      totalMs: performance.now() - totalStart,
    },
  }
}

async function extractCrop(
  frame: PixelFrame,
  crop: PixelRect,
): Promise<PixelFrame> {
  if (
    typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap === 'undefined'
  ) {
    return cropPixelFrame(frame, crop)
  }
  try {
    const imageData = new ImageData(frame.width, frame.height)
    imageData.data.set(frame.data)
    const bitmap = await createImageBitmap(imageData)
    const canvas = new OffscreenCanvas(crop.width, crop.height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (context === null) throw new Error('OffscreenCanvas 2D is unavailable.')
    context.drawImage(
      bitmap,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      crop.width,
      crop.height,
    )
    bitmap.close()
    const output = context.getImageData(0, 0, crop.width, crop.height)
    return { width: output.width, height: output.height, data: output.data }
  } catch {
    return cropPixelFrame(frame, crop)
  }
}

function resizeRgba(
  frame: PixelFrame,
  width: number,
  height: number,
): Uint8ClampedArray {
  if (frame.width === width && frame.height === height) return frame.data
  if (typeof OffscreenCanvas === 'undefined') {
    return resizeRgbaBilinear(
      frame.data,
      frame.width,
      frame.height,
      width,
      height,
    )
  }
  try {
    const source = new OffscreenCanvas(frame.width, frame.height)
    const sourceContext = source.getContext('2d', { willReadFrequently: true })
    const target = new OffscreenCanvas(width, height)
    const targetContext = target.getContext('2d', { willReadFrequently: true })
    if (sourceContext === null || targetContext === null) {
      throw new Error('OffscreenCanvas 2D is unavailable.')
    }
    const imageData = new ImageData(frame.width, frame.height)
    imageData.data.set(frame.data)
    sourceContext.putImageData(imageData, 0, 0)
    targetContext.drawImage(source, 0, 0, width, height)
    return targetContext.getImageData(0, 0, width, height).data
  } catch {
    return resizeRgbaBilinear(
      frame.data,
      frame.width,
      frame.height,
      width,
      height,
    )
  }
}

function firstTensor(
  output: ort.InferenceSession.OnnxValueMapType,
): ort.Tensor {
  const tensor = Object.values(output)[0]
  if (!(tensor instanceof ort.Tensor)) {
    throw new Error('The OCR model did not return a tensor output.')
  }
  return tensor
}

function requiredBytes(
  bytes: ReadonlyMap<string, Uint8Array>,
  key: 'detector' | 'recognizer' | 'dictionary',
): Uint8Array {
  const value = bytes.get(artifactByKey(key).key)
  if (value === undefined) throw new Error(`Missing OCR artifact: ${key}.`)
  return value
}

async function releaseQuietly(session: ort.InferenceSession): Promise<void> {
  try {
    await session.release()
  } catch {
    // Best-effort cleanup during backend fallback.
  }
}

async function disposeEngine(): Promise<void> {
  const current = sessions
  sessions = null
  initialization = null
  if (current !== null) {
    await releaseQuietly(current.detector)
    await releaseQuietly(current.recognizer)
  }
  workerScope.close()
}

function emitProgress(
  requestId: number,
  phase: 'download' | 'verify' | 'compile',
  fileName: string | null,
  loadedBytes: number,
  message: string,
): void {
  post({
    type: 'progress',
    requestId,
    phase,
    fileName,
    loadedBytes,
    totalBytes: OCR_MODEL_TOTAL_BYTES,
    message,
  })
}

function post(message: OcrWorkerResponse): void {
  workerScope.postMessage(message)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function absoluteUrl(path: string): string {
  return new URL(path, globalThis.location.href).href
}
