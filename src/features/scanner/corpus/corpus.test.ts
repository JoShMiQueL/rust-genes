import { describe, expect, test } from 'bun:test'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { createPixelFrame, fillFrameRect } from '../model'
import { discoverScannerCorpus } from './inventory'
import {
  evaluateScannerCorpusOcr,
  formatScannerCorpusOcrSummary,
  loadScannerCorpusOcrEngine,
  releaseScannerCorpusOcrEngine,
} from './ocr'
import {
  evaluateNegativeCapture,
  evaluateStructuralCorpus,
  formatCorpusSummary,
  type ScannerCorpusCheckResult,
  type ScannerCorpusStructuralClass,
} from './structural'

const inventory = discoverScannerCorpus()
const corpusRequired = process.env.SCANNER_CORPUS_REQUIRED === '1'
let structuralResults: readonly ScannerCorpusCheckResult[] | null = null

function allStructuralResults(): readonly ScannerCorpusCheckResult[] {
  structuralResults ??= evaluateStructuralCorpus(inventory)
  return structuralResults
}

function resultsIn(
  className: ScannerCorpusStructuralClass,
): ScannerCorpusCheckResult[] {
  return allStructuralResults().filter(
    (result) => result.className === className,
  )
}

function expectNoFailures(results: readonly ScannerCorpusCheckResult[]): void {
  console.log(formatCorpusSummary(results))
  expect(
    results
      .filter((result) => !result.passed)
      .map((result) => `${result.id}: ${result.details}`),
  ).toEqual([])
}

test('scanner corpus is absent cleanly or present with valid metadata', () => {
  expect(
    discoverScannerCorpus('definitely-missing-scanner-corpus').present,
  ).toBe(false)
  if (corpusRequired) {
    expect(inventory.present).toBe(true)
  }
  if (inventory.present) {
    expect(inventory.errors).toEqual([])
    expect(inventory.largeVerified.length).toBeGreaterThan(0)
    expect(inventory.gridVerified.length).toBeGreaterThan(0)
  }
})

test('scanner corpus annotation validation reports precise malformed metadata', () => {
  const root = mkdtempSync(join(tmpdir(), 'rust-genes-corpus-'))
  for (const directory of [
    'verified',
    'failed',
    'grids/verified',
    'grids/failed',
    'grids/annotations',
  ]) {
    mkdirSync(join(root, directory), { recursive: true })
  }
  writeFileSync(
    join(root, 'grids', 'verified', 'bad.png'),
    'not decoded by discovery',
  )
  writeFileSync(
    join(root, 'grids', 'annotations', 'bad.json'),
    JSON.stringify({
      schemaVersion: 1,
      image: 'bad.png',
      unexpected: true,
      capture: {
        width: 1920,
        height: 1080,
        uiScale: null,
        window: 'fullscreen',
        notes: ' malformed fixture',
      },
      grids: [
        {
          role: 'chest',
          kind: 'Small Stash',
          x: 1257,
          y: 823,
          w: 551,
          h: 92,
          cols: 6,
          rows: 1,
          selectedCell: { row: 2, col: 1 },
          selectedQuantity: 1,
        },
      ],
    }),
  )
  const malformed = discoverScannerCorpus(root)
  expect(malformed.present).toBe(true)
  expect(malformed.errors.join('\n')).toContain('.unexpected: unknown key')
  expect(malformed.errors.join('\n')).toContain('selectedCell: outside 1x6')
})

function makeCorpusRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'rust-genes-corpus-'))
  for (const directory of [
    'verified',
    'failed',
    'grids/verified',
    'grids/failed',
    'grids/annotations',
  ]) {
    mkdirSync(join(root, directory), { recursive: true })
  }
  return root
}

function writeAnnotationFixture(
  root: string,
  overrides: {
    readonly root?: Record<string, unknown>
    readonly grid?: Record<string, unknown>
  },
): void {
  writeFileSync(join(root, 'grids', 'verified', 'case.png'), 'fixture')
  const grid: Record<string, unknown> = {
    role: 'chest',
    kind: 'Small Stash',
    x: 1257,
    y: 823,
    w: 551,
    h: 92,
    cols: 6,
    rows: 1,
    selectedCell: { row: 1, col: 6 },
    selectedQuantity: 60,
    ...overrides.grid,
  }
  const annotation: Record<string, unknown> = {
    schemaVersion: 1,
    image: 'case.png',
    capture: {
      width: 1920,
      height: 1080,
      uiScale: null,
      window: 'fullscreen',
      notes: 'validation fixture',
    },
    grids: [grid],
    ...overrides.root,
  }
  writeFileSync(
    join(root, 'grids', 'annotations', 'case.json'),
    JSON.stringify(annotation),
  )
}

function annotationErrors(
  overrides: Parameters<typeof writeAnnotationFixture>[1],
): string {
  const root = makeCorpusRoot()
  writeAnnotationFixture(root, overrides)
  return discoverScannerCorpus(root).errors.join('\n')
}

