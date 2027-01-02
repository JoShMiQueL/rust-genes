import { detectBlueRegions, isSelectionBlue } from './selection'
import type { PixelFrame } from './types'
import { type DetectedGrid, type GridBounds } from './types'

export interface GridDetectionOptions {
  readonly x0Ratio?: number
  readonly x1Ratio?: number
  readonly y0Ratio?: number
  readonly y1Ratio?: number
  readonly minRows?: number
  readonly maxRows?: number
  readonly minCols?: number
  readonly maxCols?: number
}

interface ProfilePeak {
  readonly position: number
  readonly strength: number
}

interface LatticeFit {
  readonly positions: readonly number[]
  readonly pitch: number
  readonly score: number
  readonly meanError: number
  readonly rightmost: number
}

function brightness(frame: PixelFrame, x: number, y: number): number {
  const xx = Math.max(0, Math.min(frame.width - 1, Math.round(x)))
  const yy = Math.max(0, Math.min(frame.height - 1, Math.round(y)))
  const offset = (yy * frame.width + xx) * 4
  const red = frame.data[offset] ?? 0
  const green = frame.data[offset + 1] ?? 0
  const blue = frame.data[offset + 2] ?? 0
  return (red + green + blue) / 3
}

// Blue selection pixels must not contribute lattice-line evidence: the
// selection is itself a rectangle, and its hard edges otherwise masquerade
// as horizontal/vertical grid lines (review reproduction: a lone selection
// or blue rectangle pattern chained into a full lattice). A sample touching
// blue is excluded, so selection edges cannot fabricate line support. Real
// grid lines survive because they extend across the many non-selected cells
// and because the translucent selection does not recolor the dark valley
// pixels enough to pass the blue test there.
function sampleBlue(frame: PixelFrame, x: number, y: number): boolean {
  const xx = Math.max(0, Math.min(frame.width - 1, Math.round(x)))
  const yy = Math.max(0, Math.min(frame.height - 1, Math.round(y)))
  const offset = (yy * frame.width + xx) * 4
  return isSelectionBlue(
    frame.data[offset] ?? 0,
    frame.data[offset + 1] ?? 0,
    frame.data[offset + 2] ?? 0,
  )
}

function smooth(values: Float32Array, radius: number): Float32Array {
  const out = new Float32Array(values.length)
  for (let index = 0; index < values.length; index += 1) {
    let total = 0
    let count = 0
    for (let delta = -radius; delta <= radius; delta += 1) {
      const at = index + delta
      if (at >= 0 && at < values.length) {
        total += values[at] ?? 0
        count += 1
      }
    }
    out[index] = count === 0 ? 0 : total / count
  }
  return out
}

function edgeProfile(
  frame: PixelFrame,
  axis: 'x' | 'y',
  lineStart: number,
  lineEnd: number,
  acrossStart: number,
  acrossEnd: number,
): Float32Array {
  const size = axis === 'x' ? frame.width : frame.height
  const values = new Float32Array(size)
  const scale = Math.max(frame.width, frame.height)
  const edgeDistance = Math.max(1, Math.round(scale / 540))
  // Rust inventory grid lines are narrow dark valleys (1-3 px) rather than
  // step edges, so the projection combines the classic step-edge response
  // with a valley-darkness response: how much darker is this position than
  // its symmetric neighbourhood a few pixels away.
  const valleyArm = Math.max(3, Math.round(frame.height / 216))
  const acrossLength = Math.max(1, acrossEnd - acrossStart)
  const acrossStep = Math.max(1, Math.floor(acrossLength / 360))
  const start = Math.max(
    Math.max(edgeDistance, valleyArm),
    Math.floor(lineStart),
  )
  const end = Math.min(
    size - Math.max(edgeDistance, valleyArm) - 1,
    Math.ceil(lineEnd),
  )

  for (let position = start; position <= end; position += 1) {
    let total = 0
    let count = 0
    for (
      let across = Math.floor(acrossStart);
      across < acrossEnd;
      across += acrossStep
    ) {
      const before =
        axis === 'x'
          ? brightness(frame, position - edgeDistance, across)
          : brightness(frame, across, position - edgeDistance)
      const after =
        axis === 'x'
          ? brightness(frame, position + edgeDistance, across)
          : brightness(frame, across, position + edgeDistance)
      const center =
        axis === 'x'
          ? brightness(frame, position, across)
          : brightness(frame, across, position)
      const valleyBefore =
        axis === 'x'
          ? brightness(frame, position - valleyArm, across)
          : brightness(frame, across, position - valleyArm)
      const valleyAfter =
        axis === 'x'
          ? brightness(frame, position + valleyArm, across)
          : brightness(frame, across, position + valleyArm)
      const valley = Math.max(
        0,
        Math.min(60, Math.min(valleyBefore, valleyAfter) - center),
      )
      total += Math.min(90, Math.abs(after - before)) + valley
      count += 1
    }
    values[position] = count === 0 ? 0 : total / count
  }

  return smooth(values, Math.max(1, Math.round(scale / 500)))
}

function rawPeaks(profile: Float32Array): ProfilePeak[] {
  const peaks: ProfilePeak[] = []
  for (let index = 1; index < profile.length - 1; index += 1) {
    const strength = profile[index] ?? 0
    if (
      strength > 0 &&
      strength >= (profile[index - 1] ?? 0) &&
      strength >= (profile[index + 1] ?? 0)
    ) {
      peaks.push({ position: index, strength })
    }
  }
  return peaks
}

function usefulPeaks(
  profile: Float32Array,
  start: number,
  end: number,
  minimumDistance: number,
): ProfilePeak[] {
  const candidates = rawPeaks(profile).filter(
    (peak) => peak.position >= start && peak.position <= end,
  )
  const strongest = candidates.reduce(
    (maximum, peak) => Math.max(maximum, peak.strength),
    0,
  )
  if (strongest <= 0) return []
  const threshold = strongest * 0.12
  const byStrength = candidates
    .filter((peak) => peak.strength >= threshold)
    .sort((a, b) => b.strength - a.strength)
  const picked: ProfilePeak[] = []
  for (const peak of byStrength) {
    if (
      picked.every(
        (other) => Math.abs(other.position - peak.position) >= minimumDistance,
      )
    ) {
      picked.push(peak)
    }
  }
  return picked.sort((a, b) => a.position - b.position)
}

