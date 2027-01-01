import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as ort from 'onnxruntime-web'
import {
  GENE_BAND_OCR_SCALE,
  QUANTITY_OCR_SCALE,
  locateGeneBandCrop,
  locateQuantityCrop,
  parseScanText,
  scanFrameStructure,
  type PixelFrame,
  type PixelRect,
} from '../model'
import { ctcGreedyDecode } from '../ocr/ctc'
import { artifactByKey, verifyArtifactByteSize } from '../ocr/model-manifest'
import {
  clampCropRect,
  cropPixelFrame,
  detectorInputDimensions,
  normalizeDetectorPixels,
  normalizeRecognitionPixels,
  recognitionInputDimensions,
  resizeRgbaBilinear,
} from '../ocr/preprocessing'
import { extractTextRegions } from '../ocr/text-regions'
import type { ScannerCorpusInventory } from './inventory'
import { decodePngPixelFrame } from './png'

export interface ScannerCorpusOcrEngine {
  readonly detector: ort.InferenceSession
  readonly recognizer: ort.InferenceSession
  readonly dictionary: readonly string[]
}

export interface ScannerCorpusOcrResult {
  readonly id: string
  readonly genesExpected: string
  readonly genesActual: string | null
  readonly quantityExpected: number
  readonly quantityActual: number | null
  readonly genesPassed: boolean
  readonly quantityPassed: boolean
  readonly passed: boolean
  readonly geneText: string
  readonly quantityText: string
}

function loadVerifiedArtifact(
  key: 'detector' | 'recognizer' | 'dictionary',
): Uint8Array {
  const artifact = artifactByKey(key)
  const bytes = new Uint8Array(
    readFileSync(join('public', 'models', artifact.file)),
  )
  const sizeError = verifyArtifactByteSize(artifact, bytes)
  if (sizeError !== null) {
    throw new Error(`${artifact.file}: ${sizeError}`)
  }
  const digest = createHash('sha256').update(bytes).digest('hex')
  if (digest !== artifact.sha256) {
    throw new Error(
      `${artifact.file}: SHA-256 mismatch, expected ${artifact.sha256} but received ${digest}`,
    )
  }
  return bytes
}

export async function loadScannerCorpusOcrEngine(): Promise<ScannerCorpusOcrEngine> {
  const detectorBytes = loadVerifiedArtifact('detector')
  const recognizerBytes = loadVerifiedArtifact('recognizer')
  const dictionaryBytes = loadVerifiedArtifact('dictionary')
  const dictionary = new TextDecoder()
    .decode(dictionaryBytes)
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
  const detector = await ort.InferenceSession.create(detectorBytes, {
    executionProviders: ['wasm'],
  })
  try {
    const recognizer = await ort.InferenceSession.create(recognizerBytes, {
      executionProviders: ['wasm'],
    })
    return { detector, recognizer, dictionary }
  } catch (error) {
    await detector.release()
    throw error
  }
}

export async function releaseScannerCorpusOcrEngine(
  engine: ScannerCorpusOcrEngine,
): Promise<void> {
  await engine.detector.release()
  await engine.recognizer.release()
}

