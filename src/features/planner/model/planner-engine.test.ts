import { describe, expect, it } from 'bun:test'
import {
  MATCH_MODES,
  MATCH_MODE_DESCRIPTIONS,
  MATCH_MODE_LABELS,
  PLANNER_SOLVER_VERSION,
  buildOptions,
  parseGenome,
  parsePool,
  planterNeighbours,
} from '../../../domain'
import { createDefaultPlannerInputs } from './initial-state'
import {
  PLANNER_SOLVER_VERSION as ENGINE_SOLVER_VERSION,
  buildInputKey,
  calculatePlan,
  canonicalPoolStrings,
  clampGenerationsValue,
  isMatchMode,
  isPlantKind,
  isPlanterKind,
  normalizeGeneInput,
  validatePoolGene,
  validateTarget,
} from './planner-engine'
import type { PlannerInputs } from './types'

function inputs(overrides: Partial<PlannerInputs> = {}): PlannerInputs {
  return {
    ...createDefaultPlannerInputs(),
    pool: ['YYYGGG'],
    ...overrides,
  }
}

describe('gene and field validation', () => {
  it('normalizes gene inputs to uppercase and trimmed text', () => {
    expect(normalizeGeneInput(' gggyyy ')).toBe('GGGYYY')
    expect(normalizeGeneInput('yyyggg')).toBe('YYYGGG')
  })

  it('validates pool genes including length, alphabet and duplicates', () => {
    expect(validatePoolGene(' gggyyy ', [])).toEqual({
      genome: 'GGGYYY',
      error: null,
    })
    expect(validatePoolGene('', []).error).toContain('6 letters')
    expect(validatePoolGene('GGG', []).error).toContain('6 letters')
    expect(validatePoolGene('GGGYYZ', []).error).toContain('G, Y, H, W, and X')
    expect(validatePoolGene('gggyyy', ['GGGYYY'])).toEqual({
      genome: null,
      error: 'That gene is already in the pool.',
    })
  })

  it('validates targets with domain rules', () => {
    expect(validateTarget(' ggyyyy ')).toEqual({
      target: 'GGYYYY',
      normalized: 'GGYYYY',
      error: null,
    })
    const invalid = validateTarget('GGGYYZ')
    expect(invalid.target).toBeNull()
    expect(invalid.error).toContain('G, Y, H, W, and X')
    expect(validateTarget('GGG').error).toContain('6 letters')
  })

  it('clamps generations to 1..12 and reports adjustments', () => {
    expect(clampGenerationsValue(0)).toEqual({
      value: 1,
      adjusted: true,
      error: null,
    })
    expect(clampGenerationsValue(99)).toEqual({
      value: 12,
      adjusted: true,
      error: null,
    })
    expect(clampGenerationsValue(6)).toEqual({
      value: 6,
      adjusted: false,
      error: null,
    })
    expect(clampGenerationsValue('8')).toEqual({
      value: 8,
      adjusted: false,
      error: null,
    })
    expect(clampGenerationsValue(6.8)).toEqual({
      value: 6,
      adjusted: true,
      error: null,
    })
    expect(clampGenerationsValue('').error).toContain('1 and 12')
    expect(clampGenerationsValue('abc').error).toContain('1 and 12')
  })

  it('validates catalog type guards', () => {
    expect(isPlantKind('Hemp')).toBe(true)
    expect(isPlantKind('Banana')).toBe(false)
    expect(isPlanterKind('Triangle')).toBe(true)
    expect(isPlanterKind('Bucket')).toBe(false)
    expect(MATCH_MODES).toEqual(['exact', 'any-order'])
    expect(isMatchMode('any-order')).toBe(true)
    expect(isMatchMode('fuzzy')).toBe(false)
    for (const mode of MATCH_MODES) {
      expect(MATCH_MODE_LABELS[mode]).toBeTruthy()
      expect(MATCH_MODE_DESCRIPTIONS[mode]).toBeTruthy()
    }
  })
})

describe('canonical input key', () => {
  it('canonicalizes pool strings by genomeKey without duplicates', () => {
    expect(canonicalPoolStrings(['yyyggg', 'GGGYYY', 'YYYGGG'])).toEqual([
      'GGGYYY',
      'YYYGGG',
    ])
  })

  it('ignores pool insertion order and plant, but changes with solver inputs and version', () => {
    const base = inputs({
      pool: ['GGGYYY', 'YYYGGG'],
      target: 'GGGYYY',
      generations: 6,
      plant: 'Hemp',
      planter: 'Large3x3',
      matchMode: 'exact',
    })
    const key = buildInputKey(base)
    expect(buildInputKey({ ...base, pool: ['YYYGGG', 'GGGYYY'] })).toBe(key)
    expect(
      buildInputKey({ ...base, pool: ['YYYGGG', 'GGGYYY', 'GGGYYY'] }),
    ).toBe(key)
    expect(buildInputKey({ ...base, plant: 'Rose' })).toBe(key)
    expect(buildInputKey({ ...base, target: 'GGYYYY' })).not.toBe(key)
    expect(buildInputKey({ ...base, generations: 7 })).not.toBe(key)
    expect(buildInputKey({ ...base, matchMode: 'any-order' })).not.toBe(key)
    expect(buildInputKey({ ...base, planter: 'Triangle' })).not.toBe(key)
    expect(buildInputKey({ ...base, pool: ['GGGYYY'] })).not.toBe(key)
    expect(buildInputKey(base, PLANNER_SOLVER_VERSION + 1)).not.toBe(key)
  })
})

