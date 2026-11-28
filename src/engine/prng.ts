// Seeded PRNG (SPEC → Level generator step 1): mulberry32. Deterministic on every platform,
// so a level's `seed` rebuilds it exactly. Shared with the runtime (a daily puzzle later).

export type Rng = () => number;

/** mulberry32: a 32-bit seed → floats in [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [0, n). */
export const randInt = (rng: Rng, n: number): number => Math.floor(rng() * n);

/** One item, chosen with probability proportional to its weight (weights ≥ 0, sum > 0). */
export function pickWeighted<T>(rng: Rng, items: readonly T[], weights: readonly number[]): T {
  let total = 0;
  for (const w of weights) total += w;
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i] ?? 0;
    if (r < 0) return items[i] as T;
  }
  // Float rounding can leave r ≈ 0 after the loop: take the last item with a weight.
  for (let i = items.length - 1; i >= 0; i--) if ((weights[i] ?? 0) > 0) return items[i] as T;
  throw new RangeError('pickWeighted: no item has a positive weight');
}

/** Mix two 32-bit integers into a well-spread 32-bit seed (murmur3 finaliser). */
export function hashSeed(a: number, b: number): number {
  let h = (Math.imul(a >>> 0, 0x9e3779b1) ^ (b >>> 0)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
