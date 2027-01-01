import { discoverScannerCorpus } from './inventory'
import {
  evaluateScannerCorpusOcr,
  formatScannerCorpusOcrSummary,
  loadScannerCorpusOcrEngine,
  releaseScannerCorpusOcrEngine,
} from './ocr'
import { evaluateStructuralCorpus, formatCorpusSummary } from './structural'

const includeOcr = process.argv.includes('--ocr')
const inventory = discoverScannerCorpus()

if (!inventory.present) {
  console.error(
    'Scanner corpus is missing. This command is owner-local; CI uses the skippable Bun tests instead.',
  )
  process.exit(1)
}
if (inventory.errors.length > 0) {
  console.error('Scanner corpus metadata is invalid:')
  for (const error of inventory.errors) console.error(`- ${error}`)
  process.exit(1)
}

console.log(
  `inventory: large-verified=${inventory.largeVerified.length} large-ocr-review=${inventory.largeOcrReview.length} grid-verified=${inventory.gridVerified.length} grid-negative=${inventory.gridNegative.length}`,
)
const structural = evaluateStructuralCorpus(inventory)
console.log(formatCorpusSummary(structural))
const structuralFailures = structural.filter((result) => !result.passed)
for (const failure of structuralFailures) {
  console.error(`${failure.className} ${failure.id}: ${failure.details}`)
}
let failed = structuralFailures.length

if (includeOcr) {
  const engine = await loadScannerCorpusOcrEngine()
  try {
    const ocr = await evaluateScannerCorpusOcr(inventory, engine, [
      ...inventory.largeVerified,
      ...inventory.largeOcrReview,
    ])
    console.log(formatScannerCorpusOcrSummary(ocr))
    for (const failure of ocr.filter((result) => !result.passed)) {
      console.error(
        `${failure.id}: genes ${failure.genesActual ?? 'none'}/${failure.genesExpected}, quantity ${failure.quantityActual ?? 'none'}/${failure.quantityExpected}, raw=${JSON.stringify(failure.geneText)}/${JSON.stringify(failure.quantityText)}`,
      )
    }
    failed += ocr.filter((result) => !result.passed).length
  } finally {
    await releaseScannerCorpusOcrEngine(engine)
  }
}

if (failed > 0) {
  console.error(`scanner corpus failed: ${failed} golden checks failed`)
  process.exit(1)
}
console.log('scanner corpus passed')
