import { describe, expect, it } from 'bun:test'
import {
  findNavItem,
  isActivePath,
  navItems,
  normalizePathname,
} from './navigation'

describe('normalizePathname', () => {
  it('normalizes leading and trailing slashes and empty paths', () => {
    expect(normalizePathname('')).toBe('/')
    expect(normalizePathname('/')).toBe('/')
    expect(normalizePathname('planner/')).toBe('/planner')
    expect(normalizePathname('/health///')).toBe('/health')
    expect(normalizePathname('  /scanner  ')).toBe('/scanner')
  })
})

describe('isActivePath', () => {
  it('only activates the root on the exact path', () => {
    expect(isActivePath('/', '/')).toBe(true)
    expect(isActivePath('/planner', '/')).toBe(false)
  })

  it('activates sections on subpaths too', () => {
    expect(isActivePath('/planner', '/planner')).toBe(true)
    expect(isActivePath('/planner/crosses/42', '/planner')).toBe(true)
    expect(isActivePath('/planner-extra', '/planner')).toBe(false)
    expect(isActivePath('/health', '/scanner')).toBe(false)
  })
})

describe('findNavItem', () => {
  it('resolves the section for a path', () => {
    expect(findNavItem('/')?.label).toBe('Home')
    expect(findNavItem('/planner/genes')?.label).toBe('Planner')
    expect(findNavItem('/components')?.label).toBe('Components')
    expect(findNavItem('/health')?.label).toBe('Health')
    expect(findNavItem('/unknown')).toBeUndefined()
  })

  it('keeps routes unique and labeled in navigation', () => {
    const paths = navItems.map((item) => item.to)
    expect(new Set(paths).size).toBe(paths.length)
    expect(paths).toContain('/planner')
    expect(paths).toContain('/scanner')
    expect(paths).toContain('/components')
    expect(navItems.every((item) => item.label.trim().length > 0)).toBe(true)
  })
})
