import { describe, it, expect } from 'vitest';

import { buildLineDescriptors } from './gridLines';

describe('buildLineDescriptors', () => {
  it('emits one descriptor per grid step', () => {
    const descriptors = buildLineDescriptors({
      axis: 'X',
      min: 0,
      max: 4,
      gridSpacing: 1,
      frameOrigin: 0,
      spanLength: 10,
      lineStroke: 0.1,
    });

    expect(descriptors).toHaveLength(5);
    expect(descriptors.map((descriptor) => descriptor.position)).toEqual([0, 1, 2, 3, 4]);
  });

  it('translates positions into frame-local coordinates', () => {
    const descriptors = buildLineDescriptors({
      axis: 'X',
      min: 100,
      max: 102,
      gridSpacing: 1,
      frameOrigin: 100,
      spanLength: 10,
      lineStroke: 0.1,
    });

    expect(descriptors.map((descriptor) => descriptor.position)).toEqual([0, 1, 2]);
  });

  it('colors integer positions differently from sub-pixel positions', () => {
    const descriptors = buildLineDescriptors({
      axis: 'X',
      min: 0,
      max: 1,
      gridSpacing: 0.5,
      frameOrigin: 0,
      spanLength: 10,
      lineStroke: 0.1,
    });
    const integerLine = descriptors[0];
    const subpixelLine = descriptors[1];

    expect(integerLine.color).not.toEqual(subpixelLine.color);
    expect(integerLine.opacity).toBeGreaterThan(subpixelLine.opacity);
  });

  it('keeps spanStart at zero and spanLength as provided', () => {
    const descriptors = buildLineDescriptors({
      axis: 'Y',
      min: 0,
      max: 0,
      gridSpacing: 1,
      frameOrigin: 0,
      spanLength: 42,
      lineStroke: 0.1,
    });
    const only = descriptors[0];

    expect(only.spanStart).toBe(0);
    expect(only.spanLength).toBe(42);
    expect(only.axis).toBe('Y');
  });

  it('passes lineStroke through to every descriptor', () => {
    const descriptors = buildLineDescriptors({
      axis: 'X',
      min: 0,
      max: 3,
      gridSpacing: 1,
      frameOrigin: 0,
      spanLength: 10,
      lineStroke: 0.25,
    });

    expect(descriptors.every((descriptor) => descriptor.strokeWeight === 0.25)).toBe(true);
  });
});
