import type { SnapStep } from '../types';

/** Round `value` to the nearest multiple of `step`. */
export const quantize = (value: number, step: SnapStep): number => {
  const stepNumber = Number(step);

  if (!Number.isFinite(stepNumber) || stepNumber <= 0) return value;

  return Math.round(value / stepNumber) * stepNumber;
};
