import {
  DEFAULT_MATCH_MODE,
  type MatchMode,
  type PlanOption,
  type PlantKind,
  type PlanterKind,
} from '../../../domain'

export { DEFAULT_MATCH_MODE }

export const DEFAULT_TARGET = 'GGGYYY'
export const DEFAULT_GENERATIONS = 6
export const DEFAULT_PLANT: PlantKind = 'Hemp'
export const DEFAULT_PLANTER: PlanterKind = 'Large3x3'

export const GENERATIONS_MIN = 1
export const GENERATIONS_MAX = 12
export const GENERATIONS_STEP = 1

export interface TargetPreset {
  readonly value: string
  readonly label: string
  readonly description: string
}

export const TARGET_PRESETS: readonly TargetPreset[] = [
  {
    value: 'GGGYYY',
    label: 'God clone',
    description: 'Classic target: 3 G and 3 Y.',
  },
  {
    value: 'GGYYYY',
    label: 'More harvest',
    description: 'Prioritizes G and Y for production.',
  },
  {
    value: 'GGGGYY',
    label: 'Faster',
    description: 'More G to speed up growth.',
  },
]

export interface PlannerInputs {
  readonly pool: readonly string[]
  readonly target: string
  readonly generations: number
  readonly plant: PlantKind
  readonly planter: PlanterKind
  readonly matchMode: MatchMode
}

export const PLANNER_NOTICE_TONES = [
  'info',
  'success',
  'warn',
  'error',
] as const
export type PlannerNoticeTone = (typeof PLANNER_NOTICE_TONES)[number]

export interface PlannerNotice {
  readonly tone: PlannerNoticeTone
  readonly message: string
}

export interface PlannerResult {
  readonly inputKey: string
  readonly solverVersion: number
  readonly options: readonly PlanOption[]
  readonly matchMode: MatchMode
  readonly target: string
  readonly generations: number
  readonly planter: PlanterKind
  readonly poolSize: number
}

export interface PlannerState {
  readonly inputs: PlannerInputs
  readonly poolDraft: string
  readonly poolError: string | null
  readonly targetError: string | null
  readonly generationsNotice: string | null
  readonly result: PlannerResult | null
  readonly selectedOptionIndex: number
  readonly currentStepIndex: number
  readonly notice: PlannerNotice | null
  readonly hydrated: boolean
  readonly pendingRecalculate: boolean
}

export interface PlannerActionBase {
  readonly type: string
}
