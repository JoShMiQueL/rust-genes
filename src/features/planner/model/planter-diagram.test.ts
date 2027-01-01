import { describe, expect, test } from 'bun:test'
import {
  PLANTER_KINDS,
  planterLayout,
  planterNeighbours,
  planterSlots,
} from '../../../domain'
import { buildStepDetail, type StepDetail } from './planner-timeline'
import {
  PLANTER_DIAGRAM_COLUMNS,
  buildAllPlanterDiagrams,
  buildPlanterDiagram,
} from './planter-diagram'
import type { PlanOption } from '../../../domain'

function makeOption(donors: readonly string[]): PlanOption {
  return {
    mode: 'exact',
    best: 'GGGGGG',
    matched: 6,
    generations: 1,
    extra: false,
    steps: [
      {
        centre: 'HHHHHH',
        centreIsJunk: false,
        neighbours: donors,
        result: 'GGGGGG',
        matched: 6,
      },
    ],
  }
}

describe('buildPlanterDiagram without a step', () => {
  test('covers every planter type with correct slot counts', () => {
    const diagrams = buildAllPlanterDiagrams()
    expect(diagrams).toHaveLength(PLANTER_KINDS.length)
    for (const kind of PLANTER_KINDS) {
      const diagram = buildPlanterDiagram(kind)
      expect(diagram.kind).toBe(kind)
      expect(diagram.capacity).toBe(planterNeighbours(kind))
      expect(diagram.slots).toBe(planterSlots(kind))
      expect(diagram.cells).toHaveLength(planterLayout(kind).length)
      expect(diagram.donorsUsed).toBe(planterNeighbours(kind))
    }
  })

  test('Large3x3 is a 3x3 grid with 1 centre, 8 donors in order, no empties', () => {
    const diagram = buildPlanterDiagram('Large3x3')
    expect(diagram.columns).toBe(3)
    expect(diagram.rows).toBe(3)
    expect(diagram.cells).toHaveLength(9)
    const centres = diagram.cells.filter((cell) => cell.role === 'centre')
    const donors = diagram.cells.filter((cell) => cell.role === 'donor')
    const empties = diagram.cells.filter((cell) => cell.role === 'empty')
    expect(centres).toHaveLength(1)
    expect(donors).toHaveLength(8)
    expect(empties).toHaveLength(0)
    expect(donors.map((cell) => cell.donorOrder)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ])
    expect(diagram.cells[4]?.role).toBe('centre')
  })

  test('Triangle keeps empty cells from the domain layout', () => {
    const diagram = buildPlanterDiagram('Triangle')
    expect(diagram.columns).toBe(3)
    expect(diagram.rows).toBe(2)
    expect(diagram.cells).toHaveLength(6)
    expect(diagram.cells[0]?.role).toBe('empty')
    expect(diagram.cells[2]?.role).toBe('empty')
    expect(diagram.cells[4]?.role).toBe('centre')
    const donors = diagram.cells.filter((cell) => cell.role === 'donor')
    expect(donors.map((cell) => cell.donorOrder)).toEqual([1, 2, 3])
  })

  test('Small is a single row with centre in the middle', () => {
    const diagram = buildPlanterDiagram('Small')
    expect(diagram.rows).toBe(1)
    expect(diagram.cells).toHaveLength(3)
    expect(diagram.cells.map((cell) => cell.role)).toEqual([
      'donor',
      'centre',
      'donor',
    ])
    expect(diagram.cells[0]?.donorOrder).toBe(1)
    expect(diagram.cells[2]?.donorOrder).toBe(2)
  })

  test('Minecart has only centre and one donor', () => {
    const diagram = buildPlanterDiagram('Minecart')
    expect(diagram.columns).toBe(2)
    expect(diagram.cells).toHaveLength(2)
    expect(diagram.cells.map((cell) => cell.role)).toEqual(['centre', 'donor'])
    expect(diagram.capacity).toBe(1)
  })

  test('every cell carries a non-empty accessible label and a caption', () => {
    for (const kind of PLANTER_KINDS) {
      const diagram = buildPlanterDiagram(kind)
      for (const cell of diagram.cells) {
        expect(cell.ariaLabel.length).toBeGreaterThan(0)
        expect(cell.caption.length).toBeGreaterThan(0)
      }
      expect(diagram.summary).toContain('centre')
    }
  })

  test('columns metadata covers every planter kind', () => {
    for (const kind of PLANTER_KINDS) {
      expect(PLANTER_DIAGRAM_COLUMNS[kind]).toBeGreaterThan(0)
    }
  })
})

