import { describe, expect, it, mock } from 'bun:test'
import type { ScannerFrameSource, ScannerSourceKind } from './frame-source'
import {
  ScannerController,
  initialScannerControllerState,
} from './scanner-controller'
import { createPixelFrame, type FrameStructure, type PixelFrame } from './model'

class FakeSource implements ScannerFrameSource {
  readonly label = 'Fake source'
  started = 0
  stopped = 0
  frames: (PixelFrame | null)[] = []
  events: {
    ended: () => void
    error: (message: string) => void
  } | null = null

  constructor(
    readonly kind: ScannerSourceKind = 'simulation',
    private readonly startError: Error | null = null,
  ) {}

  setEventHandler(events: FakeSource['events']): void {
    this.events = events
  }

  start(): Promise<void> {
    this.started += 1
    if (this.startError !== null) return Promise.reject(this.startError)
    return Promise.resolve()
  }

  readFrame(): PixelFrame | null {
    if (this.frames.length > 0) return this.frames.shift() ?? null
    return createPixelFrame(2, 2)
  }

  stop(): Promise<void> {
    this.stopped += 1
    return Promise.resolve()
  }
}

function makeController(
  scanStructure?: (
    frame: PixelFrame,
  ) => FrameStructure | Promise<FrameStructure>,
) {
  const intervals = new Map<number, () => void>()
  let nextHandle = 1
  const controller = new ScannerController({
    cadenceMs: 10,
    ...(scanStructure === undefined ? {} : { scanStructure }),
    now: () => 100,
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
  return { controller, intervals }
}

async function flush(): Promise<void> {
  for (let index = 0; index < 8; index += 1) await Promise.resolve()
}

describe('ScannerController', () => {
  it('starts simulation and scans a frame at the configured cadence', async () => {
    const { controller, intervals } = makeController()
    const source = new FakeSource('simulation')
    await controller.start(source)
    ;[...intervals.values()][0]?.()
    await flush()
    expect(source.started).toBe(1)
    expect(controller.getState().phase).toBe('simulation')
    expect(controller.getState().scanCount).toBe(1)
    expect(controller.getState().scanning).toBe(false)
    expect(intervals.size).toBe(1)
    await controller.dispose()
  })

  it('uses requesting-permission before display capture becomes active', async () => {
    const { controller } = makeController()
    const source = new FakeSource('display')
    let release: () => void = () => undefined
    source.start = async () => {
      source.started += 1
      await new Promise<void>((resolve) => {
        release = resolve
      })
    }
    const pending = controller.start(source)
    await flush()
    expect(controller.getState().phase).toBe('requesting-permission')
    release()
    await pending
    await flush()
    expect(controller.getState().phase).toBe('capture-active')
    await controller.dispose()
  })

  it('keeps only one structure scan in flight', async () => {
    let resolveScan: (structure: FrameStructure) => void = () => undefined
    const scanStructure = mock(
      () =>
        new Promise<FrameStructure>((resolve) => {
          resolveScan = resolve
        }),
    )
    const { controller, intervals } = makeController(scanStructure)
    const source = new FakeSource('simulation')
    await controller.start(source)
    const tick = [...intervals.values()][0]
    expect(tick).toBeDefined()
    tick?.()
    tick?.()
    expect(scanStructure).toHaveBeenCalledTimes(1)
    resolveScan({ grid: null, selectedCell: null })
    await flush()
    tick?.()
    expect(scanStructure).toHaveBeenCalledTimes(2)
    await controller.dispose()
  })

  it('switches sources by stopping the previous source and resetting scan state', async () => {
    const { controller, intervals: controllerIntervals } = makeController()
    const first = new FakeSource('simulation')
    const second = new FakeSource('upload')
    await controller.start(first)
    ;[...controllerIntervals.values()][0]?.()
    await flush()
    expect(controller.getState().scanCount).toBe(1)
    await controller.start(second)
    expect(first.stopped).toBe(1)
    expect(second.started).toBe(1)
    expect(controller.getState().sourceKind).toBe('upload')
    expect(controller.getState().scanCount).toBe(0)
    expect(controller.getState().structure).toBeNull()
    await controller.dispose()
  })

  it('enters an explicit error state when capture permission is denied', async () => {
    const { controller } = makeController()
    const source = new FakeSource('display', new Error('denied'))
    await controller.start(source)
    expect(controller.getState().phase).toBe('error')
    expect(controller.getState().error).toBe('denied')
    await controller.reset()
    expect(controller.getState().error).toBeNull()
    // With no source active the orphaned error phase resets to idle.
    expect(controller.getState().phase).toBe('idle')
    await controller.dispose()
  })

  it('handles source stream end as a clean stop', async () => {
    const { controller } = makeController()
    const source = new FakeSource('display')
    await controller.start(source)
    const activeGeneration = controller.getState().captureGeneration
    source.events?.ended()
    await flush()
    expect(source.stopped).toBe(1)
    expect(controller.getState().phase).toBe('idle')
    expect(controller.getState().captureGeneration).toBeGreaterThan(
      activeGeneration,
    )
    expect(controller.getState().notice).toContain('stream stopped')
    await controller.dispose()
  })

  it('surfaces scan errors without overlapping later work', async () => {
    const { controller, intervals: controllerIntervals } = makeController(
      () => {
        throw new Error('bad pixels')
      },
    )
    const source = new FakeSource('simulation')
    await controller.start(source)
    ;[...controllerIntervals.values()][0]?.()
    await flush()
    expect(controller.getState().phase).toBe('error')
    expect(controller.getState().error).toBe('Scan failed: bad pixels')
    await controller.dispose()
  })

  it('announces empty frames while waiting for capture data', async () => {
    const { controller, intervals: controllerIntervals } = makeController()
    const source = new FakeSource('simulation')
    source.frames = [null]
    await controller.start(source)
    ;[...controllerIntervals.values()][0]?.()
    await flush()
    expect(controller.getState().emptyFrameCount).toBe(1)
    expect(controller.getState().notice).toBe('Waiting for the first frame.')
    await controller.dispose()
  })

  it('reset clears transient structure and counters without persisting results', async () => {
    const { controller, intervals: controllerIntervals } = makeController(
      () => ({
        grid: null,
        selectedCell: null,
      }),
    )
    const source = new FakeSource('simulation')
    await controller.start(source)
    ;[...controllerIntervals.values()][0]?.()
    await flush()
    expect(controller.getState().scanCount).toBe(1)
    await controller.reset()
    expect(controller.getState().scanCount).toBe(0)
    expect(controller.getState().frameCount).toBe(0)
    expect(controller.getState().frame).toBeNull()
    expect(controller.getState().structure).toBeNull()
    await controller.dispose()
  })

  it('initial state is idle and explicit', () => {
    expect(initialScannerControllerState.phase).toBe('idle')
    expect(initialScannerControllerState.error).toBeNull()
  })
})
