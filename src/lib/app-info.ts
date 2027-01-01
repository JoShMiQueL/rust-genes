export interface BuildMetadata {
  version: string
  buildTime: string
  environment: string
}

export interface ScaffoldHealth {
  alive: boolean
  label: string
  summary: string
  buildAge: string
  issues: string[]
}

const UNKNOWN_BUILD_TIME = 'Unknown build time'

export function isValidBuildTime(iso: string): boolean {
  return !Number.isNaN(new Date(iso).getTime())
}

export function formatBuildTime(
  iso: string,
  locale = 'en-US',
  timeZone = 'UTC',
): string {
  if (!isValidBuildTime(iso)) return UNKNOWN_BUILD_TIME
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone,
  }).format(new Date(iso))
}

export function formatBuildAge(
  buildTimeIso: string,
  now: Date = new Date(),
): string {
  if (!isValidBuildTime(buildTimeIso)) return 'unknown'
  const elapsedMs = Math.max(
    0,
    now.getTime() - new Date(buildTimeIso).getTime(),
  )
  const minutes = Math.floor(elapsedMs / 60_000)
  if (minutes < 1) return 'less than a minute ago'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.floor(hours / 24)} d ago`
}

export function describeScaffoldHealth(
  metadata: BuildMetadata,
  now: Date = new Date(),
): ScaffoldHealth {
  const issues: string[] = []
  const version = metadata.version.trim()
  const environment = metadata.environment.trim()

  if (!version) issues.push('App version is empty.')
  if (!environment) issues.push('Build environment is empty.')
  if (!isValidBuildTime(metadata.buildTime)) {
    issues.push('Build time is not a valid ISO date.')
  }

  const alive = issues.length === 0
  return {
    alive,
    label: alive ? 'Scaffold alive' : 'Scaffold has issues',
    summary: alive
      ? `Rust Genes ${version} responds in ${environment} environment.`
      : 'The scaffold started, but valid build metadata is missing.',
    buildAge: formatBuildAge(metadata.buildTime, now),
    issues,
  }
}
