export const OCR_MODEL_LICENSE = 'Apache-2.0' as const

export const OCR_MODEL_ARTIFACT_KEYS = [
  'detector',
  'recognizer',
  'dictionary',
] as const
export type OcrModelArtifactKey = (typeof OCR_MODEL_ARTIFACT_KEYS)[number]

export interface OcrModelArtifact {
  readonly key: OcrModelArtifactKey
  readonly file: string
  readonly url: string
  readonly byteSize: number
  readonly sha256: string
  readonly upstreamRepository: string
  readonly upstreamRevision: string
  readonly provenance: string
}

export const OCR_MODEL_ARTIFACTS = [
  {
    key: 'detector',
    file: 'ppocrv6-tiny-det.onnx',
    url: '/models/ppocrv6-tiny-det.onnx',
    byteSize: 1780590,
    sha256: '193bab7a04fca699a6c82e6abb5b81bdb28177f0abd4062552b04908dafb19f8',
    upstreamRepository: 'PaddlePaddle/PP-OCRv6_tiny_det_onnx',
    upstreamRevision: '2ba1506c0380b8f0b03dd142459aac66d4421f6c',
    provenance:
      'Official PP-OCRv6 tiny detection ONNX artifact; byte-identical to the upstream revision.',
  },
  {
    key: 'recognizer',
    file: 'ppocrv6-tiny-rec.onnx',
    url: '/models/ppocrv6-tiny-rec.onnx',
    byteSize: 4462639,
    sha256: '9ef676d6ed3c88256a2d92c640c44f25b0c40947e111b14b8be8f594091563e6',
    upstreamRepository: 'PaddlePaddle/PP-OCRv6_tiny_rec_onnx',
    upstreamRevision: '2612ab37152ae0a677521bae4e1e3d4fb4cf7c30',
    provenance:
      'Official PP-OCRv6 tiny recognition ONNX artifact; byte-identical to the upstream revision.',
  },
  {
    key: 'dictionary',
    file: 'ppocrv6-tiny-dict.txt',
    url: '/models/ppocrv6-tiny-dict.txt',
    byteSize: 27156,
    sha256: 'c5cbe34ef40c29c4df07ed012bf96569cb69a2d2a01a07027e9f13cb832bd9cd',
    upstreamRepository: 'PaddlePaddle/PP-OCRv6_tiny_rec_onnx',
    upstreamRevision: '2612ab37152ae0a677521bae4e1e3d4fb4cf7c30',
    provenance:
      'Recognition dictionary extracted from the official recognition inference.yml configuration.',
  },
] as const satisfies readonly OcrModelArtifact[]

export const OCR_MODEL_TOTAL_BYTES = OCR_MODEL_ARTIFACTS.reduce(
  (total, artifact) => total + artifact.byteSize,
  0,
)

export function artifactByKey(key: OcrModelArtifactKey): OcrModelArtifact {
  const artifact = OCR_MODEL_ARTIFACTS.find(
    (candidate) => candidate.key === key,
  )
  if (artifact === undefined) {
    throw new Error(`Unknown OCR model artifact: ${key}`)
  }
  return artifact
}

export function hexSha256(digest: ArrayBuffer): string {
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

export function verifyArtifactByteSize(
  artifact: OcrModelArtifact,
  bytes: Uint8Array,
): string | null {
  if (bytes.byteLength !== artifact.byteSize) {
    return `Expected ${artifact.byteSize} bytes but received ${bytes.byteLength}.`
  }
  return null
}
