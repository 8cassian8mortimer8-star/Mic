const UINT32_MAX_PLUS_ONE = 0x1_0000_0000;

export function createSeededRandom(seed: number): () => number {
  let state = Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / UINT32_MAX_PLUS_ONE;
  };
}

export function saltSeed(seed: number, ...parts: readonly string[]): number {
  let hash = Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : 0;

  for (const part of parts) {
    for (let index = 0; index < part.length; index += 1) {
      hash = Math.imul(hash ^ part.charCodeAt(index), 0x01000193) >>> 0;
    }
  }

  return hash;
}
