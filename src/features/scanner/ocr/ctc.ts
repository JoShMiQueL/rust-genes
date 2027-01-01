export interface CtcDecodeResult {
  readonly text: string
  readonly confidence: number
  readonly emittedTokens: number
}

export function ctcGreedyDecode(
  logits: ArrayLike<number>,
  sequenceLength: number,
  classCount: number,
  dictionary: readonly string[],
): CtcDecodeResult {
  if (sequenceLength < 0 || classCount <= 0) {
    throw new Error('CTC dimensions must be positive.')
  }
  if (logits.length < sequenceLength * classCount) {
    throw new Error('CTC logits are shorter than the declared dimensions.')
  }

  const characters: string[] = []
  const emittedProbabilities: number[] = []
  let previousIndex = -1
  for (let step = 0; step < sequenceLength; step += 1) {
    const offset = step * classCount
    let bestIndex = 0
    let bestValue = Number.NEGATIVE_INFINITY
    for (let classIndex = 0; classIndex < classCount; classIndex += 1) {
      const value = logits[offset + classIndex] ?? Number.NEGATIVE_INFINITY
      if (value > bestValue) {
        bestValue = value
        bestIndex = classIndex
      }
    }
    const bestProbability = Math.max(0, Math.min(1, bestValue))
    if (bestIndex !== 0 && bestIndex !== previousIndex) {
      const character = dictionary[bestIndex - 1]
      if (character !== undefined) {
        characters.push(character)
        emittedProbabilities.push(bestProbability)
      }
    }
    previousIndex = bestIndex
  }

  const confidence =
    emittedProbabilities.length === 0
      ? 0
      : emittedProbabilities.reduce((total, value) => total + value, 0) /
        emittedProbabilities.length
  return {
    text: characters.join(''),
    confidence,
    emittedTokens: emittedProbabilities.length,
  }
}
