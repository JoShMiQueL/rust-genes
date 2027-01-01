export const SLOTS = 6 as const
export const GENE_COUNT = 5 as const
export const MAX_NEIGHBOURS = 8 as const

export const GENE_CHARS = ['G', 'Y', 'H', 'W', 'X'] as const

export type GeneChar = (typeof GENE_CHARS)[number]
export type GeneIndex = 0 | 1 | 2 | 3 | 4
export type SlotIndex = 0 | 1 | 2 | 3 | 4 | 5

export const MATCH_MODES = ['exact', 'any-order'] as const
export type MatchMode = (typeof MATCH_MODES)[number]
export const DEFAULT_MATCH_MODE: MatchMode = 'exact'

export const MATCH_MODE_LABELS = {
  exact: 'Exacto por posición',
  'any-order': 'Cualquier orden',
} as const satisfies Record<MatchMode, string>

export const MATCH_MODE_DESCRIPTIONS = {
  exact: 'Prioriza que cada letra quede en su slot exacto.',
  'any-order':
    'Prioriza el multiconjunto de letras: el orden de los slots no importa.',
} as const satisfies Record<MatchMode, string>

export const GENE_INDICES: readonly GeneIndex[] = [0, 1, 2, 3, 4]
export const SLOT_INDICES: readonly SlotIndex[] = [0, 1, 2, 3, 4, 5]

export const GENE_INDEX_BY_CHAR: Readonly<Record<GeneChar, GeneIndex>> = {
  G: 0,
  Y: 1,
  H: 2,
  W: 3,
  X: 4,
}

export type Genome = readonly [
  GeneIndex,
  GeneIndex,
  GeneIndex,
  GeneIndex,
  GeneIndex,
  GeneIndex,
]
