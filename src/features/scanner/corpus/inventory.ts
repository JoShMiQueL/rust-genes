import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const SCANNER_CORPUS_ANNOTATION_SCHEMA_VERSION = 1 as const
export const SCANNER_CORPUS_ROOT = 'training' as const

export const SCANNER_CORPUS_GRID_KIND_LABELS = {
  'small-stash': 'Small Stash',
  'small-wooden-box': 'Small Wooden Box',
  'large-wooden-box': 'Large Wooden Box',
} as const
export type ScannerCorpusGridKind = keyof typeof SCANNER_CORPUS_GRID_KIND_LABELS
export type ScannerCorpusGridKindLabel =
  (typeof SCANNER_CORPUS_GRID_KIND_LABELS)[ScannerCorpusGridKind]

export interface ScannerCorpusLargeCapture {
  readonly fileName: string
  readonly path: string
  readonly genes: string
  readonly quantity: number
  readonly row: number
  readonly col: number
}

export interface ScannerCorpusSelectedCell {
  readonly row: number
  readonly col: number
}

export interface ScannerCorpusAnnotatedGrid {
  readonly role: 'chest'
  readonly kind: ScannerCorpusGridKindLabel
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly cols: number
  readonly rows: number
  readonly selectedCell: ScannerCorpusSelectedCell | null
  readonly selectedQuantity: number | null
}

export interface ScannerCorpusGridAnnotation {
  readonly schemaVersion: typeof SCANNER_CORPUS_ANNOTATION_SCHEMA_VERSION
  readonly image: string
  readonly capture: {
    readonly width: number
    readonly height: number
    readonly uiScale: number | null
    readonly window: string
    readonly notes: string
  }
  readonly grids: readonly ScannerCorpusAnnotatedGrid[]
}

export interface ScannerCorpusGridCapture {
  readonly fileName: string
  readonly path: string
  readonly annotationPath: string
  readonly annotation: ScannerCorpusGridAnnotation
}

export interface ScannerCorpusNegativeCapture {
  readonly fileName: string
  readonly path: string
}

export interface ScannerCorpusInventory {
  readonly root: string
  readonly present: boolean
  readonly errors: readonly string[]
  readonly largeVerified: readonly ScannerCorpusLargeCapture[]
  readonly largeOcrReview: readonly ScannerCorpusLargeCapture[]
  readonly gridVerified: readonly ScannerCorpusGridCapture[]
  readonly gridNegative: readonly ScannerCorpusNegativeCapture[]
}

const LARGE_FILE_PATTERN = /^([GYHWX]{6})-x(\d{1,4})-r([1-8])c([1-6])\.png$/
const GRID_KIND_ROWS_COLS: Record<ScannerCorpusGridKind, [number, number]> = {
  'small-stash': [1, 6],
  'small-wooden-box': [3, 6],
  'large-wooden-box': [8, 6],
}

function portablePath(path: string): string {
  return path.replaceAll('\\', '/')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function exactKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
): string[] {
  return Object.keys(value).filter((key) => !allowed.includes(key))
}

function positiveInteger(value: unknown): value is number {
  return Number.isInteger(value) && typeof value === 'number' && value > 0
}

function parseLargeFile(
  directory: string,
  fileName: string,
  errors: string[],
): ScannerCorpusLargeCapture | null {
  const match = fileName.match(LARGE_FILE_PATTERN)
  if (match === null) {
    errors.push(
      `${directory}/${fileName}: malformed large-box capture filename`,
    )
    return null
  }
  const quantity = Number.parseInt(match[2] ?? '', 10)
  const row = Number.parseInt(match[3] ?? '', 10)
  const col = Number.parseInt(match[4] ?? '', 10)
  if (quantity < 1 || quantity > 1000) {
    errors.push(`${directory}/${fileName}: quantity must be 1..1000`)
    return null
  }
  return {
    fileName,
    path: portablePath(join(directory, fileName)),
    genes: match[1] ?? '',
    quantity,
    row,
    col,
  }
}

