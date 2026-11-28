import { describe, expect, test } from 'vitest';

// Placeholder until the real solver/generator benchmarks land (#21, #22).
describe('placeholder', () => {
  test('sum 0..1000', async ({ bench }) => {
    const result = await bench('loop', () => {
      let s = 0;
      for (let i = 0; i < 1000; i++) s += i;
      return s;
    }).run();
    expect(result).toBeDefined();
  });
});
