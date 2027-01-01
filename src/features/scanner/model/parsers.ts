import type { ScanTextParse } from './types'

const GENE_LETTER_PATTERN = 'GYHWX'

function withoutGeneticsLabels(text: string): string {
  return text.replace(/\bGENET[A-Z0-9_]*\b/g, ' ')
}

export function parseScannedGenes(text: string): string | null {
  const upper = text.toUpperCase()
  const labelless = withoutGeneticsLabels(upper)
  const separated = labelless.match(/[GYHWX](?:[^A-Z0-9]+[GYHWX]){5}/)
  if (separated) {
    const letters = separated[0].replace(
      new RegExp(`[^${GENE_LETTER_PATTERN}]`, 'g'),
      '',
    )
    if (letters.length === 6) return letters
  }

  const letters = labelless.replace(
    new RegExp(`[^${GENE_LETTER_PATTERN}]`, 'g'),
    '',
  )
  if (letters.length === 6) return letters
  if (letters.length > 6) return letters.slice(0, 6)
  return null
}

export function parseScannedQuantity(text: string): number | null {
  const prefixed = text.match(/[xX]\s*(\d{1,3})/)
  if (prefixed?.[1] !== undefined) {
    return Number.parseInt(prefixed[1], 10)
  }
  const bare = text.match(/\b(\d{1,2})\b/)
  if (bare?.[1] !== undefined) {
    return Number.parseInt(bare[1], 10)
  }
  return null
}

export function hasGeneticsLabel(text: string): boolean {
  return /\bGENET[A-Z0-9_]*\b/i.test(text)
}

export function parseScanText(
  geneText: string,
  quantityText = '',
): ScanTextParse {
  const genes = parseScannedGenes(geneText)
  const labelPresent = hasGeneticsLabel(geneText)
  return {
    present: labelPresent || genes !== null,
    labelPresent,
    genes,
    quantity: parseScannedQuantity(quantityText),
  }
}