function parseSelectedCell(
  value: unknown,
  path: string,
  errors: string[],
): ScannerCorpusSelectedCell | null {
  if (value === null) return null
  if (!isRecord(value)) {
    errors.push(`${path}: expected an object or null`)
    return null
  }
  for (const key of exactKeys(value, ['row', 'col'])) {
    errors.push(`${path}.${key}: unknown key`)
  }
  if (!positiveInteger(value.row) || !positiveInteger(value.col)) {
    errors.push(`${path}: row and col must be positive integers`)
    return null
  }
  return { row: value.row, col: value.col }
}

function validateCapture(
  value: unknown,
  annotationPath: string,
  errors: string[],
): ScannerCorpusGridAnnotation['capture'] {
  const fallback = { width: 0, height: 0, uiScale: null, window: '', notes: '' }
  if (!isRecord(value)) {
    errors.push(`${annotationPath}.capture: expected an object`)
    return fallback
  }
  for (const key of exactKeys(value, [
    'width',
    'height',
    'uiScale',
    'window',
    'notes',
  ])) {
    errors.push(`${annotationPath}.capture.${key}: unknown key`)
  }
  if (!positiveInteger(value.width) || !positiveInteger(value.height)) {
    errors.push(
      `${annotationPath}.capture: width/height must be positive integers`,
    )
  }
  if (
    value.uiScale !== null &&
    (typeof value.uiScale !== 'number' || value.uiScale <= 0)
  ) {
    errors.push(
      `${annotationPath}.capture.uiScale: expected null or a positive number`,
    )
  }
  if (typeof value.window !== 'string') {
    errors.push(`${annotationPath}.capture.window: expected a string`)
  }
  if (typeof value.notes !== 'string') {
    errors.push(`${annotationPath}.capture.notes: expected a string`)
  }
  return {
    width: Number(value.width),
    height: Number(value.height),
    uiScale: typeof value.uiScale === 'number' ? value.uiScale : null,
    window: typeof value.window === 'string' ? value.window : '',
    notes: typeof value.notes === 'string' ? value.notes : '',
  }
}

