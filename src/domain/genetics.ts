import {
  DEFAULT_MATCH_MODE,
  GENE_CHARS,
  GENE_INDICES,
  GENE_INDEX_BY_CHAR,
  SLOTS,
  SLOT_INDICES,
  type GeneChar,
  type GeneIndex,
  type Genome,
  type MatchMode,
  type SlotIndex,
} from './types'

export const JUNK_GENOME: Genome = [4, 4, 4, 4, 4, 4]

export const GENOME_PARSE_ERROR_KINDS = ['length', 'gene'] as const
export type GenomeParseErrorKind = (typeof GENOME_PARSE_ERROR_KINDS)[number]

export class GenomeParseError extends Error {
  readonly kind: GenomeParseErrorKind
  readonly input: string

  constructor(kind: GenomeParseErrorKind, input: string) {
    super(
      kind === 'length'
        ? `Genome must be exactly ${SLOTS} characters long, got ${input.length}`
        : `Genome contains an invalid gene in "${input}"`,
    )
    this.name = 'GenomeParseError'
    this.kind = kind
    this.input = input
  }
}

function letterIndex(char: string | undefined): GeneIndex {
  if (char !== undefined && Object.hasOwn(GENE_INDEX_BY_CHAR, char)) {
    return GENE_INDEX_BY_CHAR[char as GeneChar]
  }
  throw new GenomeParseError('gene', char ?? '')
}

export function parseGenome(input: string): Genome {
  if (input.length !== SLOTS) {
    throw new GenomeParseError('length', input)
  }
  const g0 = letterIndex(input[0])
  const g1 = letterIndex(input[1])
  const g2 = letterIndex(input[2])
  const g3 = letterIndex(input[3])
  const g4 = letterIndex(input[4])
  const g5 = letterIndex(input[5])
  return [g0, g1, g2, g3, g4, g5]
}

export function tryParseGenome(input: string): Genome | null {
  try {
    return parseGenome(input)
  } catch {
    return null
  }
}

export function formatGenome(genome: Genome): string {
  let out = ''
  for (const slot of SLOT_INDICES) {
    out += GENE_CHARS[genome[slot]]
  }
  return out
}

export function genomesEqual(a: Genome, b: Genome): boolean {
  for (const slot of SLOT_INDICES) {
    if (a[slot] !== b[slot]) return false
  }
  return true
}

export function matches(genome: Genome, target: Genome): number {
  let count = 0
  for (const slot of SLOT_INDICES) {
    if (genome[slot] === target[slot]) count += 1
  }
  return count
}

export function countLetter(genome: Genome, letter: GeneIndex): number {
  let count = 0
  for (const slot of SLOT_INDICES) {
    if (genome[slot] === letter) count += 1
  }
  return count
}

export function multisetOverlap(genome: Genome, target: Genome): number {
  let overlap = 0
  for (const letter of GENE_INDICES) {
    const a = countLetter(genome, letter)
    const b = countLetter(target, letter)
    overlap += a < b ? a : b
  }
  return overlap
}

export function genomeKey(genome: Genome): number {
  let key = 0
  for (const slot of SLOT_INDICES) {
    key = key * 8 + genome[slot]
  }
  return key
}

export function matchScore(
  genome: Genome,
  target: Genome,
  mode: MatchMode = DEFAULT_MATCH_MODE,
): number {
  return mode === 'any-order'
    ? multisetOverlap(genome, target)
    : matches(genome, target)
}

export function isGoalReached(
  genome: Genome,
  target: Genome,
  mode: MatchMode = DEFAULT_MATCH_MODE,
): boolean {
  return matchScore(genome, target, mode) === SLOTS
}

export function isGreen(index: GeneIndex): boolean {
  return index <= 2
}

export function weight10(index: GeneIndex): number {
  return isGreen(index) ? 6 : 10
}

export function crossbreedSlot(
  centre: Genome,
  neighbours: readonly Genome[],
  slot: SlotIndex,
): GeneIndex {
  const totals: [number, number, number, number, number] = [0, 0, 0, 0, 0]
  let lead: GeneIndex = 0
  let leadTotal = 0
  let any = false

  for (const neighbour of neighbours) {
    const letter = neighbour[slot]
    totals[letter] += weight10(letter)
    if (totals[letter] > leadTotal) {
      lead = letter
      leadTotal = totals[letter]
      any = true
    }
  }

  if (any && leadTotal > weight10(centre[slot])) {
    return lead
  }
  return centre[slot]
}

export function crossbreed(
  centre: Genome,
  neighbours: readonly Genome[],
): Genome {
  return [
    crossbreedSlot(centre, neighbours, 0),
    crossbreedSlot(centre, neighbours, 1),
    crossbreedSlot(centre, neighbours, 2),
    crossbreedSlot(centre, neighbours, 3),
    crossbreedSlot(centre, neighbours, 4),
    crossbreedSlot(centre, neighbours, 5),
  ]
}
