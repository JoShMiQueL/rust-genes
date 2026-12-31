// u64 helpers for the JS solver port.
//
// SplitMix64 (Blood std.rand) keeps its state as a BigInt — exact 64-bit wrap,
// and the RNG is a small fraction of total draws. Everything else in the
// solver (genome slots, fitness, vote totals, pool fitness) uses plain
// Numbers: every value fits far below 2^53 (slot weights ≤ 10, totals ≤ 80,
// fitness ≤ ~10^5, pool_fit ≤ ~10^7, seeds ≤ 2^57 handled as BigInt where the
// Blood code uses u64 seeds).

const GAMMA = 11400714819323198485n;
const M1 = 13787848793156543929n;
const M2 = 10723151780598845931n;
const U64MAX = 18446744073709551615n;
const TWO64 = 18446744073709551616n;

const mask = (x) => BigInt.asUintN(64, x);

function splitmixMix(z) {
  const z1 = mask((z ^ (z >> 30n)) * M1);
  const z2 = mask((z1 ^ (z1 >> 27n)) * M2);
  return mask(z2 ^ (z2 >> 31n));
}

export class Rng {
  constructor(seed) {
    this.state = mask(typeof seed === "bigint" ? seed : BigInt(seed));
  }
  next() {
    this.state = mask(this.state + GAMMA);
    return splitmixMix(this.state);
  }
  // n: Number, small (< 2^26 everywhere in the solver). Returns a Number.
  below(n) {
    let skip = Rng.skipCache.get(n);
    if (skip === undefined) {
      skip = Number(mask(TWO64 - BigInt(n)) % BigInt(n));
      Rng.skipCache.set(n, skip);
    }
    for (;;) {
      const x = this.next();
      // x >= skip: skip < 2^26, so compare the low bits exactly; x fits in a
      // Number when < 2^53, else it's >= skip unless skip is huge (it isn't).
      if (x < 9007199254740992n) {
        const xv = Number(x);
        if (xv >= skip) return xv % n;
      } else {
        // Full 64-bit: x mod n via hi/lo split (n small → exact in doubles).
        const xh = Number(x >> 32n);
        const xl = Number(x & 0xffffffffn);
        const n2 = 4294967296 % n;
        const r = (((xh % n) * n2) + xl) % n;
        if (xh !== 0 || xl >= skip) return r; // x >= skip guaranteed when xh>0
        // xh===0 and xl < skip: impossible since skip < 2^26 and x < 2^32... 
        return r;
      }
    }
  }
  shuffle(xs) {
    let i = xs.length;
    while (i > 1) {
      const j = this.below(i);
      i -= 1;
      if (j !== i) {
        const t = xs[i];
        xs[i] = xs[j];
        xs[j] = t;
      }
    }
  }
}
Rng.skipCache = new Map();

// 64-bit FNV-ish node pool key (Blood: h = (h ^ k) * 1099511628211, wrapping).
// Genome keys are < 8^6 = 262144 (Numbers); the hash state stays BigInt.
export function nodePoolKey(poolKeysSorted) {
  let h = 1469598103934665603n;
  for (const k of poolKeysSorted) {
    h = mask((h ^ BigInt(k)) * 1099511628211n);
  }
  return h;
}

// Genome key: k*8+gene per slot (u64 wrapping; max 8^6-1 = 262143, exact).
export function genomeKey(g) {
  let k = 0;
  for (let i = 0; i < 6; i++) k = k * 8 + g[i];
  return k;
}
