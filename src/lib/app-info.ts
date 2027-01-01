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

const UNKNOWN_BUILD_TIME = 'Fecha de build desconocida'

export function isValidBuildTime(iso: string): boolean {
  return !Number.isNaN(new Date(iso).getTime())
}

export function formatBuildTime(
  iso: string,
  locale = 'es-ES',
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
  if (!isValidBuildTime(buildTimeIso)) return 'desconocida'
  const elapsedMs = Math.max(
    0,
    now.getTime() - new Date(buildTimeIso).getTime(),
  )
  const minutes = Math.floor(elapsedMs / 60_000)
  if (minutes < 1) return 'hace menos de un minuto'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  return `hace ${Math.floor(hours / 24)} d`
}

export function describeScaffoldHealth(
  metadata: BuildMetadata,
  now: Date = new Date(),
): ScaffoldHealth {
  const issues: string[] = []
  const version = metadata.version.trim()
  const environment = metadata.environment.trim()

  if (!version) issues.push('La versión de la app está vacía.')
  if (!environment) issues.push('El entorno de build está vacío.')
  if (!isValidBuildTime(metadata.buildTime)) {
    issues.push('La hora de build no es una fecha ISO válida.')
  }

  const alive = issues.length === 0
  return {
    alive,
    label: alive ? 'Scaffold vivo' : 'Scaffold con incidencias',
    summary: alive
      ? `Rust Genes ${version} responde en entorno ${environment}.`
      : 'El scaffold ha arrancado, pero faltan metadatos de build válidos.',
    buildAge: formatBuildAge(metadata.buildTime, now),
    issues,
  }
}
