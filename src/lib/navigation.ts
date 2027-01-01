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
    label: 'Home',
    description: 'Project overview and quick links.',
  },
  {
    to: '/planner',
    label: 'Planner',
    description: 'Gene crossbreeding planner (next milestone).',
  },
  {
    to: '/scanner',
    label: 'Scanner',
    description: 'Inventory and gene scanner (next milestone).',
  },
  {
    to: '/health',
    label: 'Health',
    description: 'Scaffold health check and metadata.',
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