function resizeFrame(
  frame: PixelFrame,
  width: number,
  height: number,
): Uint8ClampedArray {
  if (frame.width === width && frame.height === height) return frame.data
  return resizeRgbaBilinear(
    frame.data,
    frame.width,
    frame.height,
    width,
    height,
  )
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

export async function recognizeCorpusCrop(
  engine: ScannerCorpusOcrEngine,
  frame: PixelFrame,
  crop: PixelRect,
  scale: number,
): Promise<string> {
  const clamped = clampCropRect(crop, frame.width, frame.height)
  const unscaled = cropPixelFrame(frame, clamped)
  const scaledWidth = Math.max(1, Math.round(unscaled.width * scale))
  const scaledHeight = Math.max(1, Math.round(unscaled.height * scale))
  const cropped: PixelFrame = {
    width: scaledWidth,
    height: scaledHeight,
    data: resizeFrame(unscaled, scaledWidth, scaledHeight),
  }
  const detectorDimensions = detectorInputDimensions(
    cropped.width,
    cropped.height,
  )
  const detectorPixels = resizeFrame(
    cropped,
    detectorDimensions.width,
    detectorDimensions.height,
  )
  const detectorInput = normalizeDetectorPixels(
    detectorPixels,
    detectorDimensions.width,
    detectorDimensions.height,
  )
  const detectorOutput = await engine.detector.run({
    x: new ort.Tensor('float32', detectorInput, [
      1,
      3,
      detectorDimensions.height,
      detectorDimensions.width,
    ]),
  })
  const probabilityTensor = firstTensor(detectorOutput)
  if (!(probabilityTensor.data instanceof Float32Array)) {
    throw new Error('Detector output was not a float32 tensor.')
  }
  const regions = extractTextRegions(
    probabilityTensor.data,
    detectorDimensions.width,
    detectorDimensions.height,
    cropped.width,
    cropped.height,
  )
  const recognized: string[] = []
  for (const region of regions) {
    const regionPixels = cropPixelFrame(cropped, region.rect)
    const dimensions = recognitionInputDimensions(
      regionPixels.width,
      regionPixels.height,
    )
    const resized = resizeFrame(
      regionPixels,
      dimensions.width,
      dimensions.height,
    )
    const input = normalizeRecognitionPixels(
      resized,
      dimensions.width,
      dimensions.height,
    )
    const output = await engine.recognizer.run({
      x: new ort.Tensor('float32', input, [
        1,
        3,
        dimensions.height,
        dimensions.width,
      ]),
    })
    const logits = firstTensor(output)
    if (!(logits.data instanceof Float32Array)) {
      throw new Error('Recognizer output was not a float32 tensor.')
    }
    const decoded = ctcGreedyDecode(
      logits.data,
      Number(logits.dims[1] ?? 0),
      Number(logits.dims[2] ?? 0),
      engine.dictionary,
    )
    if (decoded.text.length > 0) recognized.push(decoded.text)
  }
  return recognized.join(' ')
}

export async function evaluateScannerCorpusOcr(
  inventory: ScannerCorpusInventory,
  engine: ScannerCorpusOcrEngine,
  captures = [...inventory.largeVerified, ...inventory.largeOcrReview],
): Promise<ScannerCorpusOcrResult[]> {
  const results: ScannerCorpusOcrResult[] = []
  for (const capture of captures) {
    const frame = decodePngPixelFrame(capture.path)
    const structure = scanFrameStructure(frame)
    const geneText = await recognizeCorpusCrop(
      engine,
      frame,
      locateGeneBandCrop(frame.width, frame.height),
      GENE_BAND_OCR_SCALE,
    )
    let quantityText = ''
    if (structure.selectedCell !== null) {
      quantityText = await recognizeCorpusCrop(
        engine,
        frame,
        locateQuantityCrop(structure.selectedCell.bounds),
        QUANTITY_OCR_SCALE,
      )
    }
    const parsed = parseScanText(geneText, quantityText)
    const genesPassed = parsed.genes === capture.genes
    const quantityPassed = parsed.quantity === capture.quantity
    results.push({
      id: capture.fileName,
      genesExpected: capture.genes,
      genesActual: parsed.genes,
      quantityExpected: capture.quantity,
      quantityActual: parsed.quantity,
      genesPassed,
      quantityPassed,
      passed: genesPassed && quantityPassed,
      geneText,
      quantityText,
    })
  }
  return results
}

export function formatScannerCorpusOcrSummary(
  results: readonly ScannerCorpusOcrResult[],
): string {
  const captures = results.length
  const capturesPassed = results.filter((result) => result.passed).length
  const genesPassed = results.filter((result) => result.genesPassed).length
  const quantitiesPassed = results.filter(
    (result) => result.quantityPassed,
  ).length
  return [
    `ocr-captures: ${capturesPassed}/${captures} passed, ${captures - capturesPassed} failed`,
    `ocr-genes: ${genesPassed}/${captures} passed, ${captures - genesPassed} failed`,
    `ocr-quantities: ${quantitiesPassed}/${captures} passed, ${captures - quantitiesPassed} failed`,
  ].join('\n')
}
