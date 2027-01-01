import { describe, expect, it } from 'bun:test'
import { buildTemporalSummary, buildViabilitySummary } from './planner-insights'
import type { PlanOption } from '../../../domain'

function makeOption(overrides: Partial<PlanOption> = {}): PlanOption {
  return {
    best: 'GGGYYY',
    matched: 6,
    generations: 2,
    steps: [
      {
        centre: 'GYYYYY',
        centreIsJunk: false,
        neighbours: [],
        result: 'GGYYYY',
        matched: 5,
      },
      {
        centre: 'GGYYYY',
        centreIsJunk: false,
        neighbours: [],
        result: 'GGGYYY',
        matched: 6,
      },
    ],
    extra: false,
    mode: 'exact',
    ...overrides,
  }
}

describe('buildViabilitySummary', () => {
  it('reports an achieved target in exact mode', () => {
    const summary = buildViabilitySummary(
      { pool: ['GGGYYY'], target: 'GGGYYY', matchMode: 'exact' },
      makeOption({ generations: 0, steps: [] }),
    )
    expect(summary).not.toBeNull()
    expect(summary?.status).toBe('achieved')
    expect(summary?.targetReachable).toBe(true)
    expect(summary?.targetAchieved).toBe(true)
    expect(summary?.alreadyOwned).toBe(true)
    expect(summary?.needsGenerations).toBe(false)
    expect(summary?.headline).toBe('Target already owned')
    expect(summary?.explanation).toContain('no generations are needed')
    expect(summary?.explanation).toContain('exact')
  })

  it('reports unreachable targets in exact mode using positional semantics', () => {
    // No pool gene has G in slot 0 → unreachable in exact even if letters exist.
    const summary = buildViabilitySummary(
      { pool: ['YYYGGY'], target: 'GGGYYY', matchMode: 'exact' },
      makeOption({ matched: 4, best: 'YYYGGY', generations: 1 }),
    )
    expect(summary?.status).toBe('unreachable')
    expect(summary?.targetReachable).toBe(false)
    expect(summary?.explanation).toContain('exact slot')
    expect(summary?.explanation).toContain('Add donors')
  })

  it('uses unordered coverage semantics in any-order mode', () => {
    // Same letters in different positions: unreachable exact, reachable any-order.
    const pool = ['YYYGGG']
    const exactSummary = buildViabilitySummary(
      { pool, target: 'GGGYYY', matchMode: 'exact' },
      makeOption({ mode: 'exact', matched: 3 }),
    )
    const anyOrderSummary = buildViabilitySummary(
      { pool, target: 'GGGYYY', matchMode: 'any-order' },
      makeOption({ mode: 'any-order', matched: 6 }),
    )
    expect(exactSummary?.targetReachable).toBe(false)
    expect(anyOrderSummary?.targetReachable).toBe(true)
    expect(anyOrderSummary?.status).toBe('achieved')
    expect(anyOrderSummary?.explanation).toContain('any order')
  })

  it('reports a reachable target not yet reached by the option', () => {
    const summary = buildViabilitySummary(
      { pool: ['GGGYYY'], target: 'GGGYYY', matchMode: 'exact' },
      makeOption({ matched: 4, best: 'GGYYYY', generations: 3 }),
    )
    expect(summary?.status).toBe('reachable')
    expect(summary?.targetAchieved).toBe(false)
    expect(summary?.explanation).toContain('4/6')
    expect(summary?.explanation).toContain('Try more generations')
  })

  it('describes the already-owned best result needing no generations', () => {
    const summary = buildViabilitySummary(
      { pool: ['GGGYYY', 'GGYYYY'], target: 'GGGYYY', matchMode: 'exact' },
      makeOption({ matched: 5, best: 'GGYYYY', generations: 0, steps: [] }),
    )
    expect(summary?.status).toBe('reachable')
    expect(summary?.alreadyOwned).toBe(true)
    expect(summary?.explanation).toContain('already in the pool')
    expect(summary?.explanation).toContain('needs no generations')
  })

  it('uses singular generation wording', () => {
    const summary = buildViabilitySummary(
      { pool: ['GGGYYY'], target: 'GGGYYY', matchMode: 'exact' },
      makeOption({ generations: 1 }),
    )
    expect(summary?.explanation).toContain('1 generation.')
    expect(summary?.explanation).not.toContain('1 generations')
  })

  it('returns null when the target is invalid', () => {
    expect(
      buildViabilitySummary(
        { pool: ['GGGYYY'], target: 'GGG', matchMode: 'exact' },
        makeOption(),
      ),
    ).toBeNull()
  })
})

describe('buildTemporalSummary', () => {
  it('maps computeTemporalPlan output with formatted labels', () => {
    const summary = buildTemporalSummary(makeOption(), 'Hemp')
    expect(summary.plant).toBe('Hemp')
    expect(summary.alreadyOwned).toBe(false)
    expect(summary.steps.length).toBe(2)
    expect(summary.totalToGenMinutes).toBeGreaterThan(0)
    expect(summary.totalToGenLabel).toMatch(/\d/)
    expect(summary.harvestFactor).toBeCloseTo(1 + 0.25 * 3)
    expect(summary.harvestFactorLabel).toBe('1.75×')
    expect(summary.matureDurationLabel).toMatch(/min|h/)
    expect(summary.fruitingDurationLabel).toMatch(/min|h/)
    expect(summary.ripeAtMinutes).toBeGreaterThanOrEqual(
      summary.totalToGenMinutes,
    )
    expect(summary.ripeHours).toBeGreaterThan(0)
    for (const step of summary.steps) {
      expect(step.factorLabel).toMatch(/×$/)
      expect(step.crossDurationLabel).toMatch(/min|h/)
      expect(step.matureAtLabel).toMatch(/min|h/)
    }
  })

  it('handles the zero-step already-owned case', () => {
    const summary = buildTemporalSummary(
      makeOption({ generations: 0, steps: [] }),
      'Hemp',
    )
    expect(summary.alreadyOwned).toBe(true)
    expect(summary.totalToGenMinutes).toBe(0)
    expect(summary.totalToGenLabel).toBe('0 min')
    expect(summary.steps.length).toBe(0)
    // Harvest timing still applies to the owned gene.
    expect(summary.matureDurationMinutes).toBeGreaterThan(0)
    expect(summary.ripeAtMinutes).toBeGreaterThan(0)
  })

  it('reflects junk centres with zero green factor', () => {
    const summary = buildTemporalSummary(
      makeOption({
        steps: [
          {
            centre: '',
            centreIsJunk: true,
            neighbours: [],
            result: 'GGYYYY',
            matched: 4,
          },
        ],
      }),
      'Hemp',
    )
    expect(summary.steps[0]?.greenGenes).toBe(0)
    expect(summary.steps[0]?.factor).toBe(1)
    expect(summary.steps[0]?.factorLabel).toBe('1.00×')
  })

  it('uses the plant kind timing differences', () => {
    const hemp = buildTemporalSummary(makeOption(), 'Hemp')
    const rose = buildTemporalSummary(makeOption(), 'Rose')
    expect(hemp.plantLabel).not.toBe(rose.plantLabel)
    expect(hemp.harvestFactor).toBeCloseTo(rose.harvestFactor)
  })
})
