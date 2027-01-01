import {
  MATCH_MODES,
  PLANNER_SOLVER_VERSION,
  PLANT_KINDS,
  PLANTER_KINDS,
  buildOptions,
  canonicalizePool,
  formatGenome,
  parseGenome,
  parsePool,
  planterNeighbours,
  tryParseGenome,
  type MatchMode,
  type PlanOption,
  type PlantKind,
  type PlanterKind,
} from '../../../domain'
import {
  DEFAULT_GENERATIONS,
  GENERATIONS_MAX,
  GENERATIONS_MIN,
  type PlannerInputs,
  type PlannerNotice,
  type PlannerResult,
} from './types'

export { PLANNER_SOLVER_VERSION }

export interface GeneValidation {
  readonly genome: string | null
  readonly error: string | null
}

export interface TargetValidation {
  readonly target: string | null
  readonly normalized: string
  readonly error: string | null
}

export interface GenerationsValidation {
  readonly value: number
  readonly adjusted: boolean
  readonly error: string | null
}

export type CalculationOutcome =
  | {
      readonly ok: true
      readonly result: PlannerResult
      readonly notice: PlannerNotice
    }
  | {
      readonly ok: false
      readonly poolError: string | null
      readonly targetError: string | null
      readonly notice: PlannerNotice
    }

export function normalizeGeneInput(raw: string): string {
  return raw.trim().toUpperCase()
}

function validateGeneLetters(
  normalized: string,
  kind: 'gen' | 'objetivo',
): string | null {
  if (normalized.length === 0) {
    return kind === 'gen'
      ? 'Introduce un gen de 6 letras.'
      : 'Introduce un objetivo de 6 letras.'
  }
  if (normalized.length !== 6) {
    return `El ${kind} debe tener exactamente 6 letras (tiene ${normalized.length}).`
  }
  if (tryParseGenome(normalized) === null) {
    return `Solo se permiten las letras G, Y, H, W y X en el ${kind}.`
  }
  return null
}

export function validatePoolGene(
  raw: string,
  existingPool: readonly string[],
): GeneValidation {
  const normalized = normalizeGeneInput(raw)
  const error = validateGeneLetters(normalized, 'gen')
  if (error) return { genome: null, error }
  if (existingPool.some((gene) => normalizeGeneInput(gene) === normalized)) {
    return { genome: null, error: 'Ese gen ya está en el pool.' }
  }
  return { genome: normalized, error: null }
}

export function validateTarget(raw: string): TargetValidation {
  const normalized = normalizeGeneInput(raw)
  const error = validateGeneLetters(normalized, 'objetivo')
  return { target: error ? null : normalized, normalized, error }
}

export function clampGenerationsValue(
  raw: number | string,
): GenerationsValidation {
  if (typeof raw === 'string' && raw.trim() === '') {
    return {
      value: DEFAULT_GENERATIONS,
      adjusted: false,
      error: 'Introduce un número entero entre 1 y 12.',
    }
  }
  const numeric = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(numeric)) {
    return {
      value: DEFAULT_GENERATIONS,
      adjusted: false,
      error: 'Introduce un número entero entre 1 y 12.',
    }
  }
  const truncated = Math.trunc(numeric)
  const value = Math.min(GENERATIONS_MAX, Math.max(GENERATIONS_MIN, truncated))
  return { value, adjusted: value !== numeric, error: null }
}

export function canonicalPoolStrings(pool: readonly string[]): string[] {
  const genomes = pool
    .map((gene) => tryParseGenome(normalizeGeneInput(gene)))
    .filter((genome): genome is NonNullable<typeof genome> => genome !== null)
  return canonicalizePool(genomes).map(formatGenome)
}

export function buildInputKey(
  inputs: PlannerInputs,
  solverVersion: number = PLANNER_SOLVER_VERSION,
): string {
  const canonicalPool = canonicalPoolStrings(inputs.pool)
  const target = normalizeGeneInput(inputs.target)
  return [
    `solver=${solverVersion}`,
    `pool=${canonicalPool.join(',')}`,
    `target=${target}`,
    `generations=${inputs.generations}`,
    `matchMode=${inputs.matchMode}`,
    `planter=${inputs.planter}`,
  ].join('|')
}

function validatePoolInputs(pool: readonly string[]): {
  readonly ok: boolean
  readonly normalized: string[]
  readonly error: string | null
} {
  if (pool.length === 0) {
    return {
      ok: false,
      normalized: [],
      error: 'Añade al menos un gen al pool.',
    }
  }
  const normalized: string[] = []
  for (const raw of pool) {
    const check = validatePoolGene(raw, normalized)
    if (!check.genome) {
      return {
        ok: false,
        normalized: [],
        error: check.error ?? 'El pool contiene un gen no válido.',
      }
    }
    normalized.push(check.genome)
  }
  return { ok: true, normalized, error: null }
}

export function calculatePlan(inputs: PlannerInputs): CalculationOutcome {
  const targetValidation = validateTarget(inputs.target)
  const poolValidation = validatePoolInputs(inputs.pool)

  if (!targetValidation.target || !poolValidation.ok) {
    return {
      ok: false,
      poolError: poolValidation.error,
      targetError: targetValidation.error,
      notice: {
        tone: 'error',
        message: 'Revisa los campos marcados antes de calcular.',
      },
    }
  }

  const generationsValidation = clampGenerationsValue(inputs.generations)
  const generations = generationsValidation.error
    ? DEFAULT_GENERATIONS
    : generationsValidation.value
  const effectiveInputs: PlannerInputs = {
    ...inputs,
    pool: poolValidation.normalized,
    target: targetValidation.target,
    generations,
  }
  const poolGenomes = parsePool(poolValidation.normalized.join(' '))
  const targetGenome = parseGenome(targetValidation.target)
  const maxN = planterNeighbours(effectiveInputs.planter)
  const options: PlanOption[] = buildOptions(
    poolGenomes,
    targetGenome,
    generations,
    maxN,
    effectiveInputs.matchMode,
  )
  const result: PlannerResult = {
    inputKey: buildInputKey(effectiveInputs),
    solverVersion: PLANNER_SOLVER_VERSION,
    options,
    matchMode: effectiveInputs.matchMode,
    target: effectiveInputs.target,
    generations,
    planter: effectiveInputs.planter,
    poolSize: poolGenomes.length,
  }
  const notice: PlannerNotice =
    options.length === 0
      ? {
          tone: 'info',
          message:
            'Cálculo completado sin opciones. Prueba a añadir donantes, subir las generaciones o cambiar el objetivo o el modo.',
        }
      : {
          tone: 'success',
          message:
            options.length === 1
              ? 'Cálculo completado: 1 opción disponible.'
              : `Cálculo completado: ${options.length} opciones disponibles.`,
        }

  return { ok: true, result, notice }
}

export function isPlantKind(value: unknown): value is PlantKind {
  return (
    typeof value === 'string' &&
    (PLANT_KINDS as readonly string[]).includes(value)
  )
}

export function isPlanterKind(value: unknown): value is PlanterKind {
  return (
    typeof value === 'string' &&
    (PLANTER_KINDS as readonly string[]).includes(value)
  )
}

export function isMatchMode(value: unknown): value is MatchMode {
  return (
    typeof value === 'string' &&
    (MATCH_MODES as readonly string[]).includes(value)
  )
}
