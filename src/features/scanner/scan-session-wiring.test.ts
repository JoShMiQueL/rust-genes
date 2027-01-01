import { describe, expect, test } from 'bun:test'
import type { ScannerFrameSource, ScannerSourceKind } from './frame-source'
import {
  createPixelFrame,
  type DetectedCell,
  type DetectedGrid,
  type FrameStructure,
  type PixelFrame,
} from './model'
import { ScannerController } from './scanner-controller'
import { ScanSession, type ScanOcrEngine } from './scan-session'
import { connectScanSessionToController } from './scan-session-wiring'

const FRAME = createPixelFrame(1920, 1080, [30, 30, 32, 255])
const GRID: DetectedGrid = {
  kind: 'small-wooden-box',
  rows: 3,
  cols: 6,
  format: '3x6',
  xLines: [100, 160, 220, 280, 340, 400, 460],
  yLines: [100, 160, 220, 280],
  bounds: { x0: 100, x1: 460, y0: 100, y1: 280 },
  pitchX: 60,
  pitchY: 60,
  confidence: 0.9,
}
const CELL: DetectedCell = {
  row: 1,
  col: 1,
  bounds: { x: 100, y: 100, width: 60, height: 60 },
  occupancy: {
    occupied: true,
    fillRatio: 0.5,
    edgeDensity: 0.1,
    luminanceSpread: 20,
  },
  blue: {
    bounds: { x: 105, y: 105, width: 50, height: 50 },
    center: { x: 130, y: 130 },
    fill: 0.9,
    area: 2500,
  },
}
const STRUCTURE: FrameStructure = { grid: GRID, selectedCell: CELL }
const GENE_TEXT = 'Genetics GYXWWX'

class ControlledSource implements ScannerFrameSource {
  readonly label = 'controlled source'
  started = 0
  stopped = 0
  events: {
    ended: () => void
    error: (message: string) => void
  } | null = null

  constructor(readonly kind: ScannerSourceKind = 'simulation') {}

  setEventHandler(events: ControlledSource['events']): void {
    this.events = events
  }

  start(): Promise<void> {
    this.started += 1
    return Promise.resolve()
  }

  readFrame(): PixelFrame | null {
    return FRAME
  }

  stop(): Promise<void> {
    this.stopped += 1
    return Promise.resolve()
  }
}

function scriptedOcr() {
  const pending: ((text: string) => void)[] = []
  const scripted: string[] = []
  const engine: ScanOcrEngine = {
    recognize: () => {
      const ready = scripted.shift()
      if (ready !== undefined) return Promise.resolve({ text: ready })
      return new Promise((resolve) => {
        pending.push((text) => resolve({ text }))
      })
    },
  }
  return {
    engine,
    respond(text: string) {
      const resolve = pending.shift()
      if (resolve !== undefined) resolve(text)
      else scripted.push(text)
    },
    pendingCount: () => pending.length,
  }
}

async function flush(): Promise<void> {
  for (let index = 0; index < 10; index += 1) await Promise.resolve()
}

function makeHarness(scanStructure: () => FrameStructure = () => STRUCTURE) {
  const intervals = new Map<number, () => void>()
  let nextHandle = 1
  const controller = new ScannerController({
    scanStructure,
    setInterval: (callback) => {
      const handle = nextHandle
      nextHandle += 1
      intervals.set(handle, callback)
      return handle
    },
    clearInterval: (handle) => {
      intervals.delete(handle as number)
    },
  })
  const ocr = scriptedOcr()
  const events: string[] = []
  const session = new ScanSession({
    ocr: ocr.engine,
    onEvent: (event) => events.push(event.type),
  })
  const disconnect = connectScanSessionToController(controller, session)

  return {
    controller,
    session,
    ocr,
    events,
    disconnect,
    async scanTick() {
      const callback = [...intervals.values()].at(-1)
      expect(callback).toBeDefined()
      callback?.()
      await flush()
    },
    async cleanup() {
      disconnect()
      session.dispose()
      await controller.dispose()
    },
  }
}

async function startAndBeginOcr(
  harness: ReturnType<typeof makeHarness>,
): Promise<ControlledSource> {
  const source = new ControlledSource()
  await harness.controller.start(source)
  await harness.scanTick()
  expect(harness.ocr.pendingCount()).toBe(1)
  return source
}

async function expectSourceLossInvalidatesOcr(
  interrupt: (
    harness: ReturnType<typeof makeHarness>,
    source: ControlledSource,
  ) => Promise<void>,
): Promise<void> {
  const harness = makeHarness()
  const source = await startAndBeginOcr(harness)

  await interrupt(harness, source)
  harness.ocr.respond(GENE_TEXT)
  await harness.session.whenIdle()
  await flush()

  expect(harness.session.getState().reading).toBeNull()
  expect(harness.session.getState().pendingCount).toBe(0)
  expect(harness.events).toEqual([])
  await harness.cleanup()
}

