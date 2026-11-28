// Open-addressing hash table for numeric state keys (PLAN §1.3): key → node index.
// Keys are `keyNum` values, always in 1…10⁹ (a state always holds 8 pieces), so 0 marks a
// free slot. Typed arrays only, no `Map` of objects; the table doubles at 50% load.

export class KeyTable {
  private keys: Uint32Array;
  private vals: Int32Array;
  private mask: number;
  private shift: number;
  /** Number of stored keys. */
  size = 0;

  constructor(expected = 1024) {
    let bits = 10;
    while (1 << bits < expected * 2) bits++;
    this.keys = new Uint32Array(1 << bits);
    this.vals = new Int32Array(1 << bits);
    this.mask = (1 << bits) - 1;
    this.shift = 32 - bits;
  }

  private slot(key: number): number {
    // Fibonacci hashing: the top bits of key·φ spread consecutive keys evenly.
    return Math.imul(key, 0x9e3779b1) >>> this.shift;
  }

  /** The value stored for `key`, or −1. */
  get(key: number): number {
    const { keys, mask } = this;
    for (let i = this.slot(key); ; i = (i + 1) & mask) {
      const k = keys[i] ?? 0;
      if (k === key) return this.vals[i] ?? -1;
      if (k === 0) return -1;
    }
  }

  /**
   * Store `val` for `key` if the key is new and return −1; otherwise leave the table as it is
   * and return the value already stored. One probe sequence does both jobs, which is what a
   * BFS needs ("seen before? if not, remember it").
   */
  setIfAbsent(key: number, val: number): number {
    if ((this.size + 1) * 2 > this.keys.length) this.grow();
    const { keys, mask } = this;
    for (let i = this.slot(key); ; i = (i + 1) & mask) {
      const k = keys[i] ?? 0;
      if (k === key) return this.vals[i] ?? -1;
      if (k === 0) {
        keys[i] = key;
        this.vals[i] = val;
        this.size++;
        return -1;
      }
    }
  }

  private grow(): void {
    const oldKeys = this.keys;
    const oldVals = this.vals;
    const bits = 33 - this.shift;
    this.keys = new Uint32Array(1 << bits);
    this.vals = new Int32Array(1 << bits);
    this.mask = (1 << bits) - 1;
    this.shift = 32 - bits;
    const { keys, vals, mask } = this;
    for (let j = 0; j < oldKeys.length; j++) {
      const k = oldKeys[j] ?? 0;
      if (k === 0) continue;
      let i = this.slot(k);
      while (keys[i] !== 0) i = (i + 1) & mask;
      keys[i] = k;
      vals[i] = oldVals[j] ?? 0;
    }
  }
}
