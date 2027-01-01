import type { MatchMode, PlantKind, PlanterKind } from '../../../domain'
import { createDefaultPlannerInputs } from './initial-state'
import {
  clampGenerationsValue,
  isMatchMode,
  isPlantKind,
  isPlanterKind,
  validatePoolGene,
  validateTarget,
} from './planner-engine'
import { GENERATIONS_MAX, GENERATIONS_MIN, type PlannerInputs } from './types'

export const PLANNER_STORAGE_KEY = 'rustgenes.app.v2'
export const PLANNER_SCHEMA_VERSION = 2 as const

export interface PlannerStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface PersistedPlannerEnvelope {
  readonly schemaVersion: 2
  readonly planner: {
    readonly pool: string[]
    readonly target: string
    readonly generations: number
    readonly plant: PlantKind
    readonly planter: PlanterKind
    readonly matchMode: MatchMode
  }
}

function resolveStorage(
  storage?: PlannerStorage | null,
): PlannerStorage | null {
  if (storage !== undefined) return storage
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage ?? null
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parsePlannerEnvelope(value: unknown): PlannerInputs | null {
  if (!isRecord(value)) return null
  if (value.schemaVersion !== PLANNER_SCHEMA_VERSION) return null
  const planner = value.planner
  if (!isRecord(planner)) return null

  const { pool, target, generations, plant, planter, matchMode } = planner
  if (!Array.isArray(pool)) return null
  const normalizedPool: string[] = []
  for (const item of pool) {
    if (typeof item !== 'string') return null
    const check = validatePoolGene(item, normalizedPool)
    if (!check.genome || check.genome !== item) return null
    normalizedPool.push(check.genome)
  }

  if (typeof target !== 'string') return null
  const targetCheck = validateTarget(target)
  if (!targetCheck.target || targetCheck.normalized !== target) return null

  if (
    typeof generations !== 'number' ||
    !Number.isInteger(generations) ||
    generations < GENERATIONS_MIN ||
    generations > GENERATIONS_MAX
  ) {
    return null
  }

  if (
    !isPlantKind(plant) ||
    !isPlanterKind(planter) ||
    !isMatchMode(matchMode)
  ) {
    return null
  }

  return {
    pool: normalizedPool,
    target,
    generations,
    plant,
    planter,
    matchMode,
  }
}

export function loadPlannerInputs(
  storage?: PlannerStorage | null,
): PlannerInputs {
  const targetStorage = resolveStorage(storage)
  if (!targetStorage) return createDefaultPlannerInputs()

  let raw: string | null
  try {
    raw = targetStorage.getItem(PLANNER_STORAGE_KEY)
  } catch {
    return createDefaultPlannerInputs()
  }
  if (raw === null) return createDefaultPlannerInputs()

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return createDefaultPlannerInputs()
  }
  return parsePlannerEnvelope(parsed) ?? createDefaultPlannerInputs()
}

export function savePlannerInputs(
  inputs: PlannerInputs,
  storage?: PlannerStorage | null,
): boolean {
  const targetStorage = resolveStorage(storage)
  if (!targetStorage) return false

  const targetCheck = validateTarget(inputs.target)
  if (!targetCheck.target) return false

  const normalizedPool: string[] = []
  for (const raw of inputs.pool) {
    const check = validatePoolGene(raw, normalizedPool)
    if (!check.genome) return false
    normalizedPool.push(check.genome)
  }

  const generationsCheck = clampGenerationsValue(inputs.generations)
  if (generationsCheck.error) return false
  if (
    !isPlantKind(inputs.plant) ||
    !isPlanterKind(inputs.planter) ||
    !isMatchMode(inputs.matchMode)
  ) {
    return false
  }

  const envelope: PersistedPlannerEnvelope = {
    schemaVersion: PLANNER_SCHEMA_VERSION,
    planner: {
      pool: normalizedPool,
      target: targetCheck.target,
      generations: generationsCheck.value,
      plant: inputs.plant,
      planter: inputs.planter,
      matchMode: inputs.matchMode,
    },
  }

  try {
    targetStorage.setItem(PLANNER_STORAGE_KEY, JSON.stringify(envelope))
    return true
  } catch {
    return false
  }
}
