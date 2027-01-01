export const PLANT_KINDS = [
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
] as const

export type PlantKind = (typeof PLANT_KINDS)[number]

export const PLANT_LABELS: Readonly<Record<PlantKind, string>> = {
  Hemp: 'Hemp / Cloth',
  RedBerry: 'Red Berry',
  BlueBerry: 'Blue Berry',
  GreenBerry: 'Green Berry',
  YellowBerry: 'Yellow Berry',
  WhiteBerry: 'White Berry',
  Corn: 'Corn',
  Pumpkin: 'Pumpkin',
  Wheat: 'Wheat',
  Potato: 'Potato',
  Rose: 'Rose',
  Sunflower: 'Sunflower',
  Orchid: 'Orchid',
}

export const PLANT_CROSS_MINUTES: Readonly<Record<PlantKind, number>> = {
  Hemp: 1,
  RedBerry: 5,
  BlueBerry: 5,
  GreenBerry: 5,
  YellowBerry: 5,
  WhiteBerry: 5,
  Corn: 1,
  Pumpkin: 1,
  Wheat: 1,
  Potato: 1,
  Rose: 1,
  Sunflower: 1,
  Orchid: 1,
}

export const PLANT_MATURE_MINUTES: Readonly<Record<PlantKind, number>> = {
  Hemp: 60,
  RedBerry: 45,
  BlueBerry: 45,
  GreenBerry: 45,
  YellowBerry: 45,
  WhiteBerry: 45,
  Corn: 30,
  Pumpkin: 30,
  Wheat: 30,
  Potato: 45,
  Rose: 60,
  Sunflower: 60,
  Orchid: 60,
}

export const PLANT_FRUITING_MINUTES: Readonly<Record<PlantKind, number>> = {
  Hemp: 30,
  RedBerry: 30,
  BlueBerry: 30,
  GreenBerry: 30,
  YellowBerry: 30,
  WhiteBerry: 30,
  Corn: 30,
  Pumpkin: 30,
  Wheat: 30,
  Potato: 30,
  Rose: 30,
  Sunflower: 30,
  Orchid: 30,
}

export const PLANT_RIPE_HOURS: Readonly<Record<PlantKind, number>> = {
  Hemp: 24,
  RedBerry: 24,
  BlueBerry: 24,
  GreenBerry: 24,
  YellowBerry: 24,
  WhiteBerry: 24,
  Corn: 24,
  Pumpkin: 24,
  Wheat: 24,
  Potato: 24,
  Rose: 28,
  Sunflower: 28,
  Orchid: 28,
}

export interface PlantSpec {
  readonly kind: PlantKind
  readonly label: string
  readonly crossMinutes: number
  readonly matureMinutes: number
  readonly fruitingMinutes: number
  readonly ripeHours: number
}

export const PLANT_SPECS: readonly PlantSpec[] = PLANT_KINDS.map((kind) => ({
  kind,
  label: PLANT_LABELS[kind],
  crossMinutes: PLANT_CROSS_MINUTES[kind],
  matureMinutes: PLANT_MATURE_MINUTES[kind],
  fruitingMinutes: PLANT_FRUITING_MINUTES[kind],
  ripeHours: PLANT_RIPE_HOURS[kind],
}))

export function plantLabel(kind: PlantKind): string {
  return PLANT_LABELS[kind]
}

export function plantCrossMinutes(kind: PlantKind): number {
  return PLANT_CROSS_MINUTES[kind]
}

export function plantMatureMinutes(kind: PlantKind): number {
  return PLANT_MATURE_MINUTES[kind]
}

export function plantFruitingMinutes(kind: PlantKind): number {
  return PLANT_FRUITING_MINUTES[kind]
}

export function plantRipeHours(kind: PlantKind): number {
  return PLANT_RIPE_HOURS[kind]
}

export const PLANTER_KINDS = [
  'Large3x3',
  'Triangle',
  'Small',
  'Minecart',
] as const

export type PlanterKind = (typeof PLANTER_KINDS)[number]

export const PLANTER_LABELS: Readonly<Record<PlanterKind, string>> = {
  Large3x3: 'Large 3×3 planter',
  Triangle: 'Triangle',
  Small: 'Small planter',
  Minecart: 'Minecart',
}

export const PLANTER_NEIGHBOURS: Readonly<Record<PlanterKind, number>> = {
  Large3x3: 8,
  Triangle: 3,
  Small: 2,
  Minecart: 1,
}

export type PlanterCell =
  | { readonly kind: 'empty' }
  | { readonly kind: 'centre' }
  | { readonly kind: 'donor'; readonly donorIndex: number }

const EMPTY_CELL: PlanterCell = { kind: 'empty' }
const CENTRE_CELL: PlanterCell = { kind: 'centre' }

function donorCell(donorIndex: number): PlanterCell {
  return { kind: 'donor', donorIndex }
}

export const PLANTER_LAYOUTS: Readonly<
  Record<PlanterKind, readonly PlanterCell[]>
> = {
  Large3x3: [
    donorCell(0),
    donorCell(1),
    donorCell(2),
    donorCell(3),
    CENTRE_CELL,
    donorCell(4),
    donorCell(5),
    donorCell(6),
    donorCell(7),
  ],
  Triangle: [
    EMPTY_CELL,
    donorCell(0),
    EMPTY_CELL,
    donorCell(1),
    CENTRE_CELL,
    donorCell(2),
  ],
  Small: [donorCell(0), CENTRE_CELL, donorCell(1)],
  Minecart: [CENTRE_CELL, donorCell(0)],
}

export function planterLabel(kind: PlanterKind): string {
  return PLANTER_LABELS[kind]
}

export function planterNeighbours(kind: PlanterKind): number {
  return PLANTER_NEIGHBOURS[kind]
}

export function planterSlots(kind: PlanterKind): number {
  return planterNeighbours(kind) + 1
}

export function planterLayout(kind: PlanterKind): readonly PlanterCell[] {
  return PLANTER_LAYOUTS[kind]
}
