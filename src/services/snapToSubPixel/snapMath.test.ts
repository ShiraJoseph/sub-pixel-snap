import { describe, it, expect } from 'vitest';

import { VERTEX_MOVE_THRESHOLD } from '../../constants/snap';
import {
  computeAxisSnap,
  inverseRotationApply,
  nextStopInDirection,
  quantizeHandle,
  tangentMoved,
} from './snapMath';

const IDENTITY_TRANSFORM: Transform = [[1, 0, 0], [0, 1, 0]];

describe('nextStopInDirection', () => {
  it('returns anchor when current equals anchor', () => {
    expect(nextStopInDirection(5, 5, 0.5)).toBe(5);
  });

  it('ceils when delta is positive (drag forward)', () => {
    expect(nextStopInDirection(5.3, 5, 0.5)).toBe(5.5);
    expect(nextStopInDirection(5.1, 5, 0.5)).toBe(5.5);
    expect(nextStopInDirection(5.99, 5, 0.5)).toBe(6);
  });

  it('floors when delta is negative (drag backward)', () => {
    expect(nextStopInDirection(4.7, 5, 0.5)).toBe(4.5);
    expect(nextStopInDirection(4.9, 5, 0.5)).toBe(4.5);
    expect(nextStopInDirection(4.01, 5, 0.5)).toBe(4);
  });

  it('jumps multiple stops in one event for a fast drag', () => {
    expect(nextStopInDirection(12.3, 5, 0.5)).toBe(12.5);
    expect(nextStopInDirection(-3.2, 5, 0.5)).toBe(-3.5);
  });

  it('handles anchor of zero', () => {
    expect(nextStopInDirection(0.3, 0, 0.25)).toBe(0.5);
    expect(nextStopInDirection(-0.3, 0, 0.25)).toBe(-0.5);
  });

  it('handles negative anchors', () => {
    expect(nextStopInDirection(-4.7, -5, 0.5)).toBe(-4.5);
  });
});

describe('inverseRotationApply', () => {
  it('returns world delta unchanged for identity transform', () => {
    expect(inverseRotationApply(IDENTITY_TRANSFORM, { x: 1.5, y: -2.3 }))
      .toEqual({ x: 1.5, y: -2.3 });
  });

  it('returns world delta unchanged for translate-only transform (rotation portion is identity)', () => {
    const translateOnly: Transform = [[1, 0, 100], [0, 1, 50]];
    expect(inverseRotationApply(translateOnly, { x: 3, y: 4 }))
      .toEqual({ x: 3, y: 4 });
  });

  it('inverts a 90-degree rotation', () => {
    const rotate90: Transform = [[0, -1, 0], [1, 0, 0]];
    const result = inverseRotationApply(rotate90, { x: 1, y: 0 });
    expect(result.x).toBeCloseTo(0);
    expect(result.y).toBeCloseTo(-1);
  });

  it('inverts a uniform 2x scale', () => {
    const scale2x: Transform = [[2, 0, 0], [0, 2, 0]];
    expect(inverseRotationApply(scale2x, { x: 2, y: 4 }))
      .toEqual({ x: 1, y: 2 });
  });

  it('returns input unchanged when determinant is near-zero (degenerate transform)', () => {
    const degenerate: Transform = [[0, 0, 0], [0, 0, 0]];
    expect(inverseRotationApply(degenerate, { x: 5, y: 7 }))
      .toEqual({ x: 5, y: 7 });
  });
});

describe('tangentMoved', () => {
  it('returns true when previous tangent is undefined (newly added)', () => {
    expect(tangentMoved(undefined, { x: 1, y: 2 })).toBe(true);
  });

  it('returns false when tangents are identical', () => {
    expect(tangentMoved({ x: 1, y: 2 }, { x: 1, y: 2 })).toBe(false);
  });

  it('returns false for sub-threshold jitter', () => {
    expect(tangentMoved({ x: 1, y: 2 }, { x: 1.0001, y: 2.0001 })).toBe(false);
  });

  it('returns true when x delta exceeds threshold', () => {
    expect(tangentMoved({ x: 1, y: 2 }, { x: 1.5, y: 2 })).toBe(true);
  });

  it('returns true when y delta exceeds threshold', () => {
    expect(tangentMoved({ x: 1, y: 2 }, { x: 1, y: 2.5 })).toBe(true);
  });
});

