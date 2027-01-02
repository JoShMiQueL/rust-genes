// In-memory bridge between the scanner session and the planner pool.
// The store holds only the latest stability-verified scan reading and is
// never persisted: scan readings are session-scoped by design (M4.x rule),
// so a page reload clears it and the planner control disables itself.
export interface VerifiedScanReading {
  readonly genes: string
  readonly quantity: number | null
}

export interface ScanReadingStore {
  get(): VerifiedScanReading | null
  publish(reading: VerifiedScanReading): void
  subscribe(listener: () => void): () => void
}

export function createScanReadingStore(): ScanReadingStore {
  let latest: VerifiedScanReading | null = null
  const listeners = new Set<() => void>()
  return {
    get(): VerifiedScanReading | null {
      return latest
    },
    publish(reading: VerifiedScanReading): void {
      latest = reading
      for (const listener of listeners) listener()
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

// App-wide singleton consumed by ScannerPage (publisher) and PlannerPage
// (consumer). Module state only: no storage, no DOM, no dates.
export const latestVerifiedScanReadingStore = createScanReadingStore()
