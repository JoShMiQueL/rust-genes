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
  it('resume el tiempo transcurrido en la unidad más legible', () => {
    const now = new Date('2027-01-01T10:00:00.000Z')
    expect(
      formatBuildAge(metadata.buildTime, new Date('2027-01-01T10:00:30.000Z')),
    ).toBe('hace menos de un minuto')
    expect(
      formatBuildAge(metadata.buildTime, new Date('2027-01-01T10:05:00.000Z')),
    ).toBe('hace 5 min')
    expect(
      formatBuildAge(metadata.buildTime, new Date('2027-01-01T12:00:00.000Z')),
    ).toBe('hace 2 h')
    expect(
      formatBuildAge(metadata.buildTime, new Date('2027-01-04T10:00:00.000Z')),
    ).toBe('hace 3 d')
    expect(formatBuildAge(metadata.buildTime, now)).toBe(
      'hace menos de un minuto',
    )
  })

  it('trata fechas futuras como recién construidas y fechas inválidas como desconocidas', () => {
    expect(
      formatBuildAge(metadata.buildTime, new Date('2027-01-01T09:00:00.000Z')),
    ).toBe('hace menos de un minuto')
    expect(formatBuildAge('no-es-una-fecha')).toBe('desconocida')
  })
})

describe('formatBuildTime', () => {
  it('formatea una fecha ISO válida en UTC', () => {
    const formatted = formatBuildTime(metadata.buildTime, 'en-US', 'UTC')
    expect(formatted).toMatch(/2027/)
    expect(formatted).toMatch(/10:00:00/)
  })

  it('devuelve un texto explícito si la fecha no es válida', () => {
    expect(formatBuildTime('invalid')).toBe('Fecha de build desconocida')
  })
})

describe('describeScaffoldHealth', () => {
  it('marca el scaffold como vivo cuando los metadatos son válidos', () => {
    const health = describeScaffoldHealth(
      metadata,
      new Date('2027-01-01T10:30:00.000Z'),
    )
    expect(health.alive).toBe(true)
    expect(health.label).toBe('Scaffold vivo')
    expect(health.summary).toContain('0.1.0')
    expect(health.summary).toContain('production')
    expect(health.buildAge).toBe('hace 30 min')
    expect(health.issues).toEqual([])
  })

  it('acumula todas las incidencias cuando faltan metadatos', () => {
    const health = describeScaffoldHealth(
      { version: '  ', buildTime: 'bad', environment: '' },
      new Date('2027-01-01T10:00:00.000Z'),
    )
    expect(health.alive).toBe(false)
    expect(health.label).toBe('Scaffold con incidencias')
    expect(health.issues).toHaveLength(3)
    expect(health.buildAge).toBe('desconocida')
  })
})