describe('quantizeHandle', () => {
  it('returns the snapped tangent for an identity transform with unchanged vertex', () => {
    const vertex: VectorVertex = { x: 10, y: 10 };
    const tangent = { x: 0.3, y: 0.7 };
    const result = quantizeHandle(vertex, vertex, tangent, IDENTITY_TRANSFORM, '0.5');
    expect(result.x).toBeCloseTo(0.5);
    expect(result.y).toBeCloseTo(0.5);
  });

  it('accounts for a moved vertex when re-expressing the tangent', () => {
    const oldVertex: VectorVertex = { x: 10, y: 10 };
    const newVertex: VectorVertex = { x: 10.5, y: 10.5 };
    const tangent = { x: 0.3, y: 0.4 };
    const result = quantizeHandle(oldVertex, newVertex, tangent, IDENTITY_TRANSFORM, '0.5');
    expect(result.x).toBeCloseTo(0);
    expect(result.y).toBeCloseTo(0);
  });

  it('snaps to finer steps when the snap-step is smaller', () => {
    const vertex: VectorVertex = { x: 10, y: 10 };
    const tangent = { x: 0.3, y: 0.7 };
    const result = quantizeHandle(vertex, vertex, tangent, IDENTITY_TRANSFORM, '0.125');
    expect(result.x).toBeCloseTo(0.25);
    expect(result.y).toBeCloseTo(0.75);
  });
});

describe('computeAxisSnap', () => {
  it('returns echo result when current equals anchor', () => {
    const result = computeAxisSnap(5, 5, 0.5, { detectCoordSpaceJump: false });
    expect(result.nextAnchor).toBe(5);
    expect(result.writeValue).toBe(null);
  });

  it('snaps forward when current exceeds anchor', () => {
    const result = computeAxisSnap(5.3, 5, 0.5, { detectCoordSpaceJump: false });
    expect(result.nextAnchor).toBe(5.5);
    expect(result.writeValue).toBe(5.5);
  });

  it('snaps backward when current is below anchor', () => {
    const result = computeAxisSnap(4.7, 5, 0.5, { detectCoordSpaceJump: false });
    expect(result.nextAnchor).toBe(4.5);
    expect(result.writeValue).toBe(4.5);
  });

  it('returns null writeValue when snapped value equals current (already on grid)', () => {
    const result = computeAxisSnap(5.5, 5, 0.5, { detectCoordSpaceJump: false });
    expect(result.nextAnchor).toBe(5.5);
    expect(result.writeValue).toBe(null);
  });

  it('detects coord-space jump and reseeds the anchor without snapping when enabled', () => {
    const result = computeAxisSnap(1000, 5, 0.5, { detectCoordSpaceJump: true });
    expect(result.nextAnchor).toBe(1000);
    expect(result.writeValue).toBe(null);
  });

  it('does NOT reseed on a large delta when detectCoordSpaceJump is false (resize path)', () => {
    const result = computeAxisSnap(1000.3, 5, 0.5, { detectCoordSpaceJump: false });
    expect(result.nextAnchor).toBe(1000.5);
    expect(result.writeValue).toBe(1000.5);
  });

  it('clamps to the minimum when the snapped value would fall below it', () => {
    const result = computeAxisSnap(0.3, 1, 0.5, { detectCoordSpaceJump: false, minimum: 0.5 });
    expect(result.nextAnchor).toBe(0.5);
    expect(result.writeValue).toBe(0.5);
  });

  it('leaves nextAnchor at the snapped value when above the minimum', () => {
    const result = computeAxisSnap(3.3, 3, 0.5, { detectCoordSpaceJump: false, minimum: 0.5 });
    expect(result.nextAnchor).toBe(3.5);
    expect(result.writeValue).toBe(3.5);
  });
});

describe('VERTEX_MOVE_THRESHOLD', () => {
  it('sits between Figma jitter (~1e-4) and the smallest snap step (0.125)', () => {
    expect(VERTEX_MOVE_THRESHOLD).toBeGreaterThan(1e-4);
    expect(VERTEX_MOVE_THRESHOLD).toBeLessThan(0.125);
  });
});
