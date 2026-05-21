import { describe, it, expect } from 'vitest';

import { quantize } from './snap';

describe('quantize', () => {
  it('rounds to the nearest multiple of the step', () => {
    expect(quantize(10.7, '0.5')).toBe(10.5);
    expect(quantize(10.8, '0.5')).toBe(11);
    expect(quantize(10.13, '0.25')).toBe(10.25);
    expect(quantize(10.06, '0.125')).toBe(10);
    expect(quantize(10.07, '0.125')).toBe(10.125);
  });

  it('leaves values that are already on the grid unchanged', () => {
    expect(quantize(0, '0.5')).toBe(0);
    expect(quantize(7, '0.25')).toBe(7);
    expect(quantize(3.125, '0.125')).toBe(3.125);
  });

  it('handles negative values', () => {
    expect(quantize(-10.7, '0.5')).toBe(-10.5);
    expect(quantize(-0.4, '0.25')).toBe(-0.5);
  });

  it('passes through values when step is not finite or positive', () => {
    expect(quantize(10.7, 'not-a-number' as never)).toBe(10.7);
    expect(quantize(10.7, '0' as never)).toBe(10.7);
    expect(quantize(10.7, '-0.5' as never)).toBe(10.7);
  });
});

