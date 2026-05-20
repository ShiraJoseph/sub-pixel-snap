import type { PersistedSettings, SnapStep } from '../types';

/** Smallest meaningful position delta. Below this is float noise. */
export const SNAP_EPSILON = 1e-6;

/** Canonical list of valid `SnapStep` values. Single source of truth —
 *  imported by `isValidSettings` for clientStorage validation and by
 *  the SET_STEP handler in `initialize.ts` for message validation. */
export const VALID_SNAP_STEPS: readonly SnapStep[] = ['0.5', '0.25', '0.125'];

/** Apply a node's `absoluteTransform` (2x3 matrix
 *  `[[a,b,tx],[c,d,ty]]`) to a vector-local point to get its world
 *  coordinates. Walks the full parent chain implicitly because Figma
 *  composes `absoluteTransform` through every ancestor. */
export const applyTransform = (
  transform: Transform,
  point: { x: number; y: number },
): { x: number; y: number } => ({
  x: transform[0][0] * point.x + transform[0][1] * point.y + transform[0][2],
  y: transform[1][0] * point.x + transform[1][1] * point.y + transform[1][2],
});

/** Per-event mouse motion never crosses this many canvas units (even
 *  fast drags top out around 20-30 units/frame at typical zoom). A
 *  documentchange that reports a bigger delta than this isn't user
 *  input — it's a coord-space shift (parent reparent flipping x/y
 *  from local to world, or an undo). */
export const COORD_SPACE_JUMP_THRESHOLD = 50;

/**
 * Round `value` to the nearest multiple of `step`. Used for vector
 * anchor snap (where we don't have drag direction info).
 */
export const quantize = (value: number, step: SnapStep): number => {
  const stepNumber = Number(step);

  if (!Number.isFinite(stepNumber) || stepNumber <= 0) return value;

  return Math.round(value / stepNumber) * stepNumber;
};

/** Narrow a generic node to a SceneNode (one with x/y/width/height). */
export const isSceneNode = (node: BaseNode): node is SceneNode =>
  'x' in node && 'y' in node;

/** Per-tier visual spec for the level-of-detail grid stencil. Spacing
 *  is in canvas units; stroke + border are also canvas units (Figma's
 *  vector strokes are sized in canvas units, so they scale with zoom).
 *  Below zoom 32× the spacing/stroke/border are zoom-driven and ignore
 *  the user's snap step; at zoom ≥ 32× the spacing locks to the user's
 *  chosen sub-pixel step (0.5 / 0.25 / 0.125) and the stroke continues
 *  halving so the line stays ~1.6 screen pixels at every tier. */
export interface GridLOD {
  spacing: number;
  lineStroke: number;
  borderStroke: number;
}

/** Tier index (0–9) for a given Figma viewport zoom. Used by the zoom
 *  poller to detect tier transitions without comparing whole LODs. */
export const getZoomTier = (zoom: number): number => {
  if (zoom < 1) return 0;
  if (zoom < 2) return 1;
  if (zoom < 4) return 2;
  if (zoom < 8) return 3;
  if (zoom < 16) return 4;
  if (zoom < 32) return 5;
  if (zoom < 64) return 6;
  if (zoom < 128) return 7;
  if (zoom < 256) return 8;

  return 9;
};

/** Compute the active grid LOD for a given zoom + user step. Tier
 *  breakpoints at zoom = 1 / 2 / 4 / 8 / 16 / 32 / 64 / 128 / 256; halve
 *  everything at each step. Below zoom 32 the spacing is zoom-driven
 *  (32 → 1 canvas units); at zoom ≥ 32 the spacing locks to the user's
 *  chosen sub-pixel step and the stroke keeps halving so the line stays
 *  at ~1.6 screen pixels regardless of zoom. Shira's spec — keep the
 *  table in sync with `getZoomTier`. */
export const computeGridLOD = (zoom: number, userStep: SnapStep): GridLOD => {
  if (zoom < 1) return { spacing: 32, lineStroke: 3.2, borderStroke: 2.0 };
  if (zoom < 2) return { spacing: 16, lineStroke: 1.6, borderStroke: 1.0 };
  if (zoom < 4) return { spacing: 8, lineStroke: 0.8, borderStroke: 0.5 };
  if (zoom < 8) return { spacing: 4, lineStroke: 0.4, borderStroke: 0.25 };
  if (zoom < 16) return { spacing: 2, lineStroke: 0.2, borderStroke: 0.125 };
  if (zoom < 32) return { spacing: 1, lineStroke: 0.1, borderStroke: 0.0625 };

  const step = Number(userStep);

  if (zoom < 64) return { spacing: step, lineStroke: 0.05, borderStroke: 0.0375 };
  if (zoom < 128) return { spacing: step, lineStroke: 0.025, borderStroke: 0.01875 };
  if (zoom < 256) return { spacing: step, lineStroke: 0.0125, borderStroke: 0.009375 };

  return { spacing: step, lineStroke: 0.00625, borderStroke: 0.0046875 };
};

/** Validate persisted settings shape so a corrupted clientStorage entry
 *  cannot crash the plugin. */
export const isValidSettings = (value: unknown): value is PersistedSettings => {
  if (!value || typeof value !== 'object') return false;

  const candidate = value as Record<string, unknown>;

  return (
    typeof candidate.live === 'boolean'
    && typeof candidate.grid === 'boolean'
    && typeof candidate.step === 'string'
    && VALID_SNAP_STEPS.includes(candidate.step as SnapStep)
  );
};
