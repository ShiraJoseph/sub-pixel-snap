/** Floor for the managed frame so it can never resize to zero. */
export const MIN_FRAME_DIMENSION = 1;

/** Maximum total grid lines per populate, across both axes. */
export const MAX_LINES = 3000;

/** Integer-marker color for the grid lines and frame border. */
export const COLOR_RED = { r: 0.94, g: 0.27, b: 0.27 } satisfies RGB;
