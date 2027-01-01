import {
  PLANTER_KINDS,
  planterLabel,
  planterNeighbours,
  planterLayout,
  planterSlots,
  type PlanterKind,
} from '../../../domain'
import type { StepDetail } from './planner-timeline'

/**
 * Pure view-model helpers that translate the domain planter layouts
 * (PLANTER_LAYOUTS) into a renderable grid description. No solver or domain
 * logic is duplicated here: cell roles and donor order always come from
 * planterLayout(kind); this module only adds presentation geometry (rows and
 * columns) and accessible text.
 */

export const PLANTER_DIAGRAM_COLUMNS: Readonly<Record<PlanterKind, number>> = {
  Large3x3: 3,
  Triangle: 3,
  Small: 3,
  Minecart: 2,
}

export type PlanterDiagramCellRole = 'empty' | 'centre' | 'donor'

export interface PlanterDiagramCell {
  readonly key: string
  readonly role: PlanterDiagramCellRole
  /** 1-based planting order for donor cells, null otherwise. */
  readonly donorOrder: number | null
  /** Whether the donor slot is used by the current step (or required at all). */
  readonly used: boolean
  /** Accessible name describing the cell position and content. */
  readonly ariaLabel: string
  /** Short visible caption inside the cell (never the only cue). */
  readonly caption: string
  /** Optional genome text shown under the caption. */
  readonly genome: string | null
}

export interface PlanterDiagram {
  readonly kind: PlanterKind
  readonly label: string
  readonly columns: number
  readonly rows: number
  readonly capacity: number
  readonly slots: number
  readonly donorsUsed: number
  readonly cells: readonly PlanterDiagramCell[]
  /** Plain-language summary of the diagram for screen readers. */
  readonly summary: string
}

function cellPositionDescription(index: number, columns: number): string {
  const row = Math.floor(index / columns) + 1
  const column = (index % columns) + 1
  return `row ${row}, column ${column}`
}

export function buildPlanterDiagram(
  kind: PlanterKind,
  step: StepDetail | null = null,
): PlanterDiagram {
  const layout = planterLayout(kind)
  const columns = PLANTER_DIAGRAM_COLUMNS[kind]
  const rows = Math.ceil(layout.length / columns)
  const capacity = planterNeighbours(kind)
  const slots = planterSlots(kind)

  const cells: PlanterDiagramCell[] = layout.map((cell, index) => {
    const position = cellPositionDescription(index, columns)
    if (cell.kind === 'empty') {
      return {
        key: `cell-${index}`,
        role: 'empty',
        donorOrder: null,
        used: false,
        ariaLabel: `Empty cell at ${position}: not part of this planter, no plant goes here`,
        caption: '—',
        genome: null,
      }
    }
    if (cell.kind === 'centre') {
      const junk = step?.centreIsJunk ?? false
      const genome = step && !junk ? step.centre : null
      const contentDescription = step
        ? junk
          ? 'plant a junk seed here (random centre, no parent genome)'
          : `plant the centre genome ${step.centre ?? ''} here`
        : 'the centre plant goes here; plant it first'
      return {
        key: `cell-${index}`,
        role: 'centre',
        donorOrder: null,
        used: true,
        ariaLabel: `Centre cell at ${position}: ${contentDescription}`,
        caption: 'Centre',
        genome,
      }
    }
    const donorOrder = cell.donorIndex + 1
    const donorGenome = step ? (step.donors[cell.donorIndex] ?? null) : null
    const used = step ? donorGenome !== null : true
    const contentDescription = step
      ? donorGenome !== null
        ? `plant donor ${donorGenome} here`
        : 'no donor needed in this step; leave this slot unused'
      : `donor number ${donorOrder} goes here`
    return {
      key: `cell-${index}`,
      role: 'donor',
      donorOrder,
      used,
      ariaLabel: `Donor slot ${donorOrder} at ${position}: ${contentDescription}`,
      caption: `Donor ${donorOrder}`,
      genome: donorGenome,
    }
  })

  const donorsUsed = step ? step.donorCount : capacity

  const summaryParts = [
    `${planterLabel(kind)} layout: ${slots} ${slots === 1 ? 'slot' : 'slots'} in ${rows} ${rows === 1 ? 'row' : 'rows'}, 1 centre and up to ${capacity} ${capacity === 1 ? 'donor' : 'donors'}.`,
    'Plant the centre first, then the donors in the numbered order.',
  ]
  if (step) {
    summaryParts.push(
      step.donorCount === 0
        ? 'This step uses no donors.'
        : `This step uses ${step.donorCount} of ${capacity} donor ${capacity === 1 ? 'slot' : 'slots'}.`,
    )
    // The visual grid is hidden from assistive technology, so the summary
    // must carry the full planting instructions on its own.
    summaryParts.push(
      step.centreIsJunk
        ? 'Centre: plant a junk seed (random centre, no parent genome).'
        : `Centre: plant ${step.centre ?? 'the centre genome'}.`,
    )
    step.donors.forEach((donor, index) => {
      summaryParts.push(`Donor ${index + 1}: plant ${donor}.`)
    })
  }

  return {
    kind,
    label: planterLabel(kind),
    columns,
    rows,
    capacity,
    slots,
    donorsUsed,
    cells,
    summary: summaryParts.join(' '),
  }
}

export function buildAllPlanterDiagrams(): readonly PlanterDiagram[] {
  return PLANTER_KINDS.map((kind) => buildPlanterDiagram(kind))
}