function pitchCandidates(
  peaks: readonly ProfilePeak[],
  minimumPitch: number,
  maximumPitch: number,
): number[] {
  const votes = new Map<number, number>()
  for (let left = 0; left < peaks.length; left += 1) {
    const a = peaks[left]
    if (!a) continue
    for (let right = left + 1; right < peaks.length; right += 1) {
      const b = peaks[right]
      if (!b) continue
      const distance = b.position - a.position
      for (let divisor = 1; divisor <= 4; divisor += 1) {
        const pitch = distance / divisor
        if (pitch < minimumPitch || pitch > maximumPitch) continue
        const key = Math.round(pitch)
        const weight = Math.sqrt(a.strength * b.strength) / (divisor * divisor)
        votes.set(key, (votes.get(key) ?? 0) + weight)
      }
    }
  }

  const smoothed = new Map<number, number>()
  for (const [pitch, weight] of votes) {
    for (let delta = -2; delta <= 2; delta += 1) {
      const at = pitch + delta
      smoothed.set(at, (smoothed.get(at) ?? 0) + weight / (1 + Math.abs(delta)))
    }
  }
  return [...smoothed.entries()]
    .filter(([pitch]) => pitch >= minimumPitch && pitch <= maximumPitch)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([pitch]) => pitch)
}

function extendChain(
  seed: ProfilePeak,
  peaks: readonly ProfilePeak[],
  pitch: number,
  direction: 1 | -1,
  tolerance: number,
): ProfilePeak[] {
  const out: ProfilePeak[] = []
  let current = seed.position
  for (let guard = 0; guard < 32; guard += 1) {
    let best: ProfilePeak | null = null
    let bestCost = Number.POSITIVE_INFINITY
    for (const peak of peaks) {
      const delta = (peak.position - current) * direction
      if (delta <= 0) continue
      const error = Math.abs(delta - pitch)
      if (error > tolerance) continue
      const cost = error - peak.strength * 0.002
      if (cost < bestCost) {
        best = peak
        bestCost = cost
      }
    }
    if (best === null) break
    out.push(best)
    current = best.position
  }
  return out
}

function chainPeaks(
  peaks: readonly ProfilePeak[],
  pitch: number,
  minimumLines: number,
  maximumLines: number,
): LatticeFit | null {
  const tolerance = Math.max(4, pitch * 0.12)
  let best: LatticeFit | null = null

  for (const seed of peaks) {
    const forward = extendChain(seed, peaks, pitch, 1, tolerance)
    const backward = extendChain(seed, peaks, pitch, -1, tolerance).reverse()
    const chain = [...backward, seed, ...forward]

    for (let start = 0; start < chain.length; start += 1) {
      let strengthTotal = 0
      for (
        let length = 1;
        start + length <= chain.length && length <= maximumLines;
        length += 1
      ) {
        const tail = chain[start + length - 1]
        if (!tail) continue
        strengthTotal += tail.strength
        if (length < minimumLines) continue
        const positions = chain
          .slice(start, start + length)
          .map((peak) => peak.position)
        const spacings: number[] = []
        for (let index = 1; index < positions.length; index += 1) {
          const current = positions[index]
          const previous = positions[index - 1]
          if (current !== undefined && previous !== undefined) {
            spacings.push(current - previous)
          }
        }
        if (spacings.length === 0) continue
        const measuredPitch =
          spacings.reduce((total, value) => total + value, 0) / spacings.length
        const maximumDeviation = spacings.reduce(
          (maximum, value) =>
            Math.max(maximum, Math.abs(value - measuredPitch)),
          0,
        )
        if (maximumDeviation > tolerance * 1.5) continue
        const meanError =
          spacings.reduce(
            (total, value) => total + Math.abs(value - measuredPitch),
            0,
          ) / spacings.length
        const regularity = Math.max(
          0.25,
          1 - maximumDeviation / Math.max(1, tolerance * 1.8),
        )
        const score =
          strengthTotal *
          Math.pow(length, 1.45) *
          regularity *
          (1 - Math.min(0.5, meanError / measuredPitch))
        const rightmost = positions[positions.length - 1] ?? 0
        if (
          best === null ||
          score > best.score * 1.02 ||
          (score >= best.score * 0.98 && rightmost > best.rightmost)
        ) {
          best = {
            positions,
            pitch: measuredPitch,
            score,
            meanError,
            rightmost,
          }
        }
      }
    }
  }
  return best
}

function fitLattice(
  profile: Float32Array,
  start: number,
  end: number,
  minimumPitch: number,
  maximumPitch: number,
  minimumLines: number,
  maximumLines: number,
  forcedPitches?: readonly number[],
): LatticeFit | null {
  const minimumDistance = Math.max(4, minimumPitch * 0.45)
  const peaks = usefulPeaks(profile, start, end, minimumDistance)
  if (peaks.length < minimumLines) return null
  const pitches =
    forcedPitches !== undefined && forcedPitches.length > 0
      ? [...forcedPitches]
      : pitchCandidates(peaks, minimumPitch, maximumPitch)
  let best: LatticeFit | null = null
  for (const pitch of pitches) {
    const candidate = chainPeaks(peaks, pitch, minimumLines, maximumLines)
    if (candidate !== null && (best === null || candidate.score > best.score)) {
      best = candidate
    }
  }
  return best
}

