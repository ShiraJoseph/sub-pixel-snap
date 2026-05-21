/**
 * Apply a node's `absoluteTransform` (2x3 matrix `[[a,b,tx],[c,d,ty]]`)
 * to a vector-local point to get its world coordinates.
 */
export const applyTransform = (
  transform: Transform,
  point: { x: number; y: number },
): { x: number; y: number } => ({
  x: transform[0][0] * point.x + transform[0][1] * point.y + transform[0][2],
  y: transform[1][0] * point.x + transform[1][1] * point.y + transform[1][2],
});
