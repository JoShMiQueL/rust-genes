import { describe, expect, test } from 'bun:test'
import {
  hexSha256,
  OCR_MODEL_ARTIFACTS,
  OCR_MODEL_TOTAL_BYTES,
  verifyArtifactByteSize,
} from './model-manifest'

describe('OCR model manifest', () => {
  test('records intentional artifact byte sizes and hashes', async () => {
    expect(OCR_MODEL_TOTAL_BYTES).toBe(1780590 + 4462639 + 27156)
    for (const artifact of OCR_MODEL_ARTIFACTS) {
      const bytes = new Uint8Array(
        await Bun.file(`public/models/${artifact.file}`).arrayBuffer(),
      )
      expect(verifyArtifactByteSize(artifact, bytes)).toBeNull()
      const digest = hexSha256(await crypto.subtle.digest('SHA-256', bytes))
      expect(digest).toBe(artifact.sha256)
    }
  })

  test('machine-readable public manifest agrees with the runtime manifest', async () => {
    const manifest = (await Bun.file(
      'public/models/ppocrv6-tiny-manifest.json',
    ).json()) as {
      artifacts: Array<{
        key: string
        file: string
        byteSize: number
        sha256: string
        upstream: { repository: string; revision: string }
      }>
    }
    expect(manifest.artifacts).toHaveLength(OCR_MODEL_ARTIFACTS.length)
    for (const artifact of OCR_MODEL_ARTIFACTS) {
      const publicEntry = manifest.artifacts.find(
        (entry) => entry.file === artifact.file,
      )
      expect(publicEntry).toMatchObject({
        key: artifact.key === 'detector' ? 'detector' : artifact.key,
        byteSize: artifact.byteSize,
        sha256: artifact.sha256,
        upstream: {
          repository: artifact.upstreamRepository,
          revision: artifact.upstreamRevision,
        },
      })
    }
  })
})