function measureContinuityAtOffset(
  frame: PixelFrame,
  axis: 'x' | 'y',
  positions: readonly number[],
  acrossStart: number,
  acrossEnd: number,
  edgeDistance: number,
  acrossStep: number,
  lineOffset: number,
  valleyArm: number,
): number {
  const threshold = 16
  let longest = 0
  let current = 0

  for (
    let across = Math.floor(acrossStart);
    across < acrossEnd;
    across += acrossStep
  ) {
    let supportedLines = 0
    let maskedLines = 0
    for (const position of positions) {
      const at = Math.round(position) + lineOffset
      const blueTouched =
        axis === 'x'
          ? sampleBlue(frame, at, across) ||
            sampleBlue(frame, at - edgeDistance, across) ||
            sampleBlue(frame, at + edgeDistance, across) ||
            sampleBlue(frame, at - valleyArm, across) ||
            sampleBlue(frame, at + valleyArm, across)
          : sampleBlue(frame, across, at) ||
            sampleBlue(frame, across, at - edgeDistance) ||
            sampleBlue(frame, across, at + edgeDistance) ||
            sampleBlue(frame, across, at - valleyArm) ||
            sampleBlue(frame, across, at + valleyArm)
      if (blueTouched) {
        maskedLines += 1
        continue
      }
      const before =
        axis === 'x'
          ? brightness(frame, at - edgeDistance, across)
          : brightness(frame, across, at - edgeDistance)
      const after =
        axis === 'x'
          ? brightness(frame, at + edgeDistance, across)
          : brightness(frame, across, at + edgeDistance)
      const centerValley =
        axis === 'x'
          ? brightness(frame, at, across)
          : brightness(frame, across, at)
      // Real Rust grid lines are dark valleys several pixels wide; a probe at
      // +/-edgeDistance often stays inside the valley floor, so the darkness
      // test must compare the center against the wider valley arms, exactly
      // like the edge profile does. The narrow +/-edgeDistance comparison is
      // kept for thin synthetic-style lines.
      const valleyBefore =
        axis === 'x'
          ? brightness(frame, at - valleyArm, across)
          : brightness(frame, across, at - valleyArm)
      const valleyAfter =
        axis === 'x'
          ? brightness(frame, at + valleyArm, across)
          : brightness(frame, across, at + valleyArm)
      const valleyDark =
        Math.min(before, after) - centerValley >= 12 ||
        Math.min(valleyBefore, valleyAfter) - centerValley >= 12
      if (Math.abs(after - before) >= threshold || valleyDark) {
        supportedLines += 1
      }
    }
    // Blue-occluded scanlines are neutral: the selection hides whatever is
    // beneath it, so occlusion must neither support nor break continuity.
    if (maskedLines / Math.max(1, positions.length) >= 0.5) {
      continue
    }
    if (supportedLines / Math.max(1, positions.length - maskedLines) >= 0.5) {
      current += acrossStep
      longest = Math.max(longest, current)
    } else {
      current = 0
    }
  }
  return longest
}

function measureLineContinuity(
  frame: PixelFrame,
  axis: 'x' | 'y',
  positions: readonly number[],
  acrossStart: number,
  acrossEnd: number,
): { readonly longest: number; readonly samples: number } {
  const scale = Math.max(frame.width, frame.height)
  const edgeDistance = Math.max(1, Math.round(scale / 540))
  const valleyArm = Math.max(3, Math.round(frame.height / 216))
  const acrossLength = Math.max(1, acrossEnd - acrossStart)
  const acrossStep = Math.max(1, Math.floor(acrossLength / 280))
  const searchRadius = edgeDistance + 1
  let longest = 0
  for (let offset = -searchRadius; offset <= searchRadius; offset += 1) {
    longest = Math.max(
      longest,
      measureContinuityAtOffset(
        frame,
        axis,
        positions,
        acrossStart,
        acrossEnd,
        edgeDistance,
        acrossStep,
        offset,
        valleyArm,
      ),
    )
  }
  return {
    longest,
    samples: Math.ceil(acrossLength / acrossStep),
  }
}

interface LineEvidence {
  readonly coverage: number
  readonly maxGapPx: number
  readonly unmaskedFraction: number
}

// Per-line evidence distribution for ONE lattice line across the grid span.
// Unlike measureLineContinuity (an aggregate over all fitted positions),
// evidence here is measured line by line: a scanline sample is supported
// when this line shows valley/step darkness at any sub-pixel offset,
// unsupported when no offset does, and neutral (excluded from both counts)
// when every probe offset touches selection blue. This closes the
// partial/staggered periodic-edge false-positive class: alternating
// one-cell item edges used to satisfy the aggregate because at any x at
// least one of the fitted positions had an edge, even though no individual
// line persisted across the grid.
function measureLineEvidence(
  frame: PixelFrame,
  axis: 'x' | 'y',
  position: number,
  acrossStart: number,
  acrossEnd: number,
): LineEvidence {
  const scale = Math.max(frame.width, frame.height)
  const edgeDistance = Math.max(1, Math.round(scale / 540))
  const valleyArm = Math.max(3, Math.round(frame.height / 216))
  const acrossLength = Math.max(1, acrossEnd - acrossStart)
  const acrossStep = Math.max(1, Math.floor(acrossLength / 560))
  const searchRadius = edgeDistance + 1
  const threshold = 16
  let supported = 0
  let unsupported = 0
  let total = 0
  let maxGap = 0
  let currentGap = 0
  for (
    let across = Math.floor(acrossStart);
    across < acrossEnd;
    across += acrossStep
  ) {
    total += 1
    // Occlusion semantics: a probe offset whose pixels touch selection blue
    // cannot measure anything, because the valley/step probes are exactly
    // the pixels the translucent overlay distorts. A scanline sample counts
    // as unsupported only when the line's immediate neighbourhood
    // (innerRadius) was measurable and showed nothing; when every nearby
    // offset is occluded the sample is neutral-masked, because the line
    // could be present yet unmeasurable. Counting far-off-line clean
    // offsets as negative evidence would condemn legitimate lines flanking
    // the selected cell — the selection inset sits only a few pixels inside
    // the cell, so those lines are always partly occluded inside the
    // selected row/column — while never letting blue pixels fabricate
    // support. Corpus evidence: the outer boundary line of a one-row stash
    // with its last cell selected measures ~97% occluded and must be
    // inconclusive rather than absent.
    const innerRadius = 2
    let innerMeasurable = false
    let isSupported = false
    for (let offset = -searchRadius; offset <= searchRadius; offset += 1) {
      const at = Math.round(position) + offset
      const blueTouched =
        axis === 'x'
          ? sampleBlue(frame, at, across) ||
            sampleBlue(frame, at - edgeDistance, across) ||
            sampleBlue(frame, at + edgeDistance, across) ||
            sampleBlue(frame, at - valleyArm, across) ||
            sampleBlue(frame, at + valleyArm, across)
          : sampleBlue(frame, across, at) ||
            sampleBlue(frame, across, at - edgeDistance) ||
            sampleBlue(frame, across, at + edgeDistance) ||
            sampleBlue(frame, across, at - valleyArm) ||
            sampleBlue(frame, across, at + valleyArm)
      if (blueTouched) continue
      if (Math.abs(offset) <= innerRadius) innerMeasurable = true
      const before =
        axis === 'x'
          ? brightness(frame, at - edgeDistance, across)
          : brightness(frame, across, at - edgeDistance)
      const after =
        axis === 'x'
          ? brightness(frame, at + edgeDistance, across)
          : brightness(frame, across, at + edgeDistance)
      const centerValley =
        axis === 'x'
          ? brightness(frame, at, across)
          : brightness(frame, across, at)
      const valleyBefore =
        axis === 'x'
          ? brightness(frame, at - valleyArm, across)
          : brightness(frame, across, at - valleyArm)
      const valleyAfter =
        axis === 'x'
          ? brightness(frame, at + valleyArm, across)
          : brightness(frame, across, at + valleyArm)
      const valleyDark =
        Math.min(before, after) - centerValley >= 12 ||
        Math.min(valleyBefore, valleyAfter) - centerValley >= 12
      if (Math.abs(after - before) >= threshold || valleyDark) {
        isSupported = true
      }
    }
    if (!isSupported && !innerMeasurable) continue
    if (isSupported) {
      supported += 1
      currentGap = 0
    } else {
      unsupported += 1
      currentGap += acrossStep
      maxGap = Math.max(maxGap, currentGap)
    }
  }
  const countable = supported + unsupported
  return {
    coverage: countable === 0 ? 0 : supported / countable,
    maxGapPx: maxGap,
    unmaskedFraction: total === 0 ? 0 : countable / total,
  }
}

