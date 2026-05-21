import { describe, it, expect } from 'vitest';

import { MAX_LINES, MIN_FRAME_DIMENSION } from '../../constants/grid';
import { decideFrameGeometry, projectLineCount } from './gridGeometry';

const VIEWPORT = { x: 0, y: 0, width: 1000, height: 800 };

describe('decideFrameGeometry', () => {
  it('preserves an existing frame when forceRecenter is false', () => {
    const result = decideFrameGeometry({
      existing: { x: 42, y: 17, width: 200, height: 150 },
      forceRecenter: false,
      gridSpacing: 1,
      viewport: VIEWPORT,
    });

    expect(result).toEqual({ frameX: 42, frameY: 17, frameWidth: 200, frameHeight: 150 });
  });

  it('rounds existing frame geometry to integers', () => {
    const result = decideFrameGeometry({
      existing: { x: 42.7, y: 17.3, width: 200.6, height: 150.4 },
      forceRecenter: false,
      gridSpacing: 1,
      viewport: VIEWPORT,
    });

    expect(result).toEqual({ frameX: 43, frameY: 17, frameWidth: 201, frameHeight: 150 });
  });

  it('builds a centered viewport-fill frame when no existing frame is present', () => {
    const result = decideFrameGeometry({
      existing: null,
      forceRecenter: false,
      gridSpacing: 1,
      viewport: VIEWPORT,
    });

    expect(result.frameWidth).toBe(950);
    expect(result.frameHeight).toBe(760);
    expect(result.frameX).toBe(25);
    expect(result.frameY).toBe(20);
  });

  it('forceRecenter recomputes from the viewport even when a frame exists', () => {
    const result = decideFrameGeometry({
      existing: { x: 999, y: 999, width: 50, height: 50 },
      forceRecenter: true,
      gridSpacing: 1,
      viewport: VIEWPORT,
    });

    expect(result.frameX).toBe(25);
    expect(result.frameY).toBe(20);
  });

  it('scales the viewport-fill rectangle down when projected lines exceed MAX_LINES', () => {
    const result = decideFrameGeometry({
      existing: null,
      forceRecenter: false,
      gridSpacing: 0.125,
      viewport: VIEWPORT,
    });
    const projected = result.frameWidth / 0.125 + result.frameHeight / 0.125;

    expect(projected).toBeLessThanOrEqual(MAX_LINES + 1);
  });

  it('enforces MIN_FRAME_DIMENSION as the floor', () => {
    const tinyViewport = { x: 0, y: 0, width: 0.1, height: 0.1 };
    const result = decideFrameGeometry({
      existing: null,
      forceRecenter: false,
      gridSpacing: 1,
      viewport: tinyViewport,
    });

    expect(result.frameWidth).toBeGreaterThanOrEqual(MIN_FRAME_DIMENSION);
    expect(result.frameHeight).toBeGreaterThanOrEqual(MIN_FRAME_DIMENSION);
  });
});

describe('projectLineCount', () => {
  it('counts X and Y lines that fall inside the frame', () => {
    const result = projectLineCount({
      frameX: 0,
      frameY: 0,
      frameWidth: 10,
      frameHeight: 10,
      gridSpacing: 1,
    });

    expect(result.minX).toBe(0);
    expect(result.maxX).toBe(10);
    expect(result.minY).toBe(0);
    expect(result.maxY).toBe(10);
    expect(result.total).toBe(22);
  });

  it('snaps min/max to grid multiples', () => {
    const result = projectLineCount({
      frameX: 1.7,
      frameY: 2.3,
      frameWidth: 8,
      frameHeight: 8,
      gridSpacing: 1,
    });

    expect(result.minX).toBe(2);
    expect(result.maxX).toBe(9);
    expect(result.minY).toBe(3);
    expect(result.maxY).toBe(10);
  });

  it('handles fractional spacing', () => {
    const result = projectLineCount({
      frameX: 0,
      frameY: 0,
      frameWidth: 2,
      frameHeight: 2,
      gridSpacing: 0.5,
    });

    expect(result.total).toBe(10);
  });
});
