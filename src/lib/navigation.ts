export const APP_ROUTE_PATHS = ['/', '/planner', '/scanner', '/health'] as const
export type AppRoutePath = (typeof APP_ROUTE_PATHS)[number]

export interface NavItem {
  to: AppRoutePath
  label: string
  description: string
}

export const navItems: readonly NavItem[] = [
  {
    to: '/',
    label: 'Inicio',
    description: 'Resumen del proyecto y accesos rápidos.',
  },
  {
    to: '/planner',
    label: 'Planner',
    description: 'Planificador de cruce de genes (próximo milestone).',
  },
  {
    to: '/scanner',
    label: 'Escáner',
    description: 'Escáner de inventario y genes (próximo milestone).',
  },
  {
    to: '/health',
    label: 'Estado',
    description: 'Comprobación de salud y metadatos del scaffold.',
  },
]

export function normalizePathname(pathname: string): string {
  const trimmed = pathname.trim()
  if (!trimmed || trimmed === '/') return '/'
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return withLeadingSlash.replace(/\/+$/, '') || '/'
}

export function isActivePath(pathname: string, target: AppRoutePath): boolean {
  const current = normalizePathname(pathname)
  if (target === '/') return current === '/'
  return current === target || current.startsWith(`${target}/`)
}

export function findNavItem(pathname: string): NavItem | undefined {
  const current = normalizePathname(pathname)
  return navItems.find((item) => isActivePath(current, item.to))
}
