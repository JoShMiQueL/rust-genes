import { describe, expect, it } from 'bun:test'
import {
  PLANT_CROSS_MINUTES,
  PLANT_FRUITING_MINUTES,
  PLANT_KINDS,
  PLANT_LABELS,
  PLANT_MATURE_MINUTES,
  PLANT_RIPE_HOURS,
  PLANT_SPECS,
  PLANTER_KINDS,
  PLANTER_LABELS,
  PLANTER_LAYOUTS,
  PLANTER_NEIGHBOURS,
  plantCrossMinutes,
  plantFruitingMinutes,
  plantLabel,
  plantMatureMinutes,
  plantRipeHours,
  planterLabel,
  planterLayout,
  planterNeighbours,
  planterSlots,
  type PlantKind,
  type PlanterCell,
  type PlanterKind,
} from './plants'

const expectedKinds: readonly PlantKind[] = [
  'Hemp',
  'RedBerry',
  'BlueBerry',
  'GreenBerry',
  'YellowBerry',
  'WhiteBerry',
  'Corn',
  'Pumpkin',
  'Wheat',
  'Potato',
  'Rose',
  'Sunflower',
  'Orchid',
]

describe('plants', () => {
  it('keeps the legacy PlantKind order', () => {
    expect([...PLANT_KINDS]).toEqual([...expectedKinds])
    expect(PLANT_SPECS.map((spec) => spec.kind)).toEqual([...expectedKinds])
  })

  it('exposes legacy labels and times', () => {
    expect(PLANT_LABELS.Hemp).toBe('Hemp / Cloth')
    expect(PLANT_LABELS.RedBerry).toBe('Red Berry')
    expect(PLANT_LABELS.BlueBerry).toBe('Blue Berry')
    expect(PLANT_LABELS.GreenBerry).toBe('Green Berry')
    expect(PLANT_LABELS.YellowBerry).toBe('Yellow Berry')
    expect(PLANT_LABELS.WhiteBerry).toBe('White Berry')
    for (const kind of expectedKinds) {
      expect(plantLabel(kind)).toBe(PLANT_LABELS[kind])
      expect(plantFruitingMinutes(kind)).toBe(30)
      expect(plantRipeHours(kind)).toBe(
        kind === 'Rose' || kind === 'Sunflower' || kind === 'Orchid' ? 28 : 24,
      )
    }
  })

  it('matches the legacy cross and mature table', () => {
    const berries = [
      'RedBerry',
      'BlueBerry',
      'GreenBerry',
      'YellowBerry',
      'WhiteBerry',
    ] as const
    for (const kind of berries) {
      expect(plantCrossMinutes(kind)).toBe(5)
      expect(plantMatureMinutes(kind)).toBe(45)
    }
    for (const kind of [
      'Hemp',
      'Corn',
      'Pumpkin',
      'Wheat',
      'Potato',
      'Rose',
      'Sunflower',
      'Orchid',
    ] as const) {
      expect(plantCrossMinutes(kind)).toBe(1)
    }
    expect(plantMatureMinutes('Potato')).toBe(45)
    for (const kind of ['Corn', 'Pumpkin', 'Wheat'] as const) {
      expect(plantMatureMinutes(kind)).toBe(30)
    }
    for (const kind of ['Hemp', 'Rose', 'Sunflower', 'Orchid'] as const) {
      expect(plantMatureMinutes(kind)).toBe(60)
    }
    expect(PLANT_CROSS_MINUTES.Hemp).toBe(1)
    expect(PLANT_MATURE_MINUTES.Hemp).toBe(60)
    expect(PLANT_FRUITING_MINUTES.Hemp).toBe(30)
    expect(PLANT_RIPE_HOURS.Rose).toBe(28)
  })
})

describe('planters', () => {
  it('keeps the legacy PlanterKind order and capacities', () => {
    const expected: readonly PlanterKind[] = [
      'Large3x3',
      'Triangle',
      'Small',
      'Minecart',
    ]
    expect([...PLANTER_KINDS]).toEqual([...expected])
    expect(PLANTER_LABELS).toEqual({
      Large3x3: 'Caja grande 3×3',
      Triangle: 'Triángulo',
      Small: 'Caja pequeña',
      Minecart: 'Vagoneta',
    })
    expect(PLANTER_NEIGHBOURS).toEqual({
      Large3x3: 8,
      Triangle: 3,
      Small: 2,
      Minecart: 1,
    })
    for (const kind of expected) {
      expect(planterLabel(kind)).toBe(PLANTER_LABELS[kind])
      expect(planterNeighbours(kind)).toBe(PLANTER_NEIGHBOURS[kind])
      expect(planterSlots(kind)).toBe(PLANTER_NEIGHBOURS[kind] + 1)
      expect(planterLayout(kind)).toBe(PLANTER_LAYOUTS[kind])
    }
  })

  it('exposes the legacy cell layouts', () => {
    const donor = (donorIndex: number): PlanterCell => ({
      kind: 'donor',
      donorIndex,
    })
    const centre: PlanterCell = { kind: 'centre' }
    const empty: PlanterCell = { kind: 'empty' }

    expect(PLANTER_LAYOUTS.Large3x3).toEqual([
      donor(0),
      donor(1),
      donor(2),
      donor(3),
      centre,
      donor(4),
      donor(5),
      donor(6),
      donor(7),
    ])
    expect(PLANTER_LAYOUTS.Triangle).toEqual([
      empty,
      donor(0),
      empty,
      donor(1),
      centre,
      donor(2),
    ])
    expect(PLANTER_LAYOUTS.Small).toEqual([donor(0), centre, donor(1)])
    expect(PLANTER_LAYOUTS.Minecart).toEqual([centre, donor(0)])
  })
})