describe('calculatePlan', () => {
  it('exports the planner solver version', () => {
    expect(PLANNER_SOLVER_VERSION).toBe(1)
    expect(ENGINE_SOLVER_VERSION).toBe(PLANNER_SOLVER_VERSION)
  })

  it('wires domain buildOptions with maxN and matchMode for any-order and exact', () => {
    const baseInputs = inputs({
      pool: ['YYYGGG'],
      target: ' gggyyy ',
      generations: 6,
      planter: 'Large3x3',
    })
    const poolGenomes = parsePool('YYYGGG')
    const targetGenome = parseGenome('GGGYYY')
    const maxN = planterNeighbours('Large3x3')

    for (const matchMode of MATCH_MODES) {
      const currentInputs = { ...baseInputs, matchMode }
      const outcome = calculatePlan(currentInputs)
      expect(outcome.ok).toBe(true)
      if (!outcome.ok) throw new Error('expected successful calculation')
      const expected = buildOptions(
        poolGenomes,
        targetGenome,
        6,
        maxN,
        matchMode,
      )
      expect(outcome.result.options).toEqual(expected)
      expect(outcome.result.matchMode).toBe(matchMode)
      expect(outcome.result.target).toBe('GGGYYY')
      expect(outcome.result.generations).toBe(6)
      expect(outcome.result.planter).toBe('Large3x3')
      expect(outcome.result.poolSize).toBe(1)
      expect(outcome.result.solverVersion).toBe(PLANNER_SOLVER_VERSION)
      expect(outcome.result.inputKey).toBe(
        buildInputKey({ ...currentInputs, target: 'GGGYYY' }),
      )
      expect(outcome.notice.tone).toBe('success')
      const first = outcome.result.options[0]
      if (!first) throw new Error('expected an option')
      expect(first.mode).toBe(matchMode)
      if (matchMode === 'any-order') {
        expect(first.best).toBe('YYYGGG')
        expect(first.matched).toBe(6)
        expect(first.generations).toBe(0)
      } else {
        expect(first.matched).toBeLessThan(6)
      }
    }
  })

  it('uses the selected planter capacity as maxN', () => {
    const pool = parsePool('GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY')
    const target = parseGenome('GGGYYY')
    for (const planter of [
      'Large3x3',
      'Triangle',
      'Small',
      'Minecart',
    ] as const) {
      const currentInputs = inputs({
        pool: ['GWXWHH', 'XGGHHH', 'WHYWXH', 'GYXWHX', 'WHHYYY', 'GYHYYY'],
        target: 'GGGYYY',
        generations: 4,
        planter,
        matchMode: 'exact',
      })
      const outcome = calculatePlan(currentInputs)
      expect(outcome.ok).toBe(true)
      if (!outcome.ok) throw new Error('expected successful calculation')
      expect(outcome.result.options).toEqual(
        buildOptions(pool, target, 4, planterNeighbours(planter), 'exact'),
      )
      expect(outcome.result.planter).toBe(planter)
    }
  })

  it('clamps generations and builds the key from effective inputs', () => {
    const high = calculatePlan(inputs({ generations: 99 }))
    expect(high.ok).toBe(true)
    if (!high.ok) throw new Error('expected successful calculation')
    expect(high.result.generations).toBe(12)
    expect(high.result.inputKey).toBe(
      buildInputKey(inputs({ generations: 12 })),
    )

    const low = calculatePlan(inputs({ generations: 0 }))
    expect(low.ok).toBe(true)
    if (!low.ok) throw new Error('expected successful calculation')
    expect(low.result.generations).toBe(1)
  })

  it('reports pool and target errors without throwing', () => {
    const emptyPool = calculatePlan(inputs({ pool: [] }))
    expect(emptyPool.ok).toBe(false)
    if (emptyPool.ok) throw new Error('expected failure')
    expect(emptyPool.poolError).toContain('Add at least one gene')
    expect(emptyPool.targetError).toBeNull()
    expect(emptyPool.notice.tone).toBe('error')

    const badTarget = calculatePlan(inputs({ target: 'GGG' }))
    expect(badTarget.ok).toBe(false)
    if (badTarget.ok) throw new Error('expected failure')
    expect(badTarget.poolError).toBeNull()
    expect(badTarget.targetError).toContain('6 letters')

    const duplicatePool = calculatePlan(inputs({ pool: ['GGGYYY', 'gggyyy'] }))
    expect(duplicatePool.ok).toBe(false)
    if (duplicatePool.ok) throw new Error('expected failure')
    expect(duplicatePool.poolError).toBe('That gene is already in the pool.')
  })
})