function validateGrid(
  value: unknown,
  gridPath: string,
  errors: string[],
  capture: ScannerCorpusGridAnnotation['capture'],
): ScannerCorpusAnnotatedGrid | null {
  if (!isRecord(value)) {
    errors.push(`${gridPath}: expected an object`)
    return null
  }
  for (const key of exactKeys(value, [
    'role',
    'kind',
    'x',
    'y',
    'w',
    'h',
    'cols',
    'rows',
    'selectedCell',
    'selectedQuantity',
  ])) {
    errors.push(`${gridPath}.${key}: unknown key`)
  }
  if (value.role !== 'chest') {
    errors.push(
      `${gridPath}.role: only chest annotations are currently supported`,
    )
    return null
  }
  const kindEntry = Object.entries(SCANNER_CORPUS_GRID_KIND_LABELS).find(
    ([, label]) => label === value.kind,
  )
  if (kindEntry === undefined) {
    errors.push(`${gridPath}.kind: unsupported chest kind`)
    return null
  }
  const [expectedRows, expectedCols] =
    GRID_KIND_ROWS_COLS[kindEntry[0] as ScannerCorpusGridKind]
  // Source-pixel bounds: x/y are finite non-negative integer coordinates
  // and w/h positive integers, and the annotated rectangle must fit inside
  // the declared capture dimensions (right/bottom edges inclusive, so
  // x + w <= width and y + h <= height).
  if (
    !Number.isInteger(value.x) ||
    !Number.isInteger(value.y) ||
    Number(value.x) < 0 ||
    Number(value.y) < 0 ||
    !positiveInteger(value.w) ||
    !positiveInteger(value.h)
  ) {
    errors.push(
      `${gridPath}: x/y must be non-negative integers and w/h positive integers`,
    )
  } else if (
    positiveInteger(capture.width) &&
    positiveInteger(capture.height) &&
    (Number(value.x) + Number(value.w) > capture.width ||
      Number(value.y) + Number(value.h) > capture.height)
  ) {
    errors.push(
      `${gridPath}: bounds exceed the declared ${capture.width}x${capture.height} capture`,
    )
  }
  if (value.rows !== expectedRows || value.cols !== expectedCols) {
    errors.push(
      `${gridPath}: ${String(value.kind)} must be ${expectedRows}x${expectedCols}`,
    )
  }
  const selectedCell = parseSelectedCell(
    value.selectedCell,
    `${gridPath}.selectedCell`,
    errors,
  )
  if (
    selectedCell !== null &&
    (selectedCell.row > expectedRows || selectedCell.col > expectedCols)
  ) {
    errors.push(
      `${gridPath}.selectedCell: outside ${expectedRows}x${expectedCols}`,
    )
  }
  // Correspondence invariant: selectedQuantity is null exactly when no
  // chest cell is selected, and a valid positive integer 1..1000 when one
  // is. Rust hides x1, but annotations record the inferred value 1.
  if (selectedCell === null) {
    if (value.selectedQuantity !== null) {
      errors.push(
        `${gridPath}.selectedQuantity: must be null when no chest cell is selected`,
      )
    }
  } else if (
    !positiveInteger(value.selectedQuantity) ||
    Number(value.selectedQuantity) > 1000
  ) {
    errors.push(
      `${gridPath}.selectedQuantity: expected 1..1000 when a chest cell is selected`,
    )
  }
  return {
    role: 'chest',
    kind: value.kind as ScannerCorpusGridKindLabel,
    x: Number(value.x),
    y: Number(value.y),
    w: Number(value.w),
    h: Number(value.h),
    cols: Number(value.cols),
    rows: Number(value.rows),
    selectedCell,
    selectedQuantity:
      typeof value.selectedQuantity === 'number'
        ? value.selectedQuantity
        : null,
  }
}

function validateAnnotation(
  value: unknown,
  annotationPath: string,
  errors: string[],
): ScannerCorpusGridAnnotation | null {
  if (!isRecord(value)) {
    errors.push(`${annotationPath}: root must be an object`)
    return null
  }
  for (const key of exactKeys(value, [
    'schemaVersion',
    'image',
    'capture',
    'grids',
  ])) {
    errors.push(`${annotationPath}.${key}: unknown key`)
  }
  // Omission is the documented legacy form of the initial December 2026
  // owner annotations. An explicitly present schemaVersion must be exactly
  // the schema-v1 integer: null, wrong types and other versions are errors.
  if (
    'schemaVersion' in value &&
    value.schemaVersion !== SCANNER_CORPUS_ANNOTATION_SCHEMA_VERSION
  ) {
    errors.push(
      `${annotationPath}.schemaVersion: expected ${SCANNER_CORPUS_ANNOTATION_SCHEMA_VERSION} when present (omit only for legacy v1 annotations)`,
    )
  }
  if (typeof value.image !== 'string' || value.image.length === 0) {
    errors.push(`${annotationPath}.image: expected a non-empty string`)
  }
  const capture = validateCapture(value.capture, annotationPath, errors)
  if (!Array.isArray(value.grids)) {
    errors.push(`${annotationPath}.grids: expected an array`)
    return null
  }
  const grids = value.grids
    .map((gridValue, index) =>
      validateGrid(
        gridValue,
        `${annotationPath}.grids[${index}]`,
        errors,
        capture,
      ),
    )
    .filter((grid) => grid !== null)
  if (grids.length !== 1) {
    errors.push(`${annotationPath}.grids: expected exactly one chest grid`)
  }
  return {
    schemaVersion: SCANNER_CORPUS_ANNOTATION_SCHEMA_VERSION,
    image: typeof value.image === 'string' ? value.image : '',
    capture,
    grids,
  }
}

