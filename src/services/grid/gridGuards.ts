import type { Settings } from '../Settings';
import { isSceneNode } from '../../utils/typeGuards';
import { applyTransform } from '../../utils/transform';
import type { Grid } from './Grid';
import { MIN_FRAME_DIMENSION } from '../../constants/grid';

/** Properties on the managed frame whose change should trigger an integer snap. */
const FRAME_GEOMETRY_PROPERTIES: ReadonlySet<NodeChangeProperty> =
  new Set(['x', 'y', 'width', 'height']);

const computeVertexWorld = (node: VectorNode): { x: number; y: number } =>
  applyTransform(node.absoluteTransform, node.vectorNetwork.vertices[0]);

/**
 * Move any new node that Figma created inside the managed grid frame
 * back to the page, preserving world position. If the user has the
 * grid frame selected and draws, the new node becomes a child of the
 * frame and would die on the next clear. Calls `onEjected(nodeId)`
 * so the snap engine layer can wipe stale frame-local drag state.
 */
export const detectAndEjectStrays = (
  grid: Grid,
  event: DocumentChangeEvent,
  onEjected: (nodeId: string) => void,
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
      // appendChild *should* preserve absolute bbox, but for shapes
      // created mid-drag it sometimes doesn't; node.x/y stays at
      // parent-local values and the world bbox jumps by the parent's
      // offset. Shift by the bbox delta to restore.
      const postBbox = stray.absoluteBoundingBox;

      if (postBbox) {
        stray.x += preBbox.x - postBbox.x;
        stray.y += preBbox.y - postBbox.y;
      }
    }

    onEjected(stray.id);
  }
};

/**
 * True if the batch contains any DELETE event AND the managed frame
 * is no longer findable; the user manually deleted the stencil.
 */
export const wasManagedFrameDeleted = (
  grid: Grid,
  event: DocumentChangeEvent,
): boolean => {
  const hasDelete = event.documentChanges.some((change) => change.type === 'DELETE');

  return hasDelete && !grid.findFrame();
};

/**
 * Round the managed frame's geometry to integers. The frame is a
 * tooling surface, not document content. On size change, schedule a
 * debounced repopulate so the line layout follows.
 */
export const integerSnapFrame = async (
  grid: Grid,
  event: DocumentChangeEvent,
  settings: Settings,
): Promise<void> => {
  const frame = grid.findFrame();

  if (!frame) return;

  let touched = false;

  for (const change of event.documentChanges) {
    if (change.type !== 'PROPERTY_CHANGE' || change.node.id !== frame.id) continue;

    if (change.properties.some((property) => FRAME_GEOMETRY_PROPERTIES.has(property))) {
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
