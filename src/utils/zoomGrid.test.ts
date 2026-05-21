import { describe, it, expect } from 'vitest';

import { computeGridStyle, getZoomTier } from './zoomGrid';

describe('getZoomTier', () => {
  it('returns tier 0 below zoom 1 (under 100%, down to 50% and lower)', () => {
    expect(getZoomTier(0.25)).toBe(0);
    expect(getZoomTier(0.5)).toBe(0);
    expect(getZoomTier(0.999)).toBe(0);
  });

  it('returns tier 1 in [1, 2) (100%-199%)', () => {
    expect(getZoomTier(1)).toBe(1);
    expect(getZoomTier(1.5)).toBe(1);
    expect(getZoomTier(1.999)).toBe(1);
  });

  it('returns tier 2 in [2, 4) (200%-399%)', () => {
    expect(getZoomTier(2)).toBe(2);
    expect(getZoomTier(3.999)).toBe(2);
  });

  it('returns tier 3 in [4, 8) (400%-799%)', () => {
    expect(getZoomTier(4)).toBe(3);
    expect(getZoomTier(7.999)).toBe(3);
  });

  it('returns tier 4 in [8, 16) (800%-1599%)', () => {
    expect(getZoomTier(8)).toBe(4);
    expect(getZoomTier(15.999)).toBe(4);
  });

  it('returns tier 5 in [16, 32) (1600%-3199%)', () => {
    expect(getZoomTier(16)).toBe(5);
    expect(getZoomTier(31.999)).toBe(5);
  });

  it('returns tier 6 in [32, 64) (3200%-6399%), first user-step tier', () => {
    expect(getZoomTier(32)).toBe(6);
    expect(getZoomTier(63.999)).toBe(6);
  });

  it('returns tier 7 in [64, 128) (6400%-12799%)', () => {
    expect(getZoomTier(64)).toBe(7);
    expect(getZoomTier(127.999)).toBe(7);
  });

  it('returns tier 8 in [128, 256) (12800%-25599%)', () => {
    expect(getZoomTier(128)).toBe(8);
    expect(getZoomTier(255.999)).toBe(8);
  });

  it('returns tier 9 at zoom >= 256 (25600%+)', () => {
    expect(getZoomTier(256)).toBe(9);
    expect(getZoomTier(512)).toBe(9);
  });
});

describe('computeGridStyle', () => {
  it('tier 0 (zoom < 1): spacing 32, stroke 3.2, border 2.0', () => {
    expect(computeGridStyle(0.5, '0.5')).toEqual({ spacing: 32, lineStroke: 3.2, borderStroke: 2.0 });
    expect(computeGridStyle(0.5, '0.125')).toEqual({ spacing: 32, lineStroke: 3.2, borderStroke: 2.0 });
  });

  it('tier 1 (1 <= zoom < 2): spacing 16, stroke 1.6, border 1.0', () => {
    expect(computeGridStyle(1, '0.5')).toEqual({ spacing: 16, lineStroke: 1.6, borderStroke: 1.0 });
    expect(computeGridStyle(1.999, '0.25')).toEqual({ spacing: 16, lineStroke: 1.6, borderStroke: 1.0 });
  });

  it('tier 2 (2 <= zoom < 4): spacing 8, stroke 0.8, border 0.5', () => {
    expect(computeGridStyle(2, '0.5')).toEqual({ spacing: 8, lineStroke: 0.8, borderStroke: 0.5 });
    expect(computeGridStyle(3.999, '0.125')).toEqual({ spacing: 8, lineStroke: 0.8, borderStroke: 0.5 });
  });

  it('tier 3 (4 <= zoom < 8): spacing 4, stroke 0.4, border 0.25', () => {
    expect(computeGridStyle(4, '0.5')).toEqual({ spacing: 4, lineStroke: 0.4, borderStroke: 0.25 });
    expect(computeGridStyle(7.999, '0.25')).toEqual({ spacing: 4, lineStroke: 0.4, borderStroke: 0.25 });
  });

  it('tier 4 (8 <= zoom < 16): spacing 2, stroke 0.2, border 0.125', () => {
    expect(computeGridStyle(8, '0.5')).toEqual({ spacing: 2, lineStroke: 0.2, borderStroke: 0.125 });
    expect(computeGridStyle(12, '0.125')).toEqual({ spacing: 2, lineStroke: 0.2, borderStroke: 0.125 });
  });

  it('tier 5 (16 <= zoom < 32): spacing 1, stroke 0.1, border 0.0625', () => {
    expect(computeGridStyle(16, '0.5')).toEqual({ spacing: 1, lineStroke: 0.1, borderStroke: 0.0625 });
    expect(computeGridStyle(24, '0.125')).toEqual({ spacing: 1, lineStroke: 0.1, borderStroke: 0.0625 });
  });

  it('tier 6 (32 <= zoom < 64): spacing follows user step, stroke 0.05, border 0.0375', () => {
    expect(computeGridStyle(32, '0.5')).toEqual({ spacing: 0.5, lineStroke: 0.05, borderStroke: 0.0375 });
    expect(computeGridStyle(32, '0.25')).toEqual({ spacing: 0.25, lineStroke: 0.05, borderStroke: 0.0375 });
    expect(computeGridStyle(63.999, '0.125')).toEqual({ spacing: 0.125, lineStroke: 0.05, borderStroke: 0.0375 });
  });

  it('tier 7 (64 <= zoom < 128): spacing follows user step, stroke 0.025, border 0.01875', () => {
    expect(computeGridStyle(64, '0.5')).toEqual({ spacing: 0.5, lineStroke: 0.025, borderStroke: 0.01875 });
    expect(computeGridStyle(127.999, '0.125')).toEqual({ spacing: 0.125, lineStroke: 0.025, borderStroke: 0.01875 });
  });

  it('tier 8 (128 <= zoom < 256): spacing follows user step, stroke 0.0125, border 0.009375', () => {
    expect(computeGridStyle(128, '0.5')).toEqual({ spacing: 0.5, lineStroke: 0.0125, borderStroke: 0.009375 });
    expect(computeGridStyle(200, '0.25')).toEqual({ spacing: 0.25, lineStroke: 0.0125, borderStroke: 0.009375 });
  });

  it('tier 9 (zoom >= 256): spacing follows user step, stroke 0.00625, border 0.0046875', () => {
    expect(computeGridStyle(256, '0.5')).toEqual({ spacing: 0.5, lineStroke: 0.00625, borderStroke: 0.0046875 });
    expect(computeGridStyle(512, '0.125')).toEqual({ spacing: 0.125, lineStroke: 0.00625, borderStroke: 0.0046875 });
  });
});