describe('buildPlanterDiagram with a step detail', () => {
  function detail(donors: readonly string[]): StepDetail {
    const built = buildStepDetail(makeOption(donors), 0)
    if (!built) throw new Error('missing step detail')
    return built
  }

  test('places donor genomes in planting order for Large3x3', () => {
    const donors = ['AAAAAA', 'BBBBBB', 'CCCCCC'].map((genome) =>
      genome.replace(/A/g, 'G').replace(/B/g, 'Y').replace(/C/g, 'H'),
    )
    const step = detail(donors)
    const diagram = buildPlanterDiagram('Large3x3', step)
    const donorCells = diagram.cells.filter((cell) => cell.role === 'donor')
    expect(donorCells[0]?.genome).toBe(donors[0])
    expect(donorCells[1]?.genome).toBe(donors[1])
    expect(donorCells[2]?.genome).toBe(donors[2])
    expect(donorCells[0]?.used).toBe(true)
  })

  test('marks unused donor slots when the step uses fewer donors than capacity', () => {
    const step = detail(['GGGGGG'])
    const diagram = buildPlanterDiagram('Large3x3', step)
    const donorCells = diagram.cells.filter((cell) => cell.role === 'donor')
    expect(donorCells[0]?.used).toBe(true)
    expect(donorCells[1]?.used).toBe(false)
    expect(donorCells[7]?.used).toBe(false)
    expect(donorCells[1]?.ariaLabel).toContain('unused')
    expect(diagram.donorsUsed).toBe(1)
    expect(diagram.summary).toContain('1 of 8')
  })

  test('respects planter capacity edge cases for Minecart and Small', () => {
    const step = detail(['GGGGGG', 'YYYYYY', 'HHHHHH'])
    const minecart = buildPlanterDiagram('Minecart', step)
    const minecartDonors = minecart.cells.filter(
      (cell) => cell.role === 'donor',
    )
    expect(minecartDonors).toHaveLength(1)
    expect(minecartDonors[0]?.genome).toBe('GGGGGG')

    const small = buildPlanterDiagram('Small', step)
    const smallDonors = small.cells.filter((cell) => cell.role === 'donor')
    expect(smallDonors.map((cell) => cell.genome)).toEqual(['GGGGGG', 'YYYYYY'])
  })

  test('junk centre renders without a genome but stays labelled', () => {
    const option = makeOption(['GGGGGG'])
    const firstStep = option.steps[0]
    if (!firstStep) throw new Error('missing step')
    const junkOption: PlanOption = {
      ...option,
      steps: [{ ...firstStep, centreIsJunk: true }],
    }
    const step = buildStepDetail(junkOption, 0)
    if (!step) throw new Error('missing step detail')
    const diagram = buildPlanterDiagram('Small', step)
    const centre = diagram.cells.find((cell) => cell.role === 'centre')
    expect(centre?.genome).toBeNull()
    expect(centre?.ariaLabel).toContain('junk')
  })

  test('step with no donors leaves every donor slot unused', () => {
    const step = detail([])
    const diagram = buildPlanterDiagram('Triangle', step)
    const donorCells = diagram.cells.filter((cell) => cell.role === 'donor')
    expect(donorCells.every((cell) => !cell.used)).toBe(true)
    expect(diagram.summary).toContain('no donors')
  })

  test('the accessible summary carries the exact planting instructions', () => {
    // The visual grid is aria-hidden, so the summary alone must tell
    // assistive-technology users what to plant and where.
    const step = detail(['GGGGGG', 'YYYYYY'])
    const diagram = buildPlanterDiagram('Large3x3', step)
    expect(diagram.summary).toContain('Centre: plant HHHHHH.')
    expect(diagram.summary).toContain('Donor 1: plant GGGGGG.')
    expect(diagram.summary).toContain('Donor 2: plant YYYYYY.')
  })

  test('the summary explains junk centres without a parent genome', () => {
    const option = makeOption(['GGGGGG'])
    const firstStep = option.steps[0]
    if (!firstStep) throw new Error('missing step')
    const junkOption: PlanOption = {
      ...option,
      steps: [{ ...firstStep, centreIsJunk: true }],
    }
    const step = buildStepDetail(junkOption, 0)
    if (!step) throw new Error('missing step detail')
    const diagram = buildPlanterDiagram('Small', step)
    expect(diagram.summary).toContain('junk seed')
    expect(diagram.summary).toContain('Donor 1: plant GGGGGG.')
  })
})
