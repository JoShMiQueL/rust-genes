import { describe, expect, test } from 'bun:test'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { discoverScannerCorpus } from './inventory'
import {
  evaluateScannerCorpusOcr,
  formatScannerCorpusOcrSummary,
  loadScannerCorpusOcrEngine,
  releaseScannerCorpusOcrEngine,
} from './ocr'
import {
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

  test('negative captures do not produce supported grids', () => {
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
