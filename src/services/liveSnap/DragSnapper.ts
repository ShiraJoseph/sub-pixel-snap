import { computeAxisSnap } from './snapMath';

/** Flip to `true` to surface per-snap diagnostic logs for the per-axis
 *  translate / resize path. Default off — these fire many times per
 *  drag and the console becomes unreadable. */
const DEBUG_SNAP = false;

interface AxisStart { x: number; y: number; width: number; height: number; }

/** Per-axis state for the directional-drag snap path. Decoupled
 *  per-axis so left-edge resizes (decrease x AND grow width) snap
 *  each axis in its own direction. */
interface DragState {
  /** Current snapped position along each axis. The only state we
   *  need: direction each tick is `figma value − this anchor`. */
  anchorX: number; anchorY: number; anchorWidth: number; anchorHeight: number;
}

/**
 * Per-axis directional snap for translation + resize drags of placed
 * nodes. Each axis (x / y / width / height) snaps independently in
 * its own direction, so a left-edge resize (decrease x AND grow
 * width) doesn't fight itself.
 *
 * Owns:
 * - the pre-drag selection capture (so the first event of a drag has
 *   correct direction info even when the node is off-grid)
 * - the per-axis anchor map (current snapped position per node + axis)
 *
 * The hot path `snapPerAxis` reads from this state and writes via
 * `computeAxisSnap` from `snapMath.ts`.
 */
export class DragSnapper {
  /** Pre-drag positions captured by selectionchange so the first
   *  drag event has correct direction info even off-grid. */
  private selectionStartPositions = new Map<string, AxisStart>();
  private previousSelectionIds = new Set<string>();

  /** Per-axis snap state for non-creation drags. */
  private dragState = new Map<string, DragState>();

  /** Selectionchange handler. Captures the pre-drag position of any
   *  node that just became selected. Already-selected nodes are NOT
   *  re-captured — that would clobber an in-progress drag if the user
   *  shift-clicks a sibling. Drag state for newly-selected nodes is
   *  also cleared so the next event re-inits cleanly from the fresh
   *  capture. */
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

  /** Drop drag state for a node that just got ejected from the managed
   *  grid frame. The reparent flips x/y from frame-local to world
   *  coords; stale state would teleport the node on the next snap. */
  onNodeEjected = (nodeId: string): void => {
    this.dragState.delete(nodeId);
    this.selectionStartPositions.delete(nodeId);
  };

  /** Free per-node state on DELETE so the Maps don't grow unbounded
   *  across a long session. */
  pruneNode = (nodeId: string): void => {
    this.dragState.delete(nodeId);
    this.selectionStartPositions.delete(nodeId);
  };

  /** Per-axis directional snap. Translate enables coord-space jump
   *  detection (reparent / paste shifts x/y by 50+ canvas units);
   *  resize disables it (a fast resize legitimately crosses the same
   *  threshold) and adds a minimum-clamp to prevent shrink-to-zero. */
  snapPerAxis = (node: SceneNode, stepNumber: number): boolean => {
    const state = this.ensureDragState(node);
    let changed = false;

    if ('x' in node && 'y' in node) {
      const xSnap = computeAxisSnap(node.x, state.anchorX, stepNumber, { detectCoordSpaceJump: true });
      const ySnap = computeAxisSnap(node.y, state.anchorY, stepNumber, { detectCoordSpaceJump: true });
      state.anchorX = xSnap.nextAnchor;
      state.anchorY = ySnap.nextAnchor;

      if (xSnap.writeValue !== null || ySnap.writeValue !== null) {
        if (DEBUG_SNAP) {
          console.log(
            `[snap] write\n`
            + `  x: curr=${node.x}  snap=${xSnap.writeValue}\n`
            + `  y: curr=${node.y}  snap=${ySnap.writeValue}`,
          );
        }

        if (xSnap.writeValue !== null) {
          node.x = xSnap.writeValue;
          changed = true;
        }
        if (ySnap.writeValue !== null) {
          node.y = ySnap.writeValue;
          changed = true;
        }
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

        if (DEBUG_SNAP) {
          console.log(
            `[snap] resize\n`
            + `  w: curr=${node.width}  snap=${writeWidth}\n`
            + `  h: curr=${node.height}  snap=${writeHeight}`,
          );
        }

        node.resize(writeWidth, writeHeight);
        changed = true;
      }
    }

    return changed;
  };

  /** Seed or fetch the directional anchor state for `node`. First
   *  call for a node prefers the `selectionStartPositions` capture
   *  (taken at selectionchange, before the user's drag began), with
   *  a fallback to the node's current geometry if the user started
   *  dragging without a selectionchange firing first. */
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
