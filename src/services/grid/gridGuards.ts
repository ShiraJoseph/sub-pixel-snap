import type { Settings } from '../Settings';
import { applyTransform, isSceneNode } from '../../utils';
import type { Grid } from './Grid';

/** Floor for the managed frame's width and height after rounding, so
 *  the frame can never resize to zero. */
const MIN_FRAME_DIMENSION = 1;

interface GuardCallbacks {
  pushDebug: (message: string) => void;
}

/** World position of a VECTOR node's first vertex via the node's
 *  `absoluteTransform`. Used by the eject pass to detect when Figma's
 *  bbox-based `appendChild` reparent shifts a pen-fresh single-vertex
 *  vector off the user's click point. */
const computeVertexWorld = (node: VectorNode): { x: number; y: number } =>
  applyTransform(node.absoluteTransform, node.vectorNetwork.vertices[0]);

/** Move any newly-created node that landed inside the managed grid
 *  frame back to the page. Figma's default "create new shape inside
 *  selected frame" causes this — if the user has the grid frame
 *  selected and presses R to draw, the rect becomes a child of the
 *  frame and would die on the next clear. Reparent via
 *  `currentPage.appendChild` preserves world position so the user
 *  sees no jump (with a vertex-restore step for pen-fresh single-
 *  vertex vectors, where appendChild preserves the bbox but NOT the
 *  off-bbox vertex).
 *
 *  Calls `onEjected(nodeId)` for each ejected node so the live-snap
 *  layer can wipe its drag state — the appendChild flips x/y from
 *  frame-local to world coords and stale state would teleport the
 *  rect on the next snap pass. */
export const detectAndEjectStrays = (
  grid: Grid,
  event: DocumentChangeEvent,
  onEjected: (nodeId: string) => void,
  callbacks: GuardCallbacks,
): void => {
  const frame = grid.findFrame();

  if (!frame) return;

  const strays: SceneNode[] = [];

  for (const change of event.documentChanges) {
    if (change.type !== 'CREATE') continue;

    const node = change.node;

    if (node.removed
        || !isSceneNode(node)
        || !('parent' in node) || node.parent?.id !== frame.id
        || grid.isManagedLine(node.id)) continue;

    strays.push(node);
  }

  if (strays.length === 0) return;

  for (const stray of strays) {
    const preBbox = stray.absoluteBoundingBox;
    const isSingleVertexVector =
      stray.type === 'VECTOR' && stray.vectorNetwork.vertices.length === 1;
    const vertexWorldBefore = isSingleVertexVector ? computeVertexWorld(stray) : null;

    figma.currentPage.appendChild(stray);

    if (vertexWorldBefore && stray.type === 'VECTOR' && stray.vectorNetwork.vertices.length === 1) {
      const vertexWorldAfter = computeVertexWorld(stray);
      stray.x += vertexWorldBefore.x - vertexWorldAfter.x;
      stray.y += vertexWorldBefore.y - vertexWorldAfter.y;
    } else if (preBbox) {
      // appendChild *should* preserve absolute bbox, but for newly-created
      // shapes mid-drag it sometimes doesn't (node.x/y stay at parent-local
      // values, so the world bbox jumps by the parent's world offset).
      // Shift the stray by the bbox delta to restore the original world
      // position. Single-vertex vectors use the vertex-world restore above
      // because their bbox is a fake default 100×100 unrelated to the vertex.
      const postBbox = stray.absoluteBoundingBox;

      if (postBbox) {
        stray.x += preBbox.x - postBbox.x;
        stray.y += preBbox.y - postBbox.y;
      }
    }

    console.log(
      `[eject] ${stray.type} ${stray.id}\n`
      + `  pre  xy=(${preBbox?.x},${preBbox?.y}) wh=(${preBbox?.width},${preBbox?.height})\n`
      + `  post xy=(${stray.absoluteBoundingBox?.x},${stray.absoluteBoundingBox?.y}) wh=(${stray.absoluteBoundingBox?.width},${stray.absoluteBoundingBox?.height})`,
    );

    onEjected(stray.id);
  }

  callbacks.pushDebug(`ejected ${strays.length} stray${strays.length === 1 ? '' : 's'} from grid`);
};

/** True if the batch contains any DELETE event AND the managed frame
 *  is no longer findable — i.e., the user manually deleted the
 *  stencil. Caller uses this to flip `settings.grid` off so the UI
 *  reflects reality without re-walking the page on every event. */
export const wasManagedFrameDeleted = (
  grid: Grid,
  event: DocumentChangeEvent,
): boolean => {
  const hasDelete = event.documentChanges.some((change) => change.type === 'DELETE');

  return hasDelete && !grid.findFrame();
};

/** If the batch touched the managed frame's geometry, round those
 *  properties to integers. The frame is a tooling surface, not
 *  document content; sub-pixel positioning of the stencil itself
 *  isn't useful and makes it look misaligned. If a size change
 *  landed, schedule a debounced repopulate so the line layout
 *  follows. */
export const integerSnapFrame = async (
  grid: Grid,
  event: DocumentChangeEvent,
  settings: Settings,
): Promise<void> => {
  const frame = grid.findFrame();

  if (!frame) return;

  const geometryProps = new Set(['x', 'y', 'width', 'height']);
  let touched = false;

  for (const change of event.documentChanges) {
    if (change.type !== 'PROPERTY_CHANGE' || change.node.id !== frame.id) continue;

    if (change.properties.some((property) => geometryProps.has(property))) {
      touched = true;
      break;
    }
  }

  if (!touched) return;

  const newX = Math.round(frame.x);
  const newY = Math.round(frame.y);
  const newWidth = Math.max(MIN_FRAME_DIMENSION, Math.round(frame.width));
  const newHeight = Math.max(MIN_FRAME_DIMENSION, Math.round(frame.height));
  const xChanged = newX !== frame.x;
  const yChanged = newY !== frame.y;
  const sizeChanged = newWidth !== frame.width || newHeight !== frame.height;

  if (!xChanged && !yChanged && !sizeChanged) return;

  if (xChanged) {
    frame.x = newX;
  }

  if (yChanged) {
    frame.y = newY;
  }

  if (sizeChanged) {
    frame.resize(newWidth, newHeight);
  }

  if (sizeChanged && settings.grid) {
    grid.scheduleResizeRepopulate();
  }
};
