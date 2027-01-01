import { describe, expect, it } from 'bun:test'
import { SimulationFrameSource } from './frame-source'
import { scanFrameStructure } from './model'

describe('SimulationFrameSource', () => {
  it('produces deterministic synthetic frames that exercise structure state transitions', async () => {
    const source = new SimulationFrameSource(2)
    await source.start()
    const scans = []
    for (let index = 0; index < 8; index += 1) {
      const frame = source.readFrame()
      expect(frame).not.toBeNull()
      if (frame !== null) scans.push(scanFrameStructure(frame))
    }
    expect(scans.every((scan) => scan.grid?.format === '3x6')).toBe(true)
    expect(scans.slice(0, 6).every((scan) => scan.selectedCell !== null)).toBe(
      true,
    )
    expect(scans[6]?.selectedCell).toBeNull()
    expect(scans.some((scan) => scan.selectedCell?.occupancy.occupied)).toBe(
      true,
    )
    expect(
      scans.some((scan) => scan.selectedCell?.occupancy.occupied === false),
    ).toBe(true)
    await source.stop()
    expect(source.readFrame()).toBeNull()
  })
})
