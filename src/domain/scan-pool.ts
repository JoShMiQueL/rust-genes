import { tryParseGenome } from './genetics'

// Pure mapping from a verified scanner reading to a planner pool entry.
// The domain stays scanner-agnostic: it receives plain reading data and
// never imports the scanner feature. The pool stores unique genome strings
// only, so the entry payload carries the normalized genome; the scanned
// quantity is part of the reading contract but has no pool representation
// (the planner pool is a set of donor genomes, not stacks).
export interface ScanReadingPoolInput {
  readonly genes: string | null
  readonly quantity: number | null
}

export interface ScanReadingPoolEntry {
  readonly genome: string
}

export function scanReadingPoolEntry(
  input: ScanReadingPoolInput,
): ScanReadingPoolEntry | null {
  if (input.genes === null) return null
  const normalized = input.genes.trim().toUpperCase()
  if (tryParseGenome(normalized) === null) return null
  return { genome: normalized }
}
