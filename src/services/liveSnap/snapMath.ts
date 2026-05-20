import type { SnapStep } from '../../types';
import { COORD_SPACE_JUMP_THRESHOLD, SNAP_EPSILON, applyTransform, quantize } from '../../utils';

/** Per-vertex world-position delta below which we treat the vertex
 *  (or tangent handle) as "not moved" during a vector-network event.
 *  Has to be well above Figma's bbox-recompute float jitter
 *  (~1e-4 canvas units) but well below any plausible user-intentional
 *  drag (the smallest snap step is 0.125). 1e-3 hits that window. */
export const VERTEX_MOVE_THRESHOLD = 1e-3;

/** Outcome of evaluating one drag axis for snapping. `nextAnchor` is
 *  what the caller should store as the new drag baseline regardless
 *  of whether a write was needed (so echoes don't desync the anchor
 *  from the node's actual on-canvas value). `writeValue` is non-null
 *  only when the node's value should be updated this event. */
export interface AxisSnapResult {
  nextAnchor: number;
  writeValue: number | null;
}

/** Compute the next snap target for one axis. Direction is the sign
 *  of `(current - anchor)` — has the live figma value moved past the
 *  rect's last committed position? Ceil if past forward, floor if
 *  past backward. Snapping from `current` (not anchor) lets a fast
 *  drag jump multiple stops in one event. */
export const nextStopInDirection = (
  current: number,
  anchor: number,
  stepNumber: number,
): number => {
  const delta = current - anchor;

  if (Math.abs(delta) < SNAP_EPSILON) return anchor;
  if (delta > 0) return Math.ceil(current / stepNumber) * stepNumber;

  return Math.floor(current / stepNumber) * stepNumber;
};

/** Apply the inverse of the rotation/scale portion of a 2x3 transform
 *  to a world-space delta, returning the equivalent local-space delta.
 *  For unrotated unscaled transforms (the typical pen-draw case) the
 *  2x2 sub-matrix is the identity so this returns the input unchanged.
 *  Returns the input unchanged when the determinant is near-zero
 *  (degenerate transform — should never happen for a valid Figma node
 *  but the guard keeps division-by-zero out of the result). */
export const inverseRotationApply = (
  transform: Transform,
  worldDelta: { x: number; y: number },
): { x: number; y: number } => {
  const determinant =
    transform[0][0] * transform[1][1] - transform[0][1] * transform[1][0];

  if (Math.abs(determinant) < SNAP_EPSILON) return worldDelta;

  return {
    x: (transform[1][1] * worldDelta.x - transform[0][1] * worldDelta.y) / determinant,
    y: (-transform[1][0] * worldDelta.x + transform[0][0] * worldDelta.y) / determinant,
  };
};

/** True if a bezier-handle tangent vector differs from its prior
 *  value (or had no prior). Tangents are vertex-local offsets so
 *  comparing the raw x/y is safe even across bbox recomputes. Uses
 *  the same `VERTEX_MOVE_THRESHOLD` as the vertex diff to filter
 *  Figma's float jitter — otherwise every handle gets flagged on
 *  every event during a vertex drag, snapping all handles to grid
 *  and visually shifting the curve at adjacent vertices. */
export const tangentMoved = (
  previousTangent: Vector | undefined,
  currentTangent: Vector,
): boolean => {
  if (!previousTangent) return true;

  return Math.abs(currentTangent.x - previousTangent.x) > VERTEX_MOVE_THRESHOLD
      || Math.abs(currentTangent.y - previousTangent.y) > VERTEX_MOVE_THRESHOLD;
};

/** Re-derive a bezier handle tangent so the handle endpoint lands on
 *  the snap grid (in WORLD coords). Handle endpoint world is
 *  `transform applied to (oldVertex + tangent)`; quantize that
 *  endpoint, then re-express as a tangent vector relative to the new
 *  (already-snapped) vertex's world position. */
export const quantizeHandle = (
  oldVertex: VectorVertex,
  newVertex: VectorVertex,
  tangent: Vector,
  transform: Transform,
  step: SnapStep,
): Vector => {
  const handleWorld = applyTransform(transform, {
    x: oldVertex.x + tangent.x,
    y: oldVertex.y + tangent.y,
  });
  const snappedHandleWorld = {
    x: quantize(handleWorld.x, step),
    y: quantize(handleWorld.y, step),
  };
  const newVertexWorld = applyTransform(transform, newVertex);
  const worldDelta = {
    x: snappedHandleWorld.x - newVertexWorld.x,
    y: snappedHandleWorld.y - newVertexWorld.y,
  };

  return inverseRotationApply(transform, worldDelta);
};

/** Compute one axis's snap decision for a directional drag. Used by
 *  both the translate path (x/y) and the resize path (width/height)
 *  in `snapPerAxis`. Behavior toggles:
 *
 *  - `detectCoordSpaceJump`: true for translate, where a parent
 *    reparent / undo / paste can shift the value 50+ canvas units in
 *    one event and the anchor should reseed without snapping. False
 *    for resize, where a fast resize can legitimately cross the same
 *    threshold and must NOT be treated as a jump.
 *  - `minimum`: optional floor for the result, used by resize to
 *    clamp width/height to at least one step (so a user can't shrink
 *    to zero).
 *
 *  Returns the new anchor (which the caller stores as the next drag
 *  baseline regardless of whether a write was emitted) and a
 *  `writeValue` that's non-null only when the node should be updated. */
export const computeAxisSnap = (
  current: number,
  anchor: number,
  stepNumber: number,
  options: { detectCoordSpaceJump: boolean; minimum?: number },
): AxisSnapResult => {
  const jumped =
    options.detectCoordSpaceJump
    && Math.abs(current - anchor) > COORD_SPACE_JUMP_THRESHOLD;
  const resolvedAnchor = jumped ? current : anchor;
  const isEcho = jumped || Math.abs(current - resolvedAnchor) < SNAP_EPSILON;

  if (isEcho) return { nextAnchor: resolvedAnchor, writeValue: null };

  const snapped = nextStopInDirection(current, resolvedAnchor, stepNumber);
  const clamped = options.minimum === undefined
    ? snapped
    : Math.max(options.minimum, snapped);
  const writeNeeded = Math.abs(clamped - current) > SNAP_EPSILON;

  return {
    nextAnchor: clamped,
    writeValue: writeNeeded ? clamped : null,
  };
};
