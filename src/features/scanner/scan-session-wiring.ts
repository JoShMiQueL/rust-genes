import type { ScannerController } from './scanner-controller'
import type { ScanSession } from './scan-session'

// Production controller-to-scan-session wiring. ScannerPage uses this exact
// bridge, and integration tests exercise it without rendering React.
//
// Structural frames are scan ticks only when frameCount increments. Source
// cessation is not a frame tick, but it is still a scan-sighting interruption:
// the bridge forwards an explicit null observation immediately when an active
// source becomes inactive (stop, stream end, capture error, scan failure or
// disposal). ScanSession treats that null observation plus the controller's
// monotonically increasing capture generation as capture invalidation, so an
// OCR cycle already in flight cannot validate after the source is gone.
export function connectScanSessionToController(
  controller: ScannerController,
  session: ScanSession,
): () => void {
  const initial = controller.getState()
  let lastFrameCount = initial.frameCount
  let sourceActive = initial.sourceKind !== null

  return controller.subscribe((current) => {
    const currentSourceActive = current.sourceKind !== null
    if (sourceActive && !currentSourceActive) {
      session.observeFrame(null, null, current.captureGeneration)
    }

    if (current.frameCount !== lastFrameCount) {
      lastFrameCount = current.frameCount
      if (currentSourceActive) {
        session.observeFrame(
          current.frame,
          current.structure,
          current.captureGeneration,
        )
      }
    }

    sourceActive = currentSourceActive
  })
}
