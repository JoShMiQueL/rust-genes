import { describe, expect, test } from 'bun:test'
import { isOcrWorkerResponse, OcrRequestCancellation } from './protocol'

describe('OCR worker protocol helpers', () => {
  test('recognizes valid response envelopes', () => {
    expect(
      isOcrWorkerResponse({ type: 'ready', requestId: 1, backend: 'wasm' }),
    ).toBe(true)
    expect(isOcrWorkerResponse({ type: 'nonsense' })).toBe(false)
    expect(isOcrWorkerResponse(null)).toBe(false)
  })

  test('tracks id-based cancellation for stale in-flight results', () => {
    const cancellation = new OcrRequestCancellation()
    expect(cancellation.isCancelled(7)).toBe(false)
    cancellation.cancel(7)
    expect(cancellation.isCancelled(7)).toBe(true)
    cancellation.finish(7)
    expect(cancellation.isCancelled(7)).toBe(false)
  })
})
