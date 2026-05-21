import { computeAxisSnap } from './snapMath';

interface AxisStart { x: number; y: number; width: number; height: number; }

interface DragState {
  anchorX: number;
  anchorY: number;
  anchorWidth: number;
  anchorHeight: number;
}

/**
 * Per-axis directional snap for translation + resize of placed
 * nodes. Each axis snaps in its own direction independently, so a
 * left-edge resize (decrease x AND grow width) doesn't fight itself.
 */
export class DragSnapper {
  private selectionStartPositions = new Map<string, AxisStart>();
  private previousSelectionIds = new Set<string>();
  private dragState = new Map<string, DragState>();

  /**
   * Capture the pre-drag position of any node that just became
   * selected. Already-selected nodes are skipped; re-capturing would
   * clobber an in-progress drag if the user shift-clicks a sibling.
   */
  onSelectionChange = (): void => {
    const currentIds = new Set<string>();

    for (const node of figma.currentPage.selection) {
      currentIds.add(node.id);

      if (!this.previousSelectionIds.has(node.id)) {
        this.selectionStartPositions.set(node.id, {
          x: 'x' in node ? node.x : 0,
          y: 'y' in node ? node.y : 0,
          width: 'width' in node ? node.width : 0,
          height: 'height' in node ? node.height : 0,
        });
        this.dragState.delete(node.id);
      }
    }

    this.previousSelectionIds = currentIds;
  };

  /**
   * Reparent flips x/y between frame-local and world coords; stale
   * state would teleport the node on the next snap.
   */
  onNodeEjected = (nodeId: string): void => {
    this.dragState.delete(nodeId);
    this.selectionStartPositions.delete(nodeId);
  };

  pruneNode = (nodeId: string): void => {
    this.dragState.delete(nodeId);
    this.selectionStartPositions.delete(nodeId);
  };

  /**
   * Translate enables coord-space-jump detection (reparent / paste
   * shifts x/y by 50+ units); resize disables it (a fast resize
   * legitimately crosses the same threshold) and adds a minimum
   * clamp to prevent shrink-to-zero.
   */
  snapPerAxis = (node: SceneNode, stepNumber: number): boolean => {
    const state = this.ensureDragState(node);
    let changed = false;

    if ('x' in node && 'y' in node) {
      const xSnap = computeAxisSnap(node.x, state.anchorX, stepNumber, { detectCoordSpaceJump: true });
      const ySnap = computeAxisSnap(node.y, state.anchorY, stepNumber, { detectCoordSpaceJump: true });
      state.anchorX = xSnap.nextAnchor;
      state.anchorY = ySnap.nextAnchor;

      if (xSnap.writeValue !== null) {
        node.x = xSnap.writeValue;
        changed = true;
      }

      if (ySnap.writeValue !== null) {
        node.y = ySnap.writeValue;
        changed = true;
      }
    }

    if ('resize' in node && 'width' in node && 'height' in node) {
      const widthSnap = computeAxisSnap(node.width, state.anchorWidth, stepNumber, {
        detectCoordSpaceJump: false, minimum: stepNumber,
      });
      const heightSnap = computeAxisSnap(node.height, state.anchorHeight, stepNumber, {
        detectCoordSpaceJump: false, minimum: stepNumber,
      });
      state.anchorWidth = widthSnap.nextAnchor;
      state.anchorHeight = heightSnap.nextAnchor;

      if (widthSnap.writeValue !== null || heightSnap.writeValue !== null) {
        const writeWidth = widthSnap.writeValue ?? widthSnap.nextAnchor;
        const writeHeight = heightSnap.writeValue ?? heightSnap.nextAnchor;
        node.resize(writeWidth, writeHeight);
        changed = true;
      }
    }

    return changed;
  };

  /**
   * Seed or fetch the directional anchor state. First call prefers
   * the selectionchange capture (taken before the user's drag), with
   * a fallback to the node's current geometry.
   */
  private ensureDragState = (node: SceneNode): DragState => {
    const existing = this.dragState.get(node.id);

    if (existing) return existing;

    const captured = this.selectionStartPositions.get(node.id);
    const state: DragState = {
      anchorX: captured?.x ?? ('x' in node ? node.x : 0),
      anchorY: captured?.y ?? ('y' in node ? node.y : 0),
      anchorWidth: captured?.width ?? ('width' in node ? node.width : 0),
      anchorHeight: captured?.height ?? ('height' in node ? node.height : 0),
    };
    this.dragState.set(node.id, state);

    return state;
  };
}
