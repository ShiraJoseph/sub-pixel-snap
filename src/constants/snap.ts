import type { SnapStep } from '../types';

/** Smallest meaningful position delta. Below this is float noise. */
export const SNAP_EPSILON = 1e-6;

/**
 * Per-event mouse motion never crosses this many canvas units. A
 * documentchange that reports a bigger delta isn't user input, it's
 * a coord-space shift (reparent, undo).
 */
export const COORD_SPACE_JUMP_THRESHOLD = 50;

/**
 * Per-vertex world-position delta below which a vertex or tangent
 * handle counts as "not moved" during a vector-network event. Above
 * Figma's bbox-recompute jitter (~1e-4) and below the smallest snap
 * step (0.125).
 */
export const VERTEX_MOVE_THRESHOLD = 1e-3;

export const VALID_SNAP_STEPS: readonly SnapStep[] = ['0.5', '0.25', '0.125'];