function listFiles(directory: string, extension: string): string[] {
  if (!existsSync(directory)) return []
  return readdirSync(directory)
    .filter((fileName) => fileName.endsWith(extension))
    .sort()
}

function loadLargeDirectory(
  directory: string,
  errors: string[],
): ScannerCorpusLargeCapture[] {
  return listFiles(directory, '.png')
    .map((fileName) => parseLargeFile(directory, fileName, errors))
    .filter((capture) => capture !== null)
}

export function discoverScannerCorpus(
  root: string = SCANNER_CORPUS_ROOT,
): ScannerCorpusInventory {
  const errors: string[] = []
  const verifiedLargeDirectory = join(root, 'verified')
  const reviewLargeDirectory = join(root, 'failed')
  const gridVerifiedDirectory = join(root, 'grids', 'verified')
  const gridNegativeDirectory = join(root, 'grids', 'failed')
  const gridAnnotationsDirectory = join(root, 'grids', 'annotations')

  const largeVerified = loadLargeDirectory(verifiedLargeDirectory, errors)
  const largeOcrReview = loadLargeDirectory(reviewLargeDirectory, errors)
  const gridImageNames = listFiles(gridVerifiedDirectory, '.png')
  const annotationNames = listFiles(gridAnnotationsDirectory, '.json')
  const gridVerified: ScannerCorpusGridCapture[] = []
  const annotatedImages = new Set<string>()

  for (const annotationName of annotationNames) {
    const annotationPath = portablePath(
      join(gridAnnotationsDirectory, annotationName),
    )
    let parsed: unknown
    try {
      parsed = JSON.parse(readFileSync(annotationPath, 'utf8'))
    } catch (error) {
      errors.push(
        `${annotationPath}: invalid JSON (${error instanceof Error ? error.message : String(error)})`,
      )
      continue
    }
    const annotation = validateAnnotation(parsed, annotationPath, errors)
    if (annotation === null) continue
    const expectedImage = annotationName.replace(/\.json$/, '.png')
    if (annotation.image !== expectedImage) {
      errors.push(`${annotationPath}.image: expected ${expectedImage}`)
    }
    annotatedImages.add(annotation.image)
    const imagePath = join(gridVerifiedDirectory, annotation.image)
    if (!gridImageNames.includes(annotation.image) || !existsSync(imagePath)) {
      errors.push(
        `${annotationPath}: annotated image is missing from grids/verified`,
      )
      continue
    }
    gridVerified.push({
      fileName: annotation.image,
      path: portablePath(imagePath),
      annotationPath,
      annotation,
    })
  }

  for (const imageName of gridImageNames) {
    if (!annotatedImages.has(imageName)) {
      errors.push(
        `grids/verified/${imageName}: missing matching annotation JSON`,
      )
    }
  }
  const gridNegative = listFiles(gridNegativeDirectory, '.png').map(
    (fileName) => ({
      fileName,
      path: portablePath(join(gridNegativeDirectory, fileName)),
    }),
  )

  const present =
    largeVerified.length > 0 ||
    largeOcrReview.length > 0 ||
    gridVerified.length > 0 ||
    gridNegative.length > 0 ||
    annotationNames.length > 0
  if (present) {
    for (const directory of [
      verifiedLargeDirectory,
      reviewLargeDirectory,
      gridVerifiedDirectory,
      gridNegativeDirectory,
      gridAnnotationsDirectory,
    ]) {
      if (!existsSync(directory)) {
        errors.push(
          `${portablePath(directory)}: required corpus directory is missing`,
        )
      }
    }
  }

  return {
    root,
    present,
    errors,
    largeVerified,
    largeOcrReview,
    gridVerified: gridVerified.sort((a, b) =>
      a.fileName.localeCompare(b.fileName),
    ),
    gridNegative,
  }
}
