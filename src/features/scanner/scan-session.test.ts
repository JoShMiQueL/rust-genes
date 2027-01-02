import { describe, expect, test } from 'bun:test'
import {
  createPixelFrame,
  type DetectedCell,
  type DetectedGrid,
  type FrameStructure,
  type PixelFrame,
} from './model'
import {
  SCAN_MIN_GRID_CONFIDENCE,
  ScanSession,
  type ScanOcrEngine,
} from './scan-session'

function blankFrame(): PixelFrame {
  return createPixelFrame(1920, 1080, [30, 30, 32, 255])
}

function fakeGrid(): DetectedGrid {
  return {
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
}

function fakeCell(row: number, col: number, occupied = true): DetectedCell {
  return {
    row,
    col,
    bounds: {
      x: 100 + (col - 1) * 60,
      y: 100 + (row - 1) * 60,
      width: 60,
      height: 60,
    },
    occupancy: {
      occupied,
      fillRatio: occupied ? 0.5 : 0,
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
}

function structureWithCell(
  row: number,
  col: number,
  occupied = true,
  confidence?: number,
): FrameStructure {
  const base = fakeGrid()
  const grid = confidence === undefined ? base : { ...base, confidence }
  return { grid, selectedCell: fakeCell(row, col, occupied) }
}

interface FakeCall {
  readonly frame: PixelFrame
}

type Responder = (callIndex: number) => Promise<string> | string

function fakeOcrEngine(respond: Responder): {
  engine: ScanOcrEngine
  calls: FakeCall[]
} {
  const calls: FakeCall[] = []
  return {
    calls,
    engine: {
      recognize(frame) {
        const index = calls.length
        calls.push({ frame })
        return Promise.resolve(respond(index)).then((text) => ({ text }))
      },
    },
  }
}

function scriptedOcr(): {
  engine: ScanOcrEngine
  calls: FakeCall[]
  respond: (text: string) => void
  pendingCount: () => number
} {
  const calls: FakeCall[] = []
  const pending: ((text: string) => void)[] = []
  const scripted: string[] = []
  const engine: ScanOcrEngine = {
    recognize(frame) {
      calls.push({ frame })
      const ready = scripted.shift()
      if (ready !== undefined) return Promise.resolve({ text: ready })
      return new Promise((resolve) => {
        pending.push((text) => resolve({ text }))
      })
    },
  }
  return {
    engine,
    calls,
    respond(text) {
      const resolve = pending.shift()
      if (resolve !== undefined) resolve(text)
      else scripted.push(text)
    },
    pendingCount: () => pending.length,
  }
}

const GENE_TEXT = 'Genetics GYXWWX'

describe('ScanSession', () => {
  test('does not start OCR for grids below the structural confidence gate', async () => {
    const fake = fakeOcrEngine(() => GENE_TEXT)
    const session = new ScanSession({ ocr: fake.engine })
    const frame = blankFrame()
    const weak = structureWithCell(1, 1, true, SCAN_MIN_GRID_CONFIDENCE - 0.05)

    session.observeFrame(frame, weak, 0)
    session.observeFrame(frame, weak, 0)
    session.observeFrame(frame, weak, 0)
    expect(fake.calls.length).toBe(0)
    expect(session.getState().reading).toBeNull()

    const strong = structureWithCell(
      1,
      1,
      true,
      SCAN_MIN_GRID_CONFIDENCE + 0.05,
    )
    session.observeFrame(frame, strong, 0)
    expect(fake.calls.length).toBeGreaterThan(0)
    await session.whenIdle()
    session.dispose()
  })

  test('does not start OCR for unknown/unsupported chest grids', () => {
    const fake = fakeOcrEngine(() => GENE_TEXT)
    const session = new ScanSession({ ocr: fake.engine })
    const frame = blankFrame()
    const structure = structureWithCell(1, 1, true, 0.99)
    const unknown: FrameStructure = {
      ...structure,
      grid: { ...structure.grid!, kind: 'unknown', rows: 2, format: '2x6' },
    }

    session.observeFrame(frame, unknown, 0)
    session.observeFrame(frame, unknown, 0)
    session.observeFrame(frame, unknown, 0)
    expect(fake.calls.length).toBe(0)
    expect(session.getState().reading).toBeNull()

    for (const kind of [
      'small-stash',
      'small-wooden-box',
      'large-wooden-box',
    ] as const) {
      const supported: FrameStructure = {
        ...structure,
        grid: { ...structure.grid!, kind },
      }
      session.observeFrame(frame, supported, 0)
    }
    expect(fake.calls.length).toBeGreaterThan(0)
    session.dispose()
  })

  test('honours an injected minimum grid confidence', () => {
    const fake = fakeOcrEngine(() => GENE_TEXT)
    const session = new ScanSession({
      ocr: fake.engine,
      minGridConfidence: 0.95,
    })
    const frame = blankFrame()
    const structure = structureWithCell(1, 1, true, 0.9)

    session.observeFrame(frame, structure, 0)
    session.observeFrame(frame, structure, 0)
    expect(fake.calls.length).toBe(0)
    session.dispose()
  })

  test('keeps one OCR cycle in flight across ticks', async () => {
    const fake = scriptedOcr()
    const session = new ScanSession({ ocr: fake.engine })
    const frame = blankFrame()
    const structure = structureWithCell(1, 1)

    session.observeFrame(frame, structure, 0)
    session.observeFrame(frame, structure, 0)
    session.observeFrame(frame, structure, 0)
    expect(fake.calls.length).toBe(1)

    fake.respond(GENE_TEXT)
    fake.respond('x2')
    await session.whenIdle()
    // Gene + quantity are sequential inside the same cycle.
    expect(fake.calls.length).toBe(2)
    session.dispose()
  })

  test('accepts a stable reading after exactly three matching ticks', async () => {
    const fake = fakeOcrEngine((index) => (index % 2 === 0 ? GENE_TEXT : 'x2'))
    const events: string[] = []
    const session = new ScanSession({
      ocr: fake.engine,
      onEvent: (event) => events.push(`${event.type}:${event.key}`),
    })
    const frame = blankFrame()
    const structure = structureWithCell(1, 1)

    session.observeFrame(frame, structure, 0)
    await session.whenIdle()
    expect(session.getState().reading?.genes).toBe('GYXWWX')
    expect(session.getState().reading?.quantity).toBe(2)

    session.observeFrame(frame, structure, 0)
    expect(session.getState().pendingCount).toBe(1)
    session.observeFrame(frame, structure, 0)
    expect(session.getState().pendingCount).toBe(2)
    expect(events).toEqual([])
    session.observeFrame(frame, structure, 0)
    expect(events).toEqual(['accepted:GYXWWX@1,1'])
    await session.whenIdle()
    session.dispose()
  })

  test('discards OCR results when the selected cell moves mid-flight', async () => {
    const fake = scriptedOcr()
    const session = new ScanSession({ ocr: fake.engine })
    const frame = blankFrame()

    session.observeFrame(frame, structureWithCell(1, 1), 0)
    // Move to another cell before the gene OCR result returns.
    session.observeFrame(frame, structureWithCell(2, 3), 0)
    fake.respond(GENE_TEXT)
    await session.whenIdle()
    expect(session.getState().reading).toBeNull()
    expect(session.getState().pendingCount).toBe(0)
    session.dispose()
  })

  test('discards OCR when the sighting is interrupted and restored at the same cell', async () => {
    const fake = scriptedOcr()
    const events: string[] = []
    const session = new ScanSession({
      ocr: fake.engine,
      onEvent: (event) => events.push(event.type),
    })
    const frame = blankFrame()
    const plant = structureWithCell(1, 1)

    session.observeFrame(frame, plant, 0)
    // Move away and back to the same cell before gene OCR resolves.
    session.observeFrame(frame, structureWithCell(2, 3), 0)
    session.observeFrame(frame, plant, 0)
    fake.respond(GENE_TEXT)
    await session.whenIdle()
    expect(session.getState().reading).toBeNull()
    expect(session.getState().pendingCount).toBe(0)

    // An uninterrupted new cycle still validates: positive control.
    session.observeFrame(frame, plant, 0)
    fake.respond(GENE_TEXT)
    fake.respond('x2')
    await session.whenIdle()
    expect(session.getState().reading?.genes).toBe('GYXWWX')
    expect(session.getState().reading?.quantity).toBe(2)
    session.dispose()
  })

  test('discards OCR when the cell disappears and reappears mid-flight', async () => {
    const fake = scriptedOcr()
    const session = new ScanSession({ ocr: fake.engine })
    const frame = blankFrame()
    const plant = structureWithCell(1, 1)
    const deselected: FrameStructure = {
      grid: fakeGrid(),
      selectedCell: null,
    }

    session.observeFrame(frame, plant, 0)
    // Selection lost, then the same cell selected again before OCR resolves.
    session.observeFrame(frame, deselected, 0)
    session.observeFrame(frame, plant, 0)
    fake.respond(GENE_TEXT)
    await session.whenIdle()
    expect(session.getState().reading).toBeNull()
    expect(session.getState().pendingCount).toBe(0)
    session.dispose()
  })

  test('discards OCR when the grid is lost and regained mid-flight', async () => {
    const fake = scriptedOcr()
    const session = new ScanSession({ ocr: fake.engine })
    const frame = blankFrame()
    const plant = structureWithCell(1, 1)

    session.observeFrame(frame, plant, 0)
    // Grid loss (no structure at all), then regain before OCR resolves.
    session.observeFrame(frame, null, 0)
    session.observeFrame(frame, plant, 0)
    fake.respond(GENE_TEXT)
    await session.whenIdle()
    expect(session.getState().reading).toBeNull()
    expect(session.getState().pendingCount).toBe(0)
    session.dispose()
  })

  // Regression harness for the post-completion freshness race: the first
  // OCR cycle completes uninterrupted and writes a reading, stability
  // starts pending and a second OCR cycle is in flight, then the sighting
  // is interrupted and restored before that second cycle resolves. The old
  // completed reading must never feed stability, acceptance, duplicate
  // events or the validated scan state in the new sighting; only a fresh
  // OCR cycle in the new sighting may validate.
  async function expectPostCompletionInterruptionStale(
    interruption: FrameStructure | null,
  ): Promise<void> {
    const fake = scriptedOcr()
    const events: string[] = []
    const session = new ScanSession({
      ocr: fake.engine,
      onEvent: (event) => events.push(event.type),
    })
    const frame = blankFrame()
    const plant = structureWithCell(1, 1)

    // First OCR cycle completes uninterrupted at row 1/col 1.
    session.observeFrame(frame, plant, 0)
    fake.respond(GENE_TEXT)
    fake.respond('x2')
    await session.whenIdle()
    expect(session.getState().reading?.genes).toBe('GYXWWX')

    // Stability starts pending; a second OCR cycle is now in flight.
    session.observeFrame(frame, plant, 0)
    expect(session.getState().pendingCount).toBe(1)
    expect(fake.pendingCount()).toBe(1)

    // The sighting is interrupted and the same row/col returns before the
    // second OCR cycle resolves.
    session.observeFrame(frame, interruption, 0)
    session.observeFrame(frame, plant, 0)

    // The stale completed reading must not feed stability in the new
    // sighting, must not be presented as the current validated reading,
    // and must not emit accepted/duplicate events — even after enough
    // ticks to accept three times over.
    for (let tick = 0; tick < 6; tick += 1) {
      session.observeFrame(frame, plant, 0)
    }
    expect(events).toEqual([])
    expect(session.getState().pendingCount).toBe(0)
    expect(session.getState().reading).toBeNull()

    // The interrupted second cycle is epoch-invalidated on resolution.
    fake.respond(GENE_TEXT)
    await session.whenIdle()
    expect(session.getState().reading).toBeNull()
    expect(events).toEqual([])

    // Positive control: a fresh uninterrupted OCR cycle in the new
    // sighting validates and accepts normally.
    session.observeFrame(frame, plant, 0)
    fake.respond(GENE_TEXT)
    fake.respond('x2')
    await session.whenIdle()
    expect(session.getState().reading?.genes).toBe('GYXWWX')
    expect(session.getState().reading?.quantity).toBe(2)
    for (let tick = 0; tick < 3; tick += 1) {
      session.observeFrame(frame, plant, 0)
    }
    expect(events).toEqual(['accepted'])
    session.dispose()
  }

  test('stale completed reading does not feed stability after deselect-reselect', async () => {
    const deselected: FrameStructure = {
      grid: fakeGrid(),
      selectedCell: null,
    }
    await expectPostCompletionInterruptionStale(deselected)
  })

  test('stale completed reading does not feed stability after move-away-back', async () => {
    await expectPostCompletionInterruptionStale(structureWithCell(2, 3))
  })

  test('stale completed reading does not feed stability after grid-loss-regain', async () => {
    await expectPostCompletionInterruptionStale(null)
  })

  test('stale completed reading does not feed stability after a one-tick grid flicker', async () => {
    // A single-tick flicker (structure present, grid momentarily absent)
    // is still an interruption: the sighting epoch must change.
    const flicker: FrameStructure = { grid: null, selectedCell: null }
    await expectPostCompletionInterruptionStale(flicker)
  })

  test('discards OCR interrupted during the quantity stage', async () => {
    const fake = scriptedOcr()
    const session = new ScanSession({ ocr: fake.engine })
    const frame = blankFrame()
    const plant = structureWithCell(1, 1)

    session.observeFrame(frame, plant, 0)
    // Gene OCR resolves uninterrupted; the quantity OCR is now in flight.
    fake.respond(GENE_TEXT)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fake.pendingCount()).toBe(1)
    // Deselect and reselect before the quantity OCR resolves.
    session.observeFrame(frame, { grid: fakeGrid(), selectedCell: null }, 0)
    session.observeFrame(frame, plant, 0)
    fake.respond('x2')
    await session.whenIdle()
    expect(session.getState().reading).toBeNull()
    expect(session.getState().pendingCount).toBe(0)
    session.dispose()
  })

  test('accepts an uninterrupted sighting once OCR resolves', async () => {
    const fake = scriptedOcr()
    const events: string[] = []
    const session = new ScanSession({
      ocr: fake.engine,
      onEvent: (event) => events.push(event.type),
    })
    const frame = blankFrame()
    const plant = structureWithCell(1, 1)

    session.observeFrame(frame, plant, 0)
    // Continuous sighting while OCR is in flight.
    session.observeFrame(frame, plant, 0)
    session.observeFrame(frame, plant, 0)
    fake.respond(GENE_TEXT)
    fake.respond('x2')
    await session.whenIdle()
    expect(session.getState().reading?.genes).toBe('GYXWWX')
    expect(session.getState().reading?.quantity).toBe(2)

    for (let tick = 0; tick < 3; tick += 1) {
      session.observeFrame(frame, plant, 0)
    }
    expect(events).toEqual(['accepted'])
    fake.respond(GENE_TEXT)
    fake.respond('x2')
    await session.whenIdle()
    session.dispose()
  })

  test('discards in-flight OCR after a capture source switch', async () => {
    const fake = scriptedOcr()
    const session = new ScanSession({ ocr: fake.engine })
    const frame = blankFrame()
    const structure = structureWithCell(1, 1)

    session.observeFrame(frame, structure, 0)
    // Same cell, but the capture generation changed: source switched.
    session.observeFrame(frame, structure, 1)
    fake.respond(GENE_TEXT)
    await session.whenIdle()
    expect(session.getState().reading).toBeNull()
    session.dispose()
  })

  test('blank gene band clears the reading and resets stability', async () => {
    let blank = false
    const fake = fakeOcrEngine((index) => {
      if (index % 2 === 1) return 'x2'
      return blank ? 'no text here at all' : GENE_TEXT
    })
    const session = new ScanSession({ ocr: fake.engine })
    const frame = blankFrame()
    const structure = structureWithCell(1, 1)

    session.observeFrame(frame, structure, 0)
    await session.whenIdle()
    session.observeFrame(frame, structure, 0)
    expect(session.getState().pendingCount).toBe(1)

    // Next cycle reads a blank band: the reading must clear.
    await session.whenIdle()
    blank = true
    session.observeFrame(frame, structure, 0)
    await session.whenIdle()
    expect(session.getState().reading).toBeNull()
    session.observeFrame(frame, structure, 0)
    expect(session.getState().pendingCount).toBe(0)
    expect(session.getState().pendingKey).toBeNull()
    session.dispose()
  })

  test('assumes quantity 1 for an occupied cell with no readable count', async () => {
    const fake = fakeOcrEngine((index) =>
      index % 2 === 0 ? GENE_TEXT : 'unreadable noise',
    )
    const session = new ScanSession({ ocr: fake.engine })
    session.observeFrame(blankFrame(), structureWithCell(1, 1, true), 0)
    await session.whenIdle()
    expect(session.getState().reading?.quantity).toBe(1)
    session.dispose()
  })

  test('does not assume quantity for an empty cell', async () => {
    const fake = fakeOcrEngine(() => GENE_TEXT)
    const session = new ScanSession({ ocr: fake.engine })
    session.observeFrame(blankFrame(), structureWithCell(1, 1, false), 0)
    await session.whenIdle()
    expect(session.getState().reading?.quantity).toBeNull()
    session.dispose()
  })

  test('emits a duplicate event when a stable key was already accepted', async () => {
    const fake = fakeOcrEngine((index) => (index % 2 === 0 ? GENE_TEXT : 'x2'))
    const events: string[] = []
    const session = new ScanSession({
      ocr: fake.engine,
      onEvent: (event) => events.push(event.type),
    })
    const frame = blankFrame()
    const plant = structureWithCell(1, 1)
    const blank = { grid: fakeGrid(), selectedCell: null }

    session.observeFrame(frame, plant, 0)
    await session.whenIdle()
    for (let tick = 0; tick < 3; tick += 1) {
      session.observeFrame(frame, plant, 0)
    }
    expect(events).toEqual(['accepted'])
    await session.whenIdle()

    // Move away (blank resets pending) then return to the same plant. The
    // pre-interruption reading is stale and must not feed stability: only
    // after a fresh OCR cycle completes in the new sighting can the
    // stability machine progress.
    session.observeFrame(frame, blank, 0)
    await session.whenIdle()
    session.observeFrame(frame, plant, 0)
    // The fresh OCR cycle is still in flight: no stability progress yet.
    expect(session.getState().pendingCount).toBe(0)
    await session.whenIdle()
    expect(session.getState().reading?.genes).toBe('GYXWWX')
    for (let tick = 0; tick < 3; tick += 1) {
      session.observeFrame(frame, plant, 0)
    }
    expect(events).toEqual(['accepted', 'duplicate'])
    session.dispose()
  })

  test('reset clears accepted scans and allows re-acceptance', async () => {
    const fake = fakeOcrEngine((index) => (index % 2 === 0 ? GENE_TEXT : 'x2'))
    const events: string[] = []
    const session = new ScanSession({
      ocr: fake.engine,
      onEvent: (event) => events.push(event.type),
    })
    const frame = blankFrame()
    const plant = structureWithCell(1, 1)

    session.observeFrame(frame, plant, 0)
    await session.whenIdle()
    for (let tick = 0; tick < 3; tick += 1) {
      session.observeFrame(frame, plant, 0)
    }
    expect(events).toEqual(['accepted'])
    await session.whenIdle()

    session.reset()
    expect(session.getState().events).toEqual([])
    expect(session.getState().acceptedKeys.size).toBe(0)
    expect(session.getState().reading).toBeNull()

    session.observeFrame(frame, plant, 0)
    await session.whenIdle()
    for (let tick = 0; tick < 3; tick += 1) {
      session.observeFrame(frame, plant, 0)
    }
    expect(events).toEqual(['accepted', 'accepted'])
    session.dispose()
  })

  test('reset invalidates in-flight OCR results', async () => {
    const fake = scriptedOcr()
    const session = new ScanSession({ ocr: fake.engine })
    const frame = blankFrame()
    const structure = structureWithCell(1, 1)

    session.observeFrame(frame, structure, 0)
    session.reset()
    fake.respond(GENE_TEXT)
    await session.whenIdle()
    expect(session.getState().reading).toBeNull()
    session.dispose()
  })

  test('does not record OCR errors for an already-interrupted sighting', async () => {
    let rejectOcr: (error: Error) => void = () => undefined
    const engine: ScanOcrEngine = {
      recognize: () =>
        new Promise((_resolve, reject) => {
          rejectOcr = reject
        }),
    }
    const session = new ScanSession({ ocr: engine })
    const frame = blankFrame()
    const plant = structureWithCell(1, 1)

    session.observeFrame(frame, plant, 0)
    session.observeFrame(frame, { grid: fakeGrid(), selectedCell: null }, 0)
    rejectOcr(new Error('late boom'))
    await session.whenIdle()
    expect(session.getState().scanError).toBeNull()
    session.dispose()
  })

  test('records scan errors without crashing the pump', async () => {
    let fail = true
    const engine: ScanOcrEngine = {
      recognize: () =>
        fail
          ? Promise.reject(new Error('boom'))
          : Promise.resolve({ text: GENE_TEXT }),
    }
    const session = new ScanSession({ ocr: engine })
    const frame = blankFrame()
    const structure = structureWithCell(1, 1)

    session.observeFrame(frame, structure, 0)
    await session.whenIdle()
    expect(session.getState().scanError).toBe('boom')

    fail = false
    session.observeFrame(frame, structure, 0)
    await session.whenIdle()
    expect(session.getState().reading?.genes).toBe('GYXWWX')
    expect(session.getState().scanError).toBeNull()
    session.dispose()
  })
})