describe('connectScanSessionToController', () => {
  test('controller.stop invalidates in-flight OCR before asynchronous source teardown completes', async () => {
    const harness = makeHarness()
    const source = await startAndBeginOcr(harness)
    let releaseStop: () => void = () => undefined
    source.stop = () =>
      new Promise<void>((resolve) => {
        releaseStop = resolve
      })

    const stopping = harness.controller.stop()
    harness.ocr.respond(GENE_TEXT)
    await harness.session.whenIdle()
    await flush()

    expect(harness.session.getState().reading).toBeNull()
    expect(harness.session.getState().pendingCount).toBe(0)
    expect(harness.events).toEqual([])
    releaseStop()
    await stopping
    await harness.cleanup()
  })

  test('a source-ended stream invalidates in-flight OCR before it resolves', async () => {
    await expectSourceLossInvalidatesOcr(async (_harness, source) => {
      source.events?.ended()
      await flush()
    })
  })

  test('a source error invalidates in-flight OCR before it resolves', async () => {
    await expectSourceLossInvalidatesOcr(async (_harness, source) => {
      source.events?.error('stream failed')
      await flush()
    })
  })

  test('a scan failure invalidates in-flight OCR before it resolves', async () => {
    let failScan = false
    const harness = makeHarness(() => {
      if (failScan) throw new Error('bad frame')
      return STRUCTURE
    })
    const source = await startAndBeginOcr(harness)
    expect(source.started).toBe(1)

    failScan = true
    await harness.scanTick()
    expect(harness.controller.getState().phase).toBe('error')

    harness.ocr.respond(GENE_TEXT)
    await harness.session.whenIdle()
    await flush()
    expect(harness.session.getState().reading).toBeNull()
    expect(harness.session.getState().pendingCount).toBe(0)
    expect(harness.events).toEqual([])
    await harness.cleanup()
  })

  test('stop retires a completed reading and in-flight OCR for the interrupted sighting', async () => {
    const harness = makeHarness()
    await startAndBeginOcr(harness)
    harness.ocr.respond(GENE_TEXT)
    harness.ocr.respond('x2')
    await harness.session.whenIdle()
    expect(harness.session.getState().reading?.genes).toBe('GYXWWX')

    await harness.scanTick()
    expect(harness.session.getState().pendingCount).toBe(1)
    expect(harness.ocr.pendingCount()).toBe(1)
    await harness.controller.stop()

    expect(harness.session.getState().reading).toBeNull()
    expect(harness.session.getState().pendingCount).toBe(0)
    harness.ocr.respond(GENE_TEXT)
    await harness.session.whenIdle()
    await flush()
    expect(harness.session.getState().reading).toBeNull()
    expect(harness.events).toEqual([])
    await harness.cleanup()
  })

  test('uninterrupted OCR still validates and accepts through production wiring', async () => {
    const harness = makeHarness()
    await startAndBeginOcr(harness)

    harness.ocr.respond(GENE_TEXT)
    harness.ocr.respond('x2')
    await harness.session.whenIdle()
    expect(harness.session.getState().reading?.genes).toBe('GYXWWX')
    expect(harness.session.getState().reading?.quantity).toBe(2)

    for (let tick = 0; tick < 3; tick += 1) {
      await harness.scanTick()
      harness.ocr.respond(GENE_TEXT)
      harness.ocr.respond('x2')
      await harness.session.whenIdle()
    }
    expect(harness.events).toEqual(['accepted'])
    await harness.cleanup()
  })

  test('source switching invalidates old OCR and allows the new source to validate', async () => {
    const harness = makeHarness()
    const first = await startAndBeginOcr(harness)
    const second = new ControlledSource('upload')

    await harness.controller.start(second)
    expect(first.stopped).toBe(1)
    harness.ocr.respond(GENE_TEXT)
    await harness.session.whenIdle()
    expect(harness.session.getState().reading).toBeNull()

    await harness.scanTick()
    expect(harness.ocr.pendingCount()).toBe(1)
    harness.ocr.respond(GENE_TEXT)
    harness.ocr.respond('x2')
    await harness.session.whenIdle()
    expect(harness.session.getState().reading?.genes).toBe('GYXWWX')
    await harness.cleanup()
  })

  test('fresh OCR validates normally after stop invalidation and restart', async () => {
    const harness = makeHarness()
    await startAndBeginOcr(harness)
    await harness.controller.stop()
    harness.ocr.respond(GENE_TEXT)
    await harness.session.whenIdle()
    expect(harness.session.getState().reading).toBeNull()

    const restarted = new ControlledSource()
    await harness.controller.start(restarted)
    await harness.scanTick()
    expect(harness.ocr.pendingCount()).toBe(1)
    harness.ocr.respond(GENE_TEXT)
    harness.ocr.respond('x2')
    await harness.session.whenIdle()

    expect(harness.session.getState().reading?.genes).toBe('GYXWWX')
    expect(harness.session.getState().reading?.quantity).toBe(2)
    await harness.cleanup()
  })
})
