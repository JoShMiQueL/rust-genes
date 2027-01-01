const GAMMA = 11400714819323198485n
const M1 = 13787848793156543929n
const M2 = 10723151780598845931n
const TWO_POW_64 = 1n << 64n

export function wrapU64(value: bigint): bigint {
  return BigInt.asUintN(64, value)
}

export function addU64(a: bigint, b: bigint): bigint {
  return wrapU64(a + b)
}

function splitmixMix(z: bigint): bigint {
  const z1 = wrapU64((z ^ (z >> 30n)) * M1)
  const z2 = wrapU64((z1 ^ (z1 >> 27n)) * M2)
  return wrapU64(z2 ^ (z2 >> 31n))
}

export class Rng {
  private state: bigint

  constructor(seed: bigint | number) {
    this.state = wrapU64(typeof seed === 'bigint' ? seed : BigInt(seed))
  }

  next(): bigint {
    this.state = wrapU64(this.state + GAMMA)
    return splitmixMix(this.state)
  }

  below(n: number): number {
    if (!Number.isInteger(n) || n <= 0) {
      throw new RangeError(`below expects a positive integer, got ${n}`)
    }
    const nBig = BigInt(n)
    const skip = TWO_POW_64 % nBig
    for (;;) {
      const x = this.next()
      if (x >= skip) {
        return Number(x % nBig)
      }
    }
  }

  shuffle<T>(items: readonly T[]): T[] {
    const shuffled = [...items]
    let i = shuffled.length
    while (i > 1) {
      const j = this.below(i)
      i -= 1
      if (j !== i) {
        const tmp = shuffled[i] as T
        shuffled[i] = shuffled[j] as T
        shuffled[j] = tmp
      }
    }
    return shuffled
  }
}
