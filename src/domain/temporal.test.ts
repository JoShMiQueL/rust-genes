import { describe, expect, it } from 'bun:test'
import { parseGenome } from './genetics'
import {
  computeTemporalPlan,
  countG,
  fmtMinutes,
  type TemporalPlanInput,
} from './temporal'

describe('fmtMinutes', () => {
  it('formats minutes exactly like legacy fmt_min', () => {
    expect(fmtMinutes(0)).toBe('0 min')
    expect(fmtMinutes(1)).toBe('1 min')
    expect(fmtMinutes(59)).toBe('59 min')
    expect(fmtMinutes(60)).toBe('1h 0m')
    expect(fmtMinutes(61)).toBe('1h 1m')
    expect(fmtMinutes(85)).toBe('1h 25m')
    expect(fmtMinutes(125)).toBe('2h 5m')
  })
})

describe('countG', () => {
  it('counts G letters in strings and genomes', () => {
    expect(countG('GGGYYY')).toBe(3)
    expect(countG(parseGenome('GGXWHH'))).toBe(2)
    expect(countG('YYYYYY')).toBe(0)
  })
})

describe('computeTemporalPlan', () => {
  it('computes the clone-only harvest when the best genome is already owned', () => {
    const plan: TemporalPlanInput = { best: 'GGGYYY', steps: [] }
    const result = computeTemporalPlan(plan, 'Hemp')
    expect(result.alreadyOwned).toBe(true)
    expect(result.steps).toEqual([])
    expect(result.totalToGen).toBe(0)
    expect(result.harvest).toEqual({
      greenGenes: 3,
      factor: 175,
      matureDuration: 34,
      fruitingDuration: 17,
      ripeHours: 24,
    })
    expect(result.ripeAt).toBe(64)
    expect(fmtMinutes(result.ripeAt)).toBe('1h 4m')
  })

  it('schedules two Hemp generations with the legacy factors', () => {
    const plan: TemporalPlanInput = {
      best: 'GGGYYY',
      steps: [
        { centre: '', centreIsJunk: true },
        { centre: 'GGGYYY', centreIsJunk: false },
      ],
    }
    const result = computeTemporalPlan(plan, 'Hemp')
    expect(result.alreadyOwned).toBe(false)
    expect(result.steps).toEqual([
      {
        index: 0,
        greenGenes: 0,
        factor: 100,
        plantAt: 0,
        donorAt: 16,
        crossAt: 21,
        matureAt: 22,
        toCross: 21,
        crossDuration: 1,
      },
      {
        index: 1,
        greenGenes: 3,
        factor: 175,
        plantAt: 22,
        donorAt: 31,
        crossAt: 34,
        matureAt: 34,
        toCross: 12,
        crossDuration: 0,
      },
    ])
    expect(result.totalToGen).toBe(34)
    expect(result.harvest.matureDuration).toBe(34)
    expect(result.harvest.fruitingDuration).toBe(17)
    expect(result.ripeAt).toBe(85)
    expect(fmtMinutes(result.ripeAt)).toBe('1h 25m')
  })

  it('uses berry cross and mature times', () => {
    const plan: TemporalPlanInput = {
      best: 'GGGYYY',
      steps: [{ centre: 'GGGYYY', centreIsJunk: false }],
    }
    const result = computeTemporalPlan(plan, 'RedBerry')
    expect(result.steps).toEqual([
      {
        index: 0,
        greenGenes: 3,
        factor: 175,
        plantAt: 0,
        donorAt: 9,
        crossAt: 12,
        matureAt: 14,
        toCross: 12,
        crossDuration: 2,
      },
    ])
    expect(result.totalToGen).toBe(14)
    expect(result.harvest.matureDuration).toBe(25)
    expect(result.harvest.fruitingDuration).toBe(17)
    expect(result.ripeAt).toBe(56)
    expect(fmtMinutes(result.ripeAt)).toBe('56 min')
  })

  it('treats junk centres as zero G even if a centre string is present', () => {
    const plan: TemporalPlanInput = {
      best: 'GGGYYY',
      steps: [{ centre: 'GGGYYY', centreIsJunk: true }],
    }
    const result = computeTemporalPlan(plan, 'Hemp')
    expect(result.steps[0]?.greenGenes).toBe(0)
    expect(result.steps[0]?.factor).toBe(100)
    expect(result.steps[0]?.matureAt).toBe(22)
  })
})
