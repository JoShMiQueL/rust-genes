import type { ScanTextParse } from './types'

const GENE_LETTER_PATTERN = 'GYHWX'
const GENETICS_LABEL_REPLACE_PATTERN =
  /(^|[^A-Z0-9_])GENETICS?(?=$|[^A-Z0-9_]|[GYHWX])/gi
const GENETICS_LABEL_PATTERN =
  /(^|[^A-Z0-9_])GENETICS?(?=$|[^A-Z0-9_]|[GYHWX])/i
const SIX_GENE_SEQUENCE_PATTERN =
  /(?<![GYHWX][^A-Z0-9]*)([GYHWX](?:[^A-Z0-9]*[GYHWX]){5})(?![GYHWX]|[^A-Z0-9]+[GYHWX])/
const MAX_SCANNED_QUANTITY = 1000

function withoutGeneticsLabels(text: string): string {
  return text.replace(GENETICS_LABEL_REPLACE_PATTERN, '$1 ')
}

function geneLetters(text: string): string {
  return text.replace(new RegExp(`[^${GENE_LETTER_PATTERN}]`, 'g'), '')
}

export function parseScannedGenes(text: string): string | null {
  const upper = text.toUpperCase()
  const labelless = withoutGeneticsLabels(upper)
  const sequence = labelless.match(SIX_GENE_SEQUENCE_PATTERN)
  if (sequence?.[1] !== undefined) {
    const letters = geneLetters(sequence[1])
    if (letters.length === 6) return letters
  }

  const letters = geneLetters(labelless)
  if (letters.length === 6) return letters
  return null
}

function quantityValue(raw: string): number | null {
  const value = Number.parseInt(raw, 10)
  if (value < 1 || value > MAX_SCANNED_QUANTITY) return null
  return value
}

export function parseScannedQuantity(text: string): number | null {
  const prefixed = text.match(/\bx\s*(\d{1,4})(?!\d)/i)
  if (prefixed?.[1] !== undefined) {
    return quantityValue(prefixed[1])
  }
  const bare = text.match(/\b(\d{1,2})\b/)
  if (bare?.[1] !== undefined) {
    return quantityValue(bare[1])
  }
  return null
}

export function hasGeneticsLabel(text: string): boolean {
  return GENETICS_LABEL_PATTERN.test(text)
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
