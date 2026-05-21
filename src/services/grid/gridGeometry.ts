import { MAX_LINES, MIN_FRAME_DIMENSION } from '../../constants/grid';

/** Fraction of the viewport the initial grid stencil occupies. */
const VIEWPORT_FILL_RATIO = 0.95;

export interface FrameGeometry {
  frameX: number;
  frameY: number;
  frameWidth: number;
  frameHeight: number;
}

interface ExistingFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ViewportBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Decide the frame's position and size for a populate. An existing
 * frame's geometry is preserved unless `forceRecenter` is set; in
 * the fresh-frame case the viewport-fill rectangle is scaled down
 * to keep the projected line count within `MAX_LINES`.
 */
export const decideFrameGeometry = (args: {
  existing: ExistingFrame | null;
  forceRecenter: boolean;
  gridSpacing: number;
  viewport: ViewportBounds;
}): FrameGeometry => {
  if (args.existing && !args.forceRecenter) {
    return {
      frameX: Math.round(args.existing.x),
      frameY: Math.round(args.existing.y),
      frameWidth: Math.round(args.existing.width),
      frameHeight: Math.round(args.existing.height),
    };
  }

  let targetWidth = args.viewport.width * VIEWPORT_FILL_RATIO;
  let targetHeight = args.viewport.height * VIEWPORT_FILL_RATIO;
  const projectedLines = targetWidth / args.gridSpacing + targetHeight / args.gridSpacing;

  if (projectedLines > MAX_LINES) {
    const scale = MAX_LINES / projectedLines;
    targetWidth *= scale;
    targetHeight *= scale;
  }

  const frameWidth = Math.max(MIN_FRAME_DIMENSION, Math.round(targetWidth));
  const frameHeight = Math.max(MIN_FRAME_DIMENSION, Math.round(targetHeight));
  const frameX = Math.round(args.viewport.x + (args.viewport.width - frameWidth) / 2);
  const frameY = Math.round(args.viewport.y + (args.viewport.height - frameHeight) / 2);

  return { frameX, frameY, frameWidth, frameHeight };
};

/**
 * Count the number of grid lines a populate would draw given the
 * frame bounds and spacing. Used to enforce the MAX_LINES cap
 * before any vectors are created.
 */
export const projectLineCount = (args: {
  frameX: number;
  frameY: number;
  frameWidth: number;
  frameHeight: number;
  gridSpacing: number;
}): { minX: number; maxX: number; minY: number; maxY: number; total: number } => {
  const minX = Math.ceil(args.frameX / args.gridSpacing) * args.gridSpacing;
  const maxX = Math.floor((args.frameX + args.frameWidth) / args.gridSpacing) * args.gridSpacing;
  const minY = Math.ceil(args.frameY / args.gridSpacing) * args.gridSpacing;
  const maxY = Math.floor((args.frameY + args.frameHeight) / args.gridSpacing) * args.gridSpacing;
  const total = Math.round((maxX - minX) / args.gridSpacing + 1)
    + Math.round((maxY - minY) / args.gridSpacing + 1);

  return { minX, maxX, minY, maxY, total };
};
