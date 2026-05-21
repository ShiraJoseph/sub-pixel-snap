import type { SnapStep } from '../types';

/** Highest tier; at this zoom and beyond, strokes keep halving but the index stops climbing. */
const MAX_ZOOM_TIER = 9;

/**
 * Per-tier visual spec for the grid stencil. All values are canvas
 * units; Figma's vector strokes scale with zoom, so a 0.1-unit stroke
 * at zoom 32× renders as ~3 screen pixels, same as a 1-unit stroke at
 * zoom 3.2×.
 */
export interface GridStyle {
  spacing: number;
  lineStroke: number;
  borderStroke: number;
}

/**
 * Tier index for a Figma viewport zoom. Tier 0 covers zoom < 1; each
 * tier above doubles the zoom (tier 1 = [1,2), tier 2 = [2,4), ...,
 * tier 9 = [256, ∞)). Used by the zoom poller to detect transitions
 * without comparing whole style structs.
 */
export const getZoomTier = (zoom: number): number => {
  if (zoom <= 0) return 0;

  return Math.max(0, Math.min(MAX_ZOOM_TIER, Math.floor(Math.log2(zoom)) + 1));
};

/**
 * Compute the grid stencil's style at a given zoom. Below zoom 32 the
 * spacing follows a halving sequence (32, 16, 8, 4, 2, 1); at zoom ≥ 32
 * the spacing locks to the user's chosen sub-pixel step. Line stroke
 * halves at every tier so a grid line stays ~1.6 screen pixels wide.
 * The border's base bumps 20% at tier 6+ to compensate for the spacing
 * lock, keeping the frame outline visually proportional.
 */
export const computeGridStyle = (zoom: number, userStep: SnapStep): GridStyle => {
  const tier = getZoomTier(zoom);
  const divisor = Math.pow(2, tier);
  const step = Number(userStep);
  const spacing = tier < 6 ? 32 / divisor : step;
  const lineStroke = 3.2 / divisor;
  const borderStroke = (tier < 6 ? 2.0 : 2.4) / divisor;

  return { spacing, lineStroke, borderStroke };
};