// Corpus-measured lattice evidence thresholds (1920x1080 owner corpus,
// measured with measureLineEvidence itself over all 29 verified large-box
// captures, 6 OCR-review captures and 6 annotated grid captures — the
// independent review of M4.5 reproduced these values):
// - Real horizontal lines measure coverage >= 0.87 and maximum conclusive
//   unsupported gaps <= 0.16 pitch. Real vertical lines measure coverage
//   >= 0.78 with maximum conclusive gaps <= 0.13 pitch. (An earlier revision
//   of this comment quoted 0.49/1.06 pitch gaps; those values conflated
//   neutral occlusion gaps with conclusive unsupported gaps and did not
//   reproduce. The vertical gap limit below is therefore symmetric with the
//   horizontal one at 0.7 pitch — nearly 5x the measured worst 0.16 — and
//   the asymmetry is gone.) The small-stash outer vertical boundary is still
//   mostly occluded in captures whose last cell is selected (unmasked
//   fraction ~0.03) and correctly stays inconclusive.
// - Alternating one-cell fragments measure coverage <= 0.5 per line with
//   gaps >= 1.0 pitch; single-cell fragments measure coverage <= 1/cols.
// 0.65 coverage and 0.7-pitch gap sit between the two bands on both axes.
// Lines occluded by the selection over most of the span (unmasked fraction
// below 0.25, e.g. the outer boundary line of a one-row stash whose last
// cell is selected) are inconclusive: blue occlusion is neutral and can
// neither validate nor condemn them, but at least half of the lines on each
// axis must be conclusive so a mostly-occluded lattice cannot slip through.
const LATTICE_LINE_MIN_COVERAGE = 0.65
const LATTICE_LINE_MAX_GAP_PITCH = 0.7
const LATTICE_LINE_CONCLUSIVE_UNMASKED_FRACTION = 0.25

