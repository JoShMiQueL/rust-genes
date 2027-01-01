import { describe, expect, it } from 'bun:test'
import {
  findNavItem,
  isActivePath,
  navItems,
  normalizePathname,
} from './navigation'

describe('normalizePathname', () => {
  it('normaliza barras iniciales, finales y rutas vacías', () => {
    expect(normalizePathname('')).toBe('/')
    expect(normalizePathname('/')).toBe('/')
    expect(normalizePathname('planner/')).toBe('/planner')
    expect(normalizePathname('/health///')).toBe('/health')
    expect(normalizePathname('  /scanner  ')).toBe('/scanner')
  })
})

describe('isActivePath', () => {
  it('solo activa la raíz en la ruta exacta', () => {
    expect(isActivePath('/', '/')).toBe(true)
    expect(isActivePath('/planner', '/')).toBe(false)
  })

  it('activa secciones también en subrutas', () => {
    expect(isActivePath('/planner', '/planner')).toBe(true)
    expect(isActivePath('/planner/cruces/42', '/planner')).toBe(true)
    expect(isActivePath('/planner-extra', '/planner')).toBe(false)
    expect(isActivePath('/health', '/scanner')).toBe(false)
  })
})

describe('findNavItem', () => {
  it('resuelve la sección correspondiente a una ruta', () => {
    expect(findNavItem('/')?.label).toBe('Inicio')
    expect(findNavItem('/planner/genes')?.label).toBe('Planner')
    expect(findNavItem('/health')?.label).toBe('Estado')
    expect(findNavItem('/desconocida')).toBeUndefined()
  })

  it('mantiene rutas únicas y con etiqueta en la navegación', () => {
    const paths = navItems.map((item) => item.to)
    expect(new Set(paths).size).toBe(paths.length)
    expect(paths).toContain('/planner')
    expect(paths).toContain('/scanner')
    expect(navItems.every((item) => item.label.trim().length > 0)).toBe(true)
  })
})