describe('scanner corpus annotation schema-v1 validation', () => {
  test('accepts a valid schemaVersion-1 annotation and a valid legacy omission', () => {
    expect(annotationErrors({})).toBe('')
    const root = makeCorpusRoot()
    writeAnnotationFixture(root, {})
    const legacyRaw = JSON.parse(
      readFileSync(join(root, 'grids', 'annotations', 'case.json'), 'utf8'),
    ) as Record<string, unknown>
    delete legacyRaw.schemaVersion
    writeFileSync(
      join(root, 'grids', 'annotations', 'case.json'),
      JSON.stringify(legacyRaw),
    )
    expect(discoverScannerCorpus(root).errors).toEqual([])
  })

  test('rejects an explicit null or wrong-type schemaVersion', () => {
    for (const bad of [null, 2, '1', true]) {
      expect(annotationErrors({ root: { schemaVersion: bad } })).toContain(
        '.schemaVersion: expected 1 when present',
      )
    }
  })

  test('enforces selectedCell/selectedQuantity correspondence', () => {
    expect(
      annotationErrors({
        grid: { selectedCell: null, selectedQuantity: 60 },
      }),
    ).toContain('selectedQuantity: must be null when no chest cell is selected')
    expect(
      annotationErrors({
        grid: { selectedCell: { row: 1, col: 6 }, selectedQuantity: null },
      }),
    ).toContain(
      'selectedQuantity: expected 1..1000 when a chest cell is selected',
    )
    expect(
      annotationErrors({
        grid: { selectedCell: null, selectedQuantity: null },
      }),
    ).toBe('')
  })

  test('enforces integer non-negative in-bounds source-pixel geometry', () => {
    expect(annotationErrors({ grid: { x: -3 } })).toContain(
      'x/y must be non-negative integers',
    )
    expect(annotationErrors({ grid: { y: 12.5 } })).toContain(
      'x/y must be non-negative integers',
    )
    expect(annotationErrors({ grid: { w: 0 } })).toContain(
      'x/y must be non-negative integers',
    )
    expect(annotationErrors({ grid: { h: 2.5 } })).toContain(
      'x/y must be non-negative integers',
    )
    expect(annotationErrors({ grid: { x: 1900, w: 551 } })).toContain(
      'bounds exceed the declared 1920x1080 capture',
    )
    expect(annotationErrors({ grid: { y: 1000, h: 92 } })).toContain(
      'bounds exceed the declared 1920x1080 capture',
    )
  })
})

describe('scanner corpus negative evaluation strictness', () => {
  function encodeFramePng(
    frame: ReturnType<typeof createPixelFrame>,
    path: string,
  ): void {
    const png = new PNG({ width: frame.width, height: frame.height })
    png.data = Buffer.from(
      frame.data.buffer,
      frame.data.byteOffset,
      frame.data.byteLength,
    )
    writeFileSync(path, PNG.sync.write(png))
  }

  test('any detected grid fails a negative capture, including kind unknown', () => {
    const root = makeCorpusRoot()
    // Full two-row lattice: structurally real, but row count 2 is outside
    // the game container catalog, so detection reports kind unknown. A
    // negative capture must fail on it: production scan session gates
    // unknown kinds separately, and lattice structure here is still a
    // negative-capture false positive.
    const frame = createPixelFrame(1920, 1080, [70, 68, 64, 255])
    const x0 = 1257
    const y0 = 823
    const pitch = 92
    const cols = 6
    const line = [22, 21, 20, 255] as const
    for (let col = 0; col <= cols; col += 1) {
      fillFrameRect(
        frame,
        { x: x0 + col * pitch - 1, y: y0, width: 2, height: 2 * pitch + 1 },
        line,
      )
    }
    for (let row = 0; row <= 2; row += 1) {
      fillFrameRect(
        frame,
        { x: x0, y: y0 + row * pitch - 1, width: cols * pitch + 1, height: 2 },
        line,
      )
    }
    fillFrameRect(
      frame,
      { x: x0 + 5 * pitch + 3, y: y0 + 3, width: pitch - 6, height: pitch - 6 },
      [28, 91, 158, 255],
    )
    const latticePath = join(root, 'grids', 'failed', 'lattice.png')
    encodeFramePng(frame, latticePath)
    const lattice = evaluateNegativeCapture(latticePath, 'lattice.png')
    expect(lattice.details).toContain('unknown')
    expect(lattice.passed).toBe(false)

    const blankPath = join(root, 'grids', 'failed', 'blank.png')
    encodeFramePng(createPixelFrame(1920, 1080, [70, 68, 64, 255]), blankPath)
    expect(evaluateNegativeCapture(blankPath, 'blank.png').passed).toBe(true)
  })
})

describe.skipIf(!inventory.present)('scanner corpus structural goldens', () => {
  test('verified large-box filenames match grid and selected cell structure', () => {
    expectNoFailures(resultsIn('large-verified'))
  }, 20000)

  test('OCR-review large-box captures remain structurally valid', () => {
    expectNoFailures(resultsIn('large-ocr-review'))
  })

  test('annotated grid captures match kind, format, bounds and selection', () => {
    expectNoFailures(resultsIn('grid-verified'))
  })

  test('negative captures do not produce any detected grid', () => {
    expectNoFailures(resultsIn('grid-negative'))
  })

  test('representative captures remain invariant at 720p, 1440p and 4K resizes', () => {
    expectNoFailures(resultsIn('resize-invariance'))
  })

  test('representative captures tolerate moderate deterministic pixel noise', () => {
    expectNoFailures(resultsIn('noise-robustness'))
  })
})

describe.skipIf(!inventory.present)('scanner corpus OCR goldens', () => {
  test('OCR crop extraction and recognition match every large-box filename expectation', async () => {
    const engine = await loadScannerCorpusOcrEngine()
    try {
      const results = await evaluateScannerCorpusOcr(inventory, engine, [
        ...inventory.largeVerified,
        ...inventory.largeOcrReview,
      ])
      console.log(formatScannerCorpusOcrSummary(results))
      expect(
        results
          .filter((result) => !result.passed)
          .map(
            (result) =>
              `${result.id}: genes ${result.genesActual ?? 'none'}/${result.genesExpected}, quantity ${result.quantityActual ?? 'none'}/${result.quantityExpected}, raw=${JSON.stringify(result.geneText)}/${JSON.stringify(result.quantityText)}`,
          ),
      ).toEqual([])
    } finally {
      await releaseScannerCorpusOcrEngine(engine)
    }
  }, 20000)
})
