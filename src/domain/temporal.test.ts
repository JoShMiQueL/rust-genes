import { describe, expect, it } from 'bun:test'
import { parseGenome } from './genetics'
import {
  computeTemporalPlan,
  countG,
  fmtMinutes,
  greenFactor,
  roundMinutes,
  type TemporalPlanInput,
} from './temporal'

describe('fmtMinutes and presentation rounding', () => {
  it('formats rounded continuous minutes explicitly', () => {
    expect(fmtMinutes(0)).toBe('0 min')
    expect(fmtMinutes(59.4)).toBe('59 min')
    expect(fmtMinutes(59.6)).toBe('1h 0m')
    expect(fmtMinutes(60)).toBe('1h 0m')
    expect(fmtMinutes(61)).toBe('1h 1m')
    expect(fmtMinutes(85)).toBe('1h 25m')
    expect(fmtMinutes(85.5)).toBe('1h 26m')
    expect(fmtMinutes(125.4)).toBe('2h 5m')
  })

  it('supports explicit floor and ceil rounding at display time', () => {
    expect(fmtMinutes(85.5, 'floor')).toBe('1h 25m')
    expect(fmtMinutes(59.1, 'ceil')).toBe('1h 0m')
    expect(fmtMinutes(0.2, 'floor')).toBe('0 min')
    expect(roundMinutes(59.5, 'round')).toBe(60)
    expect(roundMinutes(59.5, 'floor')).toBe(59)
    expect(roundMinutes(59.5, 'ceil')).toBe(60)
  })
})

describe('continuous temporal model', () => {
  it('computes the green factor as 1 + 0.25*G', () => {
    expect(greenFactor(0)).toBe(1)
    expect(greenFactor(1)).toBe(1.25)
    expect(greenFactor(3)).toBe(1.75)
    expect(greenFactor(6)).toBe(2.5)
  })

  it('counts G letters in strings and genomes', () => {
    expect(countG('GGGYYY')).toBe(3)
    expect(countG(parseGenome('GGXWHH'))).toBe(2)
    expect(countG('YYYYYY')).toBe(0)
  })

  it('computes clone harvest from continuous formula without truncating', () => {
    const plan: TemporalPlanInput = { best: 'GGGYYY', steps: [] }
    const result = computeTemporalPlan(plan, 'Hemp')
    expect(result.alreadyOwned).toBe(true)
    expect(result.steps).toEqual([])
    expect(result.totalToGen).toBe(0)
    expect(result.harvest.greenGenes).toBe(3)
    expect(result.harvest.factor).toBe(1.75)
    expect(result.harvest.matureDuration).toBeCloseTo(60 / 1.75, 10)
    expect(result.harvest.fruitingDuration).toBeCloseTo(30 / 1.75, 10)
    expect(result.harvest.ripeHours).toBe(24)
    expect(result.ripeAt).toBeCloseTo((21 + 1 + 60 + 30) / 1.75, 10)
    expect(result.ripeAt).toBe(64)
    expect(fmtMinutes(result.ripeAt)).toBe('1h 4m')
  })

  it('schedules two Hemp generations with continuous times', () => {
    const plan: TemporalPlanInput = {
      best: 'GGGYYY',
      steps: [
        { centre: '', centreIsJunk: true },
        { centre: 'GGGYYY', centreIsJunk: false },
      ],
    }
    const result = computeTemporalPlan(plan, 'Hemp')
    expect(result.alreadyOwned).toBe(false)
    const first = result.steps[0]
    const second = result.steps[1]
    if (!first || !second) throw new Error('expected two steps')

    expect(first.index).toBe(0)
    expect(first.greenGenes).toBe(0)
    expect(first.factor).toBe(1)
    expect(first.plantAt).toBe(0)
    expect(first.toCross).toBe(21)
    expect(first.donorAt).toBe(16)
    expect(first.crossAt).toBe(21)
    expect(first.crossDuration).toBe(1)
    expect(first.matureAt).toBe(22)

    expect(second.index).toBe(1)
    expect(second.greenGenes).toBe(3)
    expect(second.factor).toBe(1.75)
    expect(second.plantAt).toBe(22)
    expect(second.toCross).toBeCloseTo(21 / 1.75, 10)
    expect(second.donorAt).toBeCloseTo(22 + 16 / 1.75, 10)
    expect(second.crossAt).toBeCloseTo(22 + 21 / 1.75, 10)
    expect(second.crossDuration).toBeCloseTo(1 / 1.75, 10)
    expect(second.matureAt).toBeCloseTo(22 + 21 / 1.75 + 1 / 1.75, 10)
    expect(result.totalToGen).toBeCloseTo(22 + 21 / 1.75 + 1 / 1.75, 10)
    expect(result.harvest.matureDuration).toBeCloseTo(60 / 1.75, 10)
    expect(result.harvest.fruitingDuration).toBeCloseTo(30 / 1.75, 10)
    expect(result.ripeAt).toBeCloseTo(
      22 + 21 / 1.75 + 1 / 1.75 + 60 / 1.75 + 30 / 1.75,
      10,
    )
    expect(fmtMinutes(result.ripeAt)).toBe('1h 26m')
  })

  it('uses berry cross and mature times without intermediate truncation', () => {
    const plan: TemporalPlanInput = {
      best: 'GGGYYY',
      steps: [{ centre: 'GGGYYY', centreIsJunk: false }],
    }
    const result = computeTemporalPlan(plan, 'RedBerry')
    const step = result.steps[0]
    if (!step) throw new Error('expected one step')
    expect(step.factor).toBe(1.75)
    expect(step.toCross).toBeCloseTo(21 / 1.75, 10)
    expect(step.donorAt).toBeCloseTo(16 / 1.75, 10)
    expect(step.crossAt).toBeCloseTo(21 / 1.75, 10)
    expect(step.crossDuration).toBeCloseTo(5 / 1.75, 10)
    expect(step.matureAt).toBeCloseTo(21 / 1.75 + 5 / 1.75, 10)
    expect(result.harvest.matureDuration).toBeCloseTo(45 / 1.75, 10)
    expect(result.harvest.fruitingDuration).toBeCloseTo(30 / 1.75, 10)
    expect(result.ripeAt).toBeCloseTo(
      21 / 1.75 + 5 / 1.75 + 45 / 1.75 + 30 / 1.75,
      10,
    )
    expect(fmtMinutes(result.ripeAt, 'round')).toBe('58 min')
    expect(fmtMinutes(result.ripeAt, 'floor')).toBe('57 min')
  })

  it('treats junk centres as zero G even if a centre string is present', () => {
    const plan: TemporalPlanInput = {
      best: 'GGGYYY',
      steps: [{ centre: 'GGGYYY', centreIsJunk: true }],
    }
    const result = computeTemporalPlan(plan, 'Hemp')
    expect(result.steps[0]?.greenGenes).toBe(0)
    expect(result.steps[0]?.factor).toBe(1)
    expect(result.steps[0]?.matureAt).toBe(22)
  })
})
