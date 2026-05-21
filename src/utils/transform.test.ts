import { describe, it, expect } from 'vitest';

import { applyTransform } from './transform';

const IDENTITY_TRANSFORM: Transform = [[1, 0, 0], [0, 1, 0]];

describe('applyTransform', () => {
  it('returns the input point unchanged for the identity transform', () => {
    expect(applyTransform(IDENTITY_TRANSFORM, { x: 3.5, y: -2.25 }))
      .toEqual({ x: 3.5, y: -2.25 });
  });

  it('applies a pure translation', () => {
    const translate: Transform = [[1, 0, 10], [0, 1, 20]];

    expect(applyTransform(translate, { x: 5, y: 7 })).toEqual({ x: 15, y: 27 });
  });

  it('applies a 90-degree rotation', () => {
    const rotate90: Transform = [[0, -1, 0], [1, 0, 0]];
    const result = applyTransform(rotate90, { x: 1, y: 0 });

    expect(result.x).toBeCloseTo(0);
    expect(result.y).toBeCloseTo(1);
  });

  it('combines rotation, scale, and translation', () => {
    const combined: Transform = [[2, 0, 100], [0, 2, 50]];

    expect(applyTransform(combined, { x: 3, y: 4 })).toEqual({ x: 106, y: 58 });
  });
});
