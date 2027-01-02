import { describe, expect, it } from 'bun:test'
import { createScanReadingStore } from './scan-reading-store'

describe('createScanReadingStore', () => {
  it('starts empty and publishes the latest verified reading', () => {
    const store = createScanReadingStore()
    expect(store.get()).toBeNull()
    store.publish({ genes: 'GGGYYY', quantity: 3 })
    expect(store.get()).toEqual({ genes: 'GGGYYY', quantity: 3 })
    store.publish({ genes: 'YYGGYY', quantity: null })
    expect(store.get()).toEqual({ genes: 'YYGGYY', quantity: null })
  })

  it('notifies subscribers on publish and stops after unsubscribe', () => {
    const store = createScanReadingStore()
    let notifications = 0
    const unsubscribe = store.subscribe(() => {
      notifications += 1
    })
    store.publish({ genes: 'GGGYYY', quantity: null })
    expect(notifications).toBe(1)
    expect(store.get()).toEqual({ genes: 'GGGYYY', quantity: null })
    unsubscribe()
    store.publish({ genes: 'HHWWXX', quantity: 1 })
    expect(notifications).toBe(1)
    expect(store.get()).toEqual({ genes: 'HHWWXX', quantity: 1 })
  })

  it('keeps stores independent (no shared module state)', () => {
    const first = createScanReadingStore()
    const second = createScanReadingStore()
    first.publish({ genes: 'GGGYYY', quantity: 1 })
    expect(second.get()).toBeNull()
  })
})
