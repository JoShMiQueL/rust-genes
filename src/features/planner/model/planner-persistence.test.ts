import { describe, expect, it } from 'bun:test'
import { createDefaultPlannerInputs } from './initial-state'
import {
  PLANNER_SCHEMA_VERSION,
  PLANNER_STORAGE_KEY,
  loadPlannerInputs,
  parsePlannerEnvelope,
  savePlannerInputs,
  type PlannerStorage,
} from './planner-persistence'
import type { PlannerInputs } from './types'

class MemoryStorage implements PlannerStorage {
  readonly data = new Map<string, string>()
  readonly getCalls: string[] = []
  readonly setCalls: string[] = []

  getItem(key: string): string | null {
    this.getCalls.push(key)
    return this.data.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.setCalls.push(key)
    this.data.set(key, value)
  }
}

class ThrowingStorage implements PlannerStorage {
  getItem(): string | null {
    throw new Error('getItem blocked')
  }

  setItem(): void {
    throw new Error('setItem blocked')
  }
}

function sampleInputs(overrides: Partial<PlannerInputs> = {}): PlannerInputs {
  return {
    pool: ['GGGYYY', 'YYYGGG'],
    target: 'GGYYYY',
    generations: 8,
    plant: 'Rose',
    planter: 'Triangle',
    matchMode: 'any-order',
    ...overrides,
  }
}

function envelopeWith(plannerOverrides: Record<string, unknown>) {
  return {
    schemaVersion: 2,
    planner: {
      pool: ['GGGYYY'],
      target: 'GGGYYY',
      generations: 6,
      plant: 'Hemp',
      planter: 'Large3x3',
      matchMode: 'exact',
      ...plannerOverrides,
    },
  }
}

