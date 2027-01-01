import { describe, expect, it } from 'bun:test'
import {
  describeScaffoldHealth,
  formatBuildAge,
  formatBuildTime,
  type BuildMetadata,
} from './app-info'

const metadata: BuildMetadata = {
  version: '0.1.0',
  buildTime: '2027-01-01T10:00:00.000Z',
  environment: 'production',
}

describe('formatBuildAge', () => {
  it('summarizes elapsed time in the most readable unit', () => {
    const now = new Date('2027-01-01T10:00:00.000Z')
    expect(
      formatBuildAge(metadata.buildTime, new Date('2027-01-01T10:00:30.000Z')),
    ).toBe('less than a minute ago')
    expect(
      formatBuildAge(metadata.buildTime, new Date('2027-01-01T10:05:00.000Z')),
    ).toBe('5 min ago')
    expect(
      formatBuildAge(metadata.buildTime, new Date('2027-01-01T12:00:00.000Z')),
    ).toBe('2 h ago')
    expect(
      formatBuildAge(metadata.buildTime, new Date('2027-01-04T10:00:00.000Z')),
    ).toBe('3 d ago')
    expect(formatBuildAge(metadata.buildTime, now)).toBe(
      'less than a minute ago',
    )
  })

  it('treats future dates as freshly built and invalid dates as unknown', () => {
    expect(
      formatBuildAge(metadata.buildTime, new Date('2027-01-01T09:00:00.000Z')),
    ).toBe('less than a minute ago')
    expect(formatBuildAge('not-a-date')).toBe('unknown')
  })
})

describe('formatBuildTime', () => {
  it('formats a valid ISO date in UTC', () => {
    const formatted = formatBuildTime(metadata.buildTime, 'en-US', 'UTC')
    expect(formatted).toMatch(/2027/)
    expect(formatted).toMatch(/10:00:00/)
  })

  it('returns explicit text when the date is invalid', () => {
    expect(formatBuildTime('invalid')).toBe('Unknown build time')
  })
})

describe('describeScaffoldHealth', () => {
  it('marks the scaffold as alive when metadata is valid', () => {
    const health = describeScaffoldHealth(
      metadata,
      new Date('2027-01-01T10:30:00.000Z'),
    )
    expect(health.alive).toBe(true)
    expect(health.label).toBe('Scaffold alive')
    expect(health.summary).toContain('0.1.0')
    expect(health.summary).toContain('production')
    expect(health.buildAge).toBe('30 min ago')
    expect(health.issues).toEqual([])
  })

  it('accumulates all issues when metadata is missing', () => {
    const health = describeScaffoldHealth(
      { version: '  ', buildTime: 'bad', environment: '' },
      new Date('2027-01-01T10:00:00.000Z'),
    )
    expect(health.alive).toBe(false)
    expect(health.label).toBe('Scaffold has issues')
    expect(health.issues).toHaveLength(3)
    expect(health.buildAge).toBe('unknown')
  })
})
