import {
  SCAN_STABILITY_TICKS,
  type ScanEvent,
  type ScanReading,
  type ScanStabilityState,
} from './types'

export interface ScanStabilityResult {
  readonly state: ScanStabilityState
  readonly event: ScanEvent | null
}

export function initialScanStabilityState(): ScanStabilityState {
  return {
    pendingKey: null,
    pendingCount: 0,
    acceptedKeys: new Set<string>(),
  }
}

function validCellPart(value: number | null): value is number {
  return value !== null && Number.isInteger(value) && value > 0
}

export function scanReadingKey(reading: ScanReading): string | null {
  if (
    reading.genes === null ||
    !/^[GYHWX]{6}$/.test(reading.genes) ||
    !validCellPart(reading.row) ||
    !validCellPart(reading.col)
  ) {
    return null
  }
  return `${reading.genes}@${reading.row},${reading.col}`
}

export function observeScanReading(
  state: ScanStabilityState,
  reading: ScanReading | null,
): ScanStabilityResult {
  const key = reading === null ? null : scanReadingKey(reading)
  if (key === null || reading === null) {
    return {
      state: {
        ...state,
        pendingKey: null,
        pendingCount: 0,
      },
      event: null,
    }
  }

  const pendingCount = key === state.pendingKey ? state.pendingCount + 1 : 1
  const nextState: ScanStabilityState = {
    ...state,
    pendingKey: key,
    pendingCount,
  }
  if (pendingCount < SCAN_STABILITY_TICKS) {
    return { state: nextState, event: null }
  }
  if (state.acceptedKeys.has(key)) {
    if (pendingCount === SCAN_STABILITY_TICKS) {
      return {
        state: nextState,
        event: {
          type: 'duplicate',
          key,
          reading,
        },
      }
    }
    return { state: nextState, event: null }
  }

  const acceptedKeys = new Set(state.acceptedKeys)
  acceptedKeys.add(key)
  return {
    state: {
      ...nextState,
      acceptedKeys,
    },
    event: {
      type: 'accepted',
      key,
      reading,
    },
  }
}

export interface ScanSequenceResult {
  readonly state: ScanStabilityState
  readonly events: readonly ScanEvent[]
}

export function observeScanSequence(
  readings: readonly (ScanReading | null)[],
): ScanSequenceResult {
  let state = initialScanStabilityState()
  const events: ScanEvent[] = []
  for (const reading of readings) {
    const result = observeScanReading(state, reading)
    state = result.state
    if (result.event !== null) events.push(result.event)
  }
  return { state, events }
}