function validateAxisLineEvidence(
  frame: PixelFrame,
  axis: 'x' | 'y',
  positions: readonly number[],
  acrossStart: number,
  acrossEnd: number,
  pitch: number,
  enforceGap: boolean,
): boolean {
  let conclusive = 0
  for (const position of positions) {
    const evidence = measureLineEvidence(
      frame,
      axis,
      position,
      acrossStart,
      acrossEnd,
    )
    if (evidence.unmaskedFraction < LATTICE_LINE_CONCLUSIVE_UNMASKED_FRACTION) {
      continue
    }
    conclusive += 1
    if (evidence.coverage < LATTICE_LINE_MIN_COVERAGE) return false
    if (enforceGap && evidence.maxGapPx > pitch * LATTICE_LINE_MAX_GAP_PITCH) {
      return false
    }
  }
  return conclusive * 2 >= positions.length
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

function extendVerticalLatticeEdges(
  frame: PixelFrame,
  profile: Float32Array,
  fit: LatticeFit,
  start: number,
  end: number,
  maximumLines: number,
  acrossStart: number,
  acrossEnd: number,
): LatticeFit {
  const peaks = rawPeaks(profile).filter(
    (peak) => peak.position >= start && peak.position <= end,
  )
  const positions = [...fit.positions]
  let pitch = fit.pitch
  const strengths = positions
    .map((position) => {
      let bestStrength = 0
      for (const peak of peaks) {
        if (Math.abs(peak.position - position) <= Math.max(3, pitch * 0.08)) {
          bestStrength = Math.max(bestStrength, peak.strength)
        }
      }
      return bestStrength
    })
    .filter((strength) => strength > 0)
  const minimumStrength = Math.max(3, median(strengths) * 0.3)
  let changed = false

  for (const direction of [-1, 1] as const) {
    while (positions.length < maximumLines) {
      const edge =
        direction === -1 ? positions[0] : positions[positions.length - 1]
      if (edge === undefined) break
      const expected = edge + direction * pitch
      if (expected < start || expected > end) break
      const tolerance = Math.max(3, pitch * 0.08)
      let best: ProfilePeak | null = null
      for (const peak of peaks) {
        const error = Math.abs(peak.position - expected)
        if (error > tolerance) continue
        if (
          positions.some(
            (position) => Math.abs(position - peak.position) < pitch * 0.35,
          )
        ) {
          continue
        }
        if (
          best === null ||
          peak.strength > best.strength ||
          (peak.strength === best.strength &&
            error < Math.abs(best.position - expected))
        ) {
          best = peak
        }
      }
      if (best === null || best.strength < minimumStrength) break
      const continuity = measureLineContinuity(
        frame,
        'x',
        [best.position],
        acrossStart,
        acrossEnd,
      )
      if (continuity.longest < Math.max(8, pitch * 0.45)) break
      if (direction === -1) positions.unshift(best.position)
      else positions.push(best.position)
      changed = true
      const spacings: number[] = []
      for (let index = 1; index < positions.length; index += 1) {
        const current = positions[index]
        const previous = positions[index - 1]
        if (current !== undefined && previous !== undefined) {
          spacings.push(current - previous)
        }
      }
      if (spacings.length > 0) {
        pitch =
          spacings.reduce((total, value) => total + value, 0) / spacings.length
      }
    }
  }

  if (!changed) return fit
  const finalSpacings: number[] = []
  for (let index = 1; index < positions.length; index += 1) {
    const current = positions[index]
    const previous = positions[index - 1]
    if (current !== undefined && previous !== undefined) {
      finalSpacings.push(current - previous)
    }
  }
  const meanError =
    finalSpacings.length === 0
      ? fit.meanError
      : finalSpacings.reduce(
          (total, value) => total + Math.abs(value - pitch),
          0,
        ) / finalSpacings.length
  return {
    positions,
    pitch,
    score: fit.score,
    meanError,
    rightmost: positions[positions.length - 1] ?? fit.rightmost,
  }
}

// Per-scanline support for the detected vertical lines: high inside the
// grid's row band, low in the header, separators and below the grid. Rows are
// derived from the strongest contiguous support run rather than by chaining
// horizontal valleys, because furniture below/above the chest panel often
// produces coincidentally periodic false lines (oracle behavior).
function rowSupportProfile(
  frame: PixelFrame,
  xLines: readonly number[],
  scanY0: number,
  scanY1: number,
): Float32Array {
  const scale = Math.max(frame.width, frame.height)
  const edgeDistance = Math.max(1, Math.round(scale / 540))
  const valleyArm = Math.max(3, Math.round(frame.height / 216))
  const out = new Float32Array(frame.height)
  const start = Math.max(edgeDistance + 1, scanY0)
  const end = Math.min(frame.height - edgeDistance - 1, scanY1)
  for (let y = start; y < end; y += 1) {
    let sum = 0
    for (const line of xLines) {
      let best = 0
      for (let offset = -2; offset <= 2; offset += 1) {
        const xx = Math.max(
          valleyArm,
          Math.min(frame.width - valleyArm - 1, Math.round(line) + offset),
        )
        const before = brightness(frame, xx - edgeDistance, y)
        const after = brightness(frame, xx + edgeDistance, y)
        const center = brightness(frame, xx, y)
        const valleyBefore = brightness(frame, xx - valleyArm, y)
        const valleyAfter = brightness(frame, xx + valleyArm, y)
        const valley = Math.max(
          0,
          Math.min(60, Math.min(valleyBefore, valleyAfter) - center),
        )
        const ridge = Math.max(
          0,
          Math.min(60, center - Math.max(valleyBefore, valleyAfter)),
        )
        if (!sampleBlue(frame, xx, y)) {
          best = Math.max(
            best,
            Math.min(90, Math.abs(after - before)) + Math.max(valley, ridge),
          )
        }
      }
      sum += Math.min(70, best)
    }
    out[y] = xLines.length === 0 ? 0 : sum / xLines.length
  }
  return smooth(out, Math.max(2, Math.round(frame.height / 300)))
}

// Supported chest identity is exact row+column geometry, never rows alone:
// the game catalog is exactly small-stash 1x6, small-wooden-box 3x6 and
// large-wooden-box 8x6. Any other combination — including partial sublattices
// such as a contiguous 3x2 subset of a damaged 3x6 lattice — is unknown and
// must never start OCR.
function inferChestKind(rows: number, cols: number): DetectedGrid['kind'] {
  if (cols !== 6) return 'unknown'
  if (rows === 1) return 'small-stash'
  if (rows === 3) return 'small-wooden-box'
  if (rows === 8) return 'large-wooden-box'
  return 'unknown'
}

// Endpoint/extent consistency validation. In a real chest lattice the
// vertical lines' ink terminates at the outer horizontal lattice lines, so
// the vertical ink extent must not continue meaningfully past the
// first/last fitted horizontal lines. The invariant is enforced on this
// vertical-extent axis (x) only — the mirrored y-axis check is deliberately
// not implemented (see measurement notes below).
// In the periodic-content fabrication the fitted "horizontal lines" are the
// inset top/bottom edges of item rectangles, so the genuine vertical lines
// physically continue past them on both sides: the overshoot scales with the
// item inset. The invariant is purely geometric — it never compares
// luminance, so fill brightness and content texture are irrelevant, which is
// exactly what the pixel-level discriminators cannot survive.
//
// Measurement: per line, the longest consecutive supported scanline run
// overlapping the grid span is the line's ink extent; the overshoot is how
// far that extent reaches beyond the first/last perpendicular lines,
// normalized by pitch and maximized over lines. Corpus evidence measured
// with this exact instrumentation over all 41 corpus positives (verified
// large-box, OCR-review and annotated-grid captures): on the enforced x axis
// (vertical ink extent vs the first/last horizontal lines) real lattices
// measure 0.00-0.02 pitch overshoot in every capture, worst 0.0000 with 0 of
// 41 above 0.03. Fabricated inset content edges measure 0.04-0.14 pitch,
// scaling linearly with the inset, so the 0.03 pitch limit rejects every
// measured fabrication inset 4-12 on the enforced axis while keeping a
// margin above the corpus worst 0.02. The mirrored y-axis measurement
// (horizontal ink extent vs the first/last vertical lines) does NOT reproduce
// that story: real Rust captures measure worst ~0.098 pitch overshoot with
// 30 of 41 above 0.03, because horizontal ink genuinely extends past the
// outer verticals in Rust's frame. A symmetric 0.03 limit therefore cannot be
// applied to the y axis — it would reject the majority of real captures — so
// only the x axis is enforced; the vertical-fabrication mirror remains the
// acknowledged documented residual instead. Very small insets (< 3 px) do not
// fabricate lattice lines in the first place because the edge spacing falls
// outside the pitch chaining tolerance. Blue-occluded scanlines are neutral:
// occlusion truncates the measured extent, which can only shrink the
// overshoot, never fabricate it.
const LATTICE_LINE_MAX_EXTENT_OVERSHOOT_PITCH = 0.03

// Outside-bound lattice continuation: a partial sublattice must never be
// promoted to a complete supported chest. If the measured lattice is truly
// complete, the grid lines END at the outer boundary lines; if vertical line
// evidence continues in the same grid rhythm beyond the top/bottom row lines
// (or horizontal evidence beyond the left/right column lines), the candidate
// is a crop of a larger lattice — for example the top row of a 3x6 box whose
// second internal horizontal went missing, or the rightmost columns of a 3x6
// lattice missing one internal vertical. Validation may reject but never
// synthesizes geometry: the complete lattice either re-fits through the
// normal evidence pipeline on its own merits or the structure is unknown.
//
// Measurement: for every fitted line on the axis, test ink support at
// scanlines 0.25 and 0.5 pitch beyond the candidate bounds. Corpus positives
// measure at most 1 of 7 lines supported (isolated content edges crossing
// the probe scanline); the missing-horizontal review reproduction measures
// 7/7 at every offset because the verticals genuinely continue. The probe
// offsets stay well inside the would-be next cell (pitch * 0.5) so furniture
// and panel edges far outside the grid do not matter; noise8 corpus variants
// still measure <= 1/7. Rejection requires a majority of conclusive lines
// continuing at BOTH probe offsets, which isolated noise/content edges
// cannot produce. Blue-occluded scanlines are neutral.
function axisContinuesBeyondBounds(
  frame: PixelFrame,
  axis: 'x' | 'y',
  positions: readonly number[],
  boundStart: number,
  boundEnd: number,
  pitch: number,
): boolean {
  const scale = Math.max(frame.width, frame.height)
  const edgeDistance = Math.max(1, Math.round(scale / 540))
  const valleyArm = Math.max(3, Math.round(frame.height / 216))
  const offsets = [0.25, 0.5]
  for (const direction of [-1, 1] as const) {
    let continuing = true
    for (const offsetRatio of offsets) {
      const across =
        direction === -1
          ? boundStart - offsetRatio * pitch
          : boundEnd + offsetRatio * pitch
      if (across < valleyArm + 1) {
        continuing = false
        break
      }
      const limit = axis === 'x' ? frame.height : frame.width
      if (across > limit - valleyArm - 1) {
        continuing = false
        break
      }
      let supported = 0
      let measurable = 0
      for (const position of positions) {
        let lineSupported = false
        let lineMeasurable = false
        for (let offset = -2; offset <= 2; offset += 1) {
          const at = Math.round(position) + offset
          const x = axis === 'x' ? at : across
          const y = axis === 'x' ? across : at
          const blueTouched =
            sampleBlue(frame, x, y) ||
            (axis === 'x'
              ? sampleBlue(frame, at - valleyArm, y) ||
                sampleBlue(frame, at + valleyArm, y)
              : sampleBlue(frame, x, at - valleyArm) ||
                sampleBlue(frame, x, at + valleyArm))
          if (blueTouched) continue
          lineMeasurable = true
          const before =
            axis === 'x'
              ? brightness(frame, at - edgeDistance, y)
              : brightness(frame, x, at - edgeDistance)
          const after =
            axis === 'x'
              ? brightness(frame, at + edgeDistance, y)
              : brightness(frame, x, at + edgeDistance)
          const center =
            axis === 'x' ? brightness(frame, at, y) : brightness(frame, x, at)
          const valleyBefore =
            axis === 'x'
              ? brightness(frame, at - valleyArm, y)
              : brightness(frame, x, at - valleyArm)
          const valleyAfter =
            axis === 'x'
              ? brightness(frame, at + valleyArm, y)
              : brightness(frame, x, at + valleyArm)
          const valleyDark =
            Math.min(before, after) - center >= 12 ||
            Math.min(valleyBefore, valleyAfter) - center >= 12
          if (Math.abs(after - before) >= 16 || valleyDark) {
            lineSupported = true
          }
        }
        if (lineMeasurable) {
          measurable += 1
          if (lineSupported) supported += 1
        }
      }
      // A majority of the measurable lines must continue at this scanline.
      if (measurable === 0 || supported * 2 <= measurable) {
        continuing = false
        break
      }
    }
    if (continuing) return true
  }
  return false
}

function measureExtentOvershoot(
  frame: PixelFrame,
  axis: 'x' | 'y',
  positions: readonly number[],
  boundStart: number,
  boundEnd: number,
  pitch: number,
): number {
  const scale = Math.max(frame.width, frame.height)
  const edgeDistance = Math.max(1, Math.round(scale / 540))
  const valleyArm = Math.max(3, Math.round(frame.height / 216))
  const scanPadding = pitch
  const limit = axis === 'x' ? frame.height : frame.width
  const scan0 = Math.max(0, Math.floor(boundStart - scanPadding))
  const scan1 = Math.min(limit, Math.ceil(boundEnd + scanPadding))
  let worst = 0
  for (const position of positions) {
    const supportAt = (across: number): boolean => {
      for (let offset = -2; offset <= 2; offset += 1) {
        const at = Math.round(position) + offset
        const x = axis === 'x' ? at : across
        const y = axis === 'x' ? across : at
        const blueTouched =
          sampleBlue(frame, x, y) ||
          (axis === 'x'
            ? sampleBlue(frame, at - valleyArm, y) ||
              sampleBlue(frame, at + valleyArm, y)
            : sampleBlue(frame, x, at - valleyArm) ||
              sampleBlue(frame, x, at + valleyArm))
        if (blueTouched) continue
        const before =
          axis === 'x'
            ? brightness(frame, at - edgeDistance, y)
            : brightness(frame, x, at - edgeDistance)
        const after =
          axis === 'x'
            ? brightness(frame, at + edgeDistance, y)
            : brightness(frame, x, at + edgeDistance)
        const center =
          axis === 'x' ? brightness(frame, at, y) : brightness(frame, x, at)
        const valleyBefore =
          axis === 'x'
            ? brightness(frame, at - valleyArm, y)
            : brightness(frame, x, at - valleyArm)
        const valleyAfter =
          axis === 'x'
            ? brightness(frame, at + valleyArm, y)
            : brightness(frame, x, at + valleyArm)
        const valleyDark =
          Math.min(before, after) - center >= 12 ||
          Math.min(valleyBefore, valleyAfter) - center >= 12
        if (Math.abs(after - before) >= 16 || valleyDark) return true
      }
      return false
    }
    const runs: [number, number][] = []
    let open: number | null = null
    for (let across = scan0; across < scan1; across += 1) {
      if (supportAt(across)) {
        if (open === null) open = across
      } else if (open !== null) {
        runs.push([open, across - 1])
        open = null
      }
    }
    if (open !== null) runs.push([open, scan1 - 1])
    let bestRun: [number, number] | null = null
    let bestOverlap = 0
    for (const run of runs) {
      const overlap = Math.min(run[1], boundEnd) - Math.max(run[0], boundStart)
      if (overlap > bestOverlap) {
        bestOverlap = overlap
        bestRun = run
      }
    }
    if (bestRun === null) continue
    const overshoot = Math.max(boundStart - bestRun[0], bestRun[1] - boundEnd)
    worst = Math.max(worst, overshoot / pitch)
  }
  return worst
}

function linesBounds(
  xLines: readonly number[],
  yLines: readonly number[],
): GridBounds | null {
  const x0 = xLines[0]
  const x1 = xLines[xLines.length - 1]
  const y0 = yLines[0]
  const y1 = yLines[yLines.length - 1]
  if (
    x0 === undefined ||
    x1 === undefined ||
    y0 === undefined ||
    y1 === undefined
  ) {
    return null
  }
  return { x0, x1, y0, y1 }
}

export function detectChestGrid(
  frame: PixelFrame,
  options: GridDetectionOptions = {},
): DetectedGrid | null {
  if (frame.width < 24 || frame.height < 24) return null
  if (frame.data.length !== frame.width * frame.height * 4) return null

  const x0 = Math.floor(frame.width * (options.x0Ratio ?? 0.52))
  const x1 = Math.ceil(frame.width * (options.x1Ratio ?? 0.985))
  const y0 = Math.floor(frame.height * (options.y0Ratio ?? 0.08))
  const y1 = Math.ceil(frame.height * (options.y1Ratio ?? 0.995))
  // Blue-selection anchoring: the highlighted slot is exactly one cell, so
  // its size is a reliable pitch estimate and its rows constrain the vertical
  // line search. This disambiguates the chest lattice from the visually
  // identical player-inventory lattice next to it. Without a selection the
  // detector falls back to the full-height scan, which is weaker — matches
  // the oracle's known limitation.
  const anchor = detectBlueRegions(frame).find(
    (region) =>
      region.center.x > frame.width * 0.55 &&
      region.center.y < frame.height * 0.95 &&
      region.bounds.width > frame.height * 0.045 &&
      region.bounds.height > frame.height * 0.045,
  )
  let verticalScanY0 = Math.floor(frame.height * 0.2)
  let verticalScanY1 = y1
  let forcedPitches: number[] | undefined
  if (anchor !== undefined) {
    const estimate = (anchor.bounds.width + anchor.bounds.height) / 2 / 0.94
    // Wider than the oracle's +/-0.15 band: too narrow a band lets the blue
    // fill itself distort the line measurements inside the anchor cell.
    verticalScanY0 = Math.max(0, Math.floor(anchor.bounds.y - estimate * 0.75))
    verticalScanY1 = Math.min(
      frame.height,
      Math.ceil(anchor.bounds.y + anchor.bounds.height + estimate * 0.75),
    )
    forcedPitches = []
    for (let delta = -4; delta <= 4; delta += 1) {
      forcedPitches.push(Math.round(estimate) + delta)
    }
  }
  const minimumPitch = Math.max(12, Math.round(frame.height * 0.032))
  const maximumPitch = Math.max(
    minimumPitch + 2,
    Math.round(frame.height * 0.17),
  )
  const minimumCols = Math.max(1, options.minCols ?? 2)
  // Game containers are at most 6 columns wide; allowing more lets the
  // visually identical player-inventory lattice merge into the chest chain.
  const maximumCols = Math.max(minimumCols, options.maxCols ?? 6)
  const minimumRows = Math.max(1, options.minRows ?? 1)
  const maximumRows = Math.max(minimumRows, options.maxRows ?? 10)

  const verticalProfile = edgeProfile(
    frame,
    'x',
    x0,
    x1,
    verticalScanY0,
    verticalScanY1,
  )
  const vertical = fitLattice(
    verticalProfile,
    x0,
    x1,
    minimumPitch,
    maximumPitch,
    minimumCols + 1,
    maximumCols + 1,
    forcedPitches,
  )
  if (vertical === null) {
    return null
  }
  const extendedVertical =
    anchor === undefined
      ? vertical
      : extendVerticalLatticeEdges(
          frame,
          verticalProfile,
          vertical,
          x0,
          x1,
          maximumCols + 1,
          verticalScanY0,
          verticalScanY1,
        )
  const verticalContinuity = measureLineContinuity(
    frame,
    'x',
    extendedVertical.positions,
    verticalScanY0,
    verticalScanY1,
  )
  if (
    verticalContinuity.longest < Math.max(10, extendedVertical.pitch * 0.65)
  ) {
    return null
  }

  const firstX = extendedVertical.positions[0]
  const lastX =
    extendedVertical.positions[extendedVertical.positions.length - 1]
  if (firstX === undefined || lastX === undefined) return null

  const support = rowSupportProfile(frame, extendedVertical.positions, y0, y1)
  let maxSupport = 0
  for (let y = y0; y < y1; y += 1) {
    maxSupport = Math.max(maxSupport, support[y] ?? 0)
  }
  if (maxSupport <= 0) {
    return null
  }
  const pitch = extendedVertical.pitch
  const supportThreshold = maxSupport * 0.5
  const runs: [number, number][] = []
  let open: [number, number] | null = null
  for (let y = y0; y <= y1; y += 1) {
    if ((support[y] ?? 0) > supportThreshold) {
      if (open === null) open = [y, y]
      else open[1] = y
    } else if (open !== null) {
      runs.push(open)
      open = null
    }
  }
  if (open !== null) runs.push(open)
  const rowRuns = runs.filter((run) => run[1] - run[0] >= pitch * 0.55)
  const mergedRuns: [number, number][] = []
  for (const run of rowRuns) {
    const lastRun = mergedRuns[mergedRuns.length - 1]
    if (lastRun !== undefined && run[0] - lastRun[1] <= pitch * 0.3) {
      lastRun[1] = run[1]
    } else {
      mergedRuns.push([run[0], run[1]])
    }
  }
  const scored = mergedRuns
    .map((run) => ({
      run,
      score:
        (run[1] - run[0]) *
        (support[run[0] + Math.floor((run[1] - run[0]) / 2)] ?? 0),
    }))
    .sort((a, b) => b.score - a.score)
  const best = scored[0]
  if (best === undefined) {
    return null
  }
  const [supportTop, supportBottom] = best.run
  // Measure the horizontal lines inside the support band with an independent
  // lattice fit: pitchY can differ slightly from pitchX, and exact line
  // positions beat even division. The band restriction keeps coincidentally
  // periodic furniture/panel edges outside the grid from chaining in.
  const bandPad = Math.max(4, Math.round(pitch * 0.2))
  const bandY0 = Math.max(y0, Math.floor(supportTop - bandPad))
  const bandY1 = Math.min(y1, Math.ceil(supportBottom + bandPad))
  const horizontalProfile = edgeProfile(
    frame,
    'y',
    bandY0,
    bandY1,
    firstX + 2,
    lastX - 1,
  )
  const horizontalPitches: number[] = []
  for (
    let candidate = Math.max(
      minimumPitch,
      Math.floor(extendedVertical.pitch * 0.85),
    );
    candidate <=
    Math.min(maximumPitch, Math.ceil(extendedVertical.pitch * 1.15));
    candidate += 1
  ) {
    horizontalPitches.push(candidate)
  }
  const fittedHorizontal = fitLattice(
    horizontalProfile,
    bandY0,
    bandY1,
    minimumPitch,
    maximumPitch,
    minimumRows + 1,
    maximumRows + 1,
    horizontalPitches,
  )
  // Horizontal lines must be measured evidence. Synthesizing evenly spaced
  // positions from the vertical support run would manufacture row identity
  // out of nothing: a frame with only vertical structure (or furniture with
  // coincidentally periodic verticals) would still produce a grid, and scan
  // stability cannot correct geometry that was never detected. Reject instead.
  if (fittedHorizontal === null) {
    return null
  }
  const horizontal: LatticeFit = fittedHorizontal
  const rows = horizontal.positions.length - 1
  const horizontalContinuity = measureLineContinuity(
    frame,
    'y',
    horizontal.positions,
    firstX + 2,
    lastX - 1,
  )
  // Mirror of the vertical continuity rejection above: the fitted horizontal
  // lines must persist as real pixel evidence across the grid width, or the
  // chain was built from noise/selection edges rather than lattice lines.
  if (horizontalContinuity.longest < Math.max(10, horizontal.pitch * 0.65)) {
    return null
  }

  // Per-line evidence validation: every fitted line must individually show
  // measured pixel evidence distributed across the grid span. The aggregate
  // continuity checks above cannot reject partial or staggered periodic
  // edges (item/content rectangles) because different lines compensate for
  // each other at any given scanline; per-line coverage and gap limits can.
  // Blue-selection pixels stay neutral occluders throughout. Nothing here
  // fabricates evidence: validation only rejects, never synthesizes.
  const firstY = horizontal.positions[0]
  const lastY = horizontal.positions[horizontal.positions.length - 1]
  if (firstY === undefined || lastY === undefined) return null
  if (
    !validateAxisLineEvidence(
      frame,
      'y',
      horizontal.positions,
      firstX + 2,
      lastX - 1,
      extendedVertical.pitch,
      true,
    ) ||
    !validateAxisLineEvidence(
      frame,
      'x',
      extendedVertical.positions,
      firstY + 2,
      lastY - 1,
      horizontal.pitch,
      true,
    )
  ) {
    return null
  }

  const cols = extendedVertical.positions.length - 1
  if (
    rows < minimumRows ||
    rows > maximumRows ||
    cols < minimumCols ||
    cols > maximumCols
  ) {
    return null
  }

  const pitchRatio = extendedVertical.pitch / horizontal.pitch
  if (pitchRatio < 0.55 || pitchRatio > 1.8) {
    return null
  }

  // Endpoint/extent consistency validation on the vertical-extent axis only:
  // the vertical ink extent must terminate at the outer horizontal lines.
  // Fabricated content edges sit inset inside cells, so the genuine
  // perpendicular lines physically continue past them — a luminance-free
  // geometric invariant. The mirrored y-axis check is deliberately not
  // enforced: real captures measure ~0.098 pitch y-axis overshoot (horizontal
  // ink genuinely extends past the outer verticals), so a symmetric limit
  // would reject real captures; see the LATTICE_LINE_MAX_EXTENT_OVERSHOOT_PITCH
  // notes above.
  if (
    measureExtentOvershoot(
      frame,
      'x',
      extendedVertical.positions,
      firstY,
      lastY,
      horizontal.pitch,
    ) > LATTICE_LINE_MAX_EXTENT_OVERSHOOT_PITCH
  ) {
    return null
  }

  // Completeness validation: lattice evidence continuing past the inferred
  // outer bounds in the same grid rhythm means the candidate is a partial
  // sublattice of a larger structure, never a complete chest. This rejects
  // row-shrunk and column-shrunk promotions (a 3x6 lattice missing one
  // internal horizontal must not become a small-stash top row, and one
  // missing one internal vertical must not become a contiguous subset)
  // regardless of whether the shrunken dimensions coincidentally match a
  // supported format. Validation fails closed: it only rejects, it never
  // expands or synthesizes lines.
  if (
    axisContinuesBeyondBounds(
      frame,
      'x',
      extendedVertical.positions,
      firstY,
      lastY,
      horizontal.pitch,
    ) ||
    axisContinuesBeyondBounds(
      frame,
      'y',
      horizontal.positions,
      firstX,
      lastX,
      extendedVertical.pitch,
    )
  ) {
    return null
  }

  const bounds = linesBounds(extendedVertical.positions, horizontal.positions)
  if (bounds === null) return null
  const width = bounds.x1 - bounds.x0
  const height = bounds.y1 - bounds.y0
  if (width < minimumPitch || height < minimumPitch * 0.6) {
    return null
  }

  const verticalError =
    Math.max(0, extendedVertical.meanError - 1.5) / extendedVertical.pitch
  const horizontalError =
    Math.max(0, horizontal.meanError - 1.5) / horizontal.pitch
  const confidence = Math.max(
    0,
    Math.min(
      1,
      (1 - (verticalError + horizontalError) / 2) *
        Math.min(
          1,
          Math.min(
            verticalContinuity.longest / Math.max(1, extendedVertical.pitch),
            horizontalContinuity.longest / Math.max(1, horizontal.pitch),
          ) / 0.8,
        ),
    ),
  )

  return {
    kind: inferChestKind(rows, cols),
    rows,
    cols,
    format: `${rows}x${cols}`,
    xLines: extendedVertical.positions.map((position) => Math.round(position)),
    yLines: horizontal.positions.map((position) => Math.round(position)),
    bounds: {
      x0: Math.round(bounds.x0),
      x1: Math.round(bounds.x1),
      y0: Math.round(bounds.y0),
      y1: Math.round(bounds.y1),
    },
    pitchX: extendedVertical.pitch,
    pitchY: horizontal.pitch,
    confidence,
  }
}