describe('planner persistence v2', () => {
  it('round-trips only durable inputs in the v2 envelope', () => {
    const storage = new MemoryStorage()
    const inputs = sampleInputs()
    expect(savePlannerInputs(inputs, storage)).toBe(true)
    expect(storage.setCalls).toEqual([PLANNER_STORAGE_KEY])
    expect(PLANNER_STORAGE_KEY).toBe('rustgenes.app.v2')

    const raw = storage.data.get(PLANNER_STORAGE_KEY)
    if (!raw) throw new Error('expected saved envelope')
    const parsed = JSON.parse(raw) as Record<string, unknown>
    expect(parsed.schemaVersion).toBe(PLANNER_SCHEMA_VERSION)
    expect(Object.keys(parsed).sort()).toEqual(['planner', 'schemaVersion'])
    expect(parsed.planner).toEqual({
      pool: ['GGGYYY', 'YYYGGG'],
      target: 'GGYYYY',
      generations: 8,
      plant: 'Rose',
      planter: 'Triangle',
      matchMode: 'any-order',
    })

    expect(loadPlannerInputs(storage)).toEqual(inputs)
    expect(storage.getCalls).toEqual([PLANNER_STORAGE_KEY])
  })

  it('normalizes durable inputs when saving', () => {
    const storage = new MemoryStorage()
    expect(
      savePlannerInputs(
        sampleInputs({ pool: ['gggyyy'], target: ' ggyyyy ' }),
        storage,
      ),
    ).toBe(true)
    expect(loadPlannerInputs(storage)).toEqual(
      sampleInputs({ pool: ['GGGYYY'], target: 'GGYYYY' }),
    )
  })

  it('returns defaults for corrupt or partial JSON', () => {
    const storage = new MemoryStorage()
    for (const raw of [
      '{bad json',
      'null',
      '[]',
      JSON.stringify({ schemaVersion: 2 }),
      JSON.stringify({ schemaVersion: 2, planner: { pool: ['GGGYYY'] } }),
      JSON.stringify({ schemaVersion: 1, planner: envelopeWith({}).planner }),
    ]) {
      storage.data.set(PLANNER_STORAGE_KEY, raw)
      expect(loadPlannerInputs(storage)).toEqual(createDefaultPlannerInputs())
    }
  })

  it('returns defaults for invalid enums and invalid field values', () => {
    const invalidEnvelopes = [
      envelopeWith({ plant: 'Banana' }),
      envelopeWith({ planter: 'Bucket' }),
      envelopeWith({ matchMode: 'fuzzy' }),
      envelopeWith({ generations: 0 }),
      envelopeWith({ generations: 13 }),
      envelopeWith({ generations: 6.5 }),
      envelopeWith({ generations: '6' }),
      envelopeWith({ target: 'gggyyy' }),
      envelopeWith({ target: 'GGGYYZ' }),
      envelopeWith({ pool: ['gggyyy'] }),
      envelopeWith({ pool: ['GGGYYY', 'GGGYYY'] }),
      envelopeWith({ pool: ['GGGYYY', 42] }),
      envelopeWith({ pool: 'GGGYYY' }),
    ]
    for (const envelope of invalidEnvelopes) {
      expect(parsePlannerEnvelope(envelope)).toBeNull()
      const storage = new MemoryStorage()
      storage.data.set(PLANNER_STORAGE_KEY, JSON.stringify(envelope))
      expect(loadPlannerInputs(storage)).toEqual(createDefaultPlannerInputs())
    }
  })

  it('survives storage errors without throwing', () => {
    const storage = new ThrowingStorage()
    expect(loadPlannerInputs(storage)).toEqual(createDefaultPlannerInputs())
    expect(savePlannerInputs(sampleInputs(), storage)).toBe(false)
  })

  it('never reads old storage keys', () => {
    const storage = new MemoryStorage()
    storage.data.set(
      'rustgenes.app.v1',
      JSON.stringify({ pool: ['GGGYYY'], target: 'GGGYYY' }),
    )
    expect(loadPlannerInputs(storage)).toEqual(createDefaultPlannerInputs())
    expect(storage.getCalls).toEqual([PLANNER_STORAGE_KEY])

    savePlannerInputs(sampleInputs(), storage)
    expect(storage.setCalls).toEqual([PLANNER_STORAGE_KEY])
    expect(storage.data.has('rustgenes.app.v1')).toBe(true)
  })

  it('returns defaults and does not write when storage is absent', () => {
    expect(typeof window).toBe('undefined')
    expect(loadPlannerInputs()).toEqual(createDefaultPlannerInputs())
    expect(savePlannerInputs(sampleInputs())).toBe(false)
    expect(loadPlannerInputs(null)).toEqual(createDefaultPlannerInputs())
    expect(savePlannerInputs(sampleInputs(), null)).toBe(false)
  })

  it('refuses to save invalid durable inputs', () => {
    const storage = new MemoryStorage()
    expect(savePlannerInputs(sampleInputs({ target: 'GGG' }), storage)).toBe(
      false,
    )
    expect(
      savePlannerInputs(sampleInputs({ pool: ['GGGYYY', 'GGGYYY'] }), storage),
    ).toBe(false)
    expect(storage.setCalls).toEqual([])
  })
})

describe('persistence boundaries for save-to-pool', () => {
  it('persists only durable inputs after a step result is saved to the pool', () => {
    const memory = new Map<string, string>()
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value)
      },
    }
    const inputs = {
      ...createDefaultPlannerInputs(),
      pool: ['YYYGGG', 'GGYYYY'],
    }
    expect(savePlannerInputs(inputs, storage)).toBe(true)
    const raw = memory.get(PLANNER_STORAGE_KEY)
    expect(raw).toBeDefined()
    const envelope = JSON.parse(raw ?? '{}') as Record<string, unknown>
    const planner = envelope.planner as Record<string, unknown>
    expect(Object.keys(planner).sort()).toEqual([
      'generations',
      'matchMode',
      'plant',
      'planter',
      'pool',
      'target',
    ])
    expect(envelope.schemaVersion).toBe(2)
    expect(raw).not.toContain('result')
    expect(raw).not.toContain('notice')
    expect(raw).not.toContain('currentStepIndex')
    expect(raw).not.toContain('selectedOptionIndex')
    expect(raw).not.toContain('pendingRecalculate')
  })
})
