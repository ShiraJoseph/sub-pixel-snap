import type { Grid } from '../grid/Grid';
import { COORD_SPACE_JUMP_THRESHOLD, SNAP_EPSILON } from '../../utils';

/** Flip to `true` to surface per-snap diagnostic logs for the creation-
 *  drag path. Default off — these fire many times per drag and the
 *  console becomes unreadable. */
const DEBUG_SNAP = false;

/** Idle window between PROPERTY_CHANGE events before a node drops out
 *  of creation-drag mode. The user releasing the mouse stops the
 *  event stream; after this many ms the per-axis drag snap takes over
 *  for any subsequent moves. Set high enough that a slow mid-drag
 *  pause doesn't accidentally trigger it — most realistic mid-drag
 *  pauses are well under a second, so 5s gives generous margin while
 *  still releasing creation state in a reasonable time after the user
 *  actually finishes. */
const CREATION_IDLE_MS = 60000;

/** Per-node state for a creation drag. The click corner is snapped
 *  once on the very first PROPERTY_CHANGE and then stays at that
 *  snapped position for the rest of the drag.
 *
 *  Two click positions live here, mirroring the single-vertex vector
 *  fix:
 *  - `rawClickX/Y`: the position Figma's drag-tracker anchors the
 *    bbox at. Used for corner identification — whichever bbox edge
 *    is at rawClick is the click side, the other is the mouse side.
 *  - `snappedClickX/Y`: the on-grid position the click corner should
 *    land at. Used as the fixed anchor for the geometry we write on
 *    each event. We re-assert this value every event so Figma's
 *    drag-tracker can't drift the click corner off-grid by reverting
 *    node.x to its internal raw-click value. */
interface CreationState {
  rawClickX: number;
  rawClickY: number;
  snappedClickX: number;
  snappedClickY: number;
  /** Last RAW (un-snapped) mouse-corner position. Used as the
   *  direction reference: forward if current mouseX > lastMouseX,
   *  backward otherwise. Critical that this is the RAW value, not
   *  the snap target — otherwise when the user stops their mouse
   *  between two grid points the direction flip-flops each event
   *  (forward → backward → forward → ...) and our resize writes
   *  trigger their own echo events in an infinite loop. */
  lastMouseX: number;
  lastMouseY: number;
  /** Last snapped mouse-corner position. Used for echo detection
   *  (if current mouseX matches this, no snap needed). */
  lastSnappedMouseX: number;
  lastSnappedMouseY: number;
  stepNumber: number;
}

/** Shape types that drag out from a click corner (RECTANGLE, ELLIPSE,
 *  etc.). Vectors created via the pen tool grow by adding anchors and
 *  don't fit the click/mouse-corner model — they go through the
 *  per-axis path or `VectorAnchorSnapper` instead.
 *
 *  LINE is included but handled via a separate path
 *  (snapLineCreatingLive) because it has height=0 and encodes the
 *  endpoint as width=length + rotation=angle, not as a bbox. */
const SHAPE_TYPES_FOR_CREATION_DRAG: ReadonlySet<string> = new Set([
  'RECTANGLE', 'ELLIPSE', 'FRAME', 'POLYGON', 'STAR', 'LINE',
]);

/**
 * Click-corner-fixed snap for nodes being drawn out with the mouse
 * held down. Tracks the click corner of the bounding box and snaps
 * the opposite (mouse) corner directionally; the bbox is recomputed
 * from click + snapped mouse.
 *
 * Owns the creation candidate set (nodes that fired CREATE but
 * haven't reported a PROPERTY_CHANGE yet) and the per-node click
 * state, plus the idle timers that drop a node out of creation mode
 * once the user finishes the drag.
 */
export class CreationDragSnapper {
  /** Nodes that fired a CREATE event but haven't yet been promoted
   *  into creationStates (we wait for the first PROPERTY_CHANGE so
   *  we can read node.x/y as the click corner). */
  private creationCandidates = new Set<string>();
  private creationStates = new Map<string, CreationState>();
  /** Idle timers; on fire we drop the node out of creation mode and
   *  fall back to the per-axis drag snap. */
  private creationIdleTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private grid: Grid) {}

  /** Called by host when a CREATE event fires. Tracks the node as a
   *  creation-drag candidate so the next PROPERTY_CHANGE captures
   *  the click corner. Vectors are excluded — they don't fit the
   *  click/mouse-corner model. Managed grid lines are also excluded. */
  onCreate = (node: SceneNode): void => {
    if (this.grid.isManagedLine(node.id) || !SHAPE_TYPES_FOR_CREATION_DRAG.has(node.type)) return;

    this.creationCandidates.add(node.id);
  };

  /** True if the given node is being tracked as either a creation
   *  candidate (CREATE fired, no PROPERTY_CHANGE yet) or an active
   *  creation drag (snapping the mouse corner each event). */
  isCreating = (nodeId: string): boolean =>
    this.creationCandidates.has(nodeId) || this.creationStates.has(nodeId);

  /** True if `node`'s bbox still matches Figma's creation-drag
   *  pattern — at least one X edge is at rawClickX AND at least one
   *  Y edge is at rawClickY. Returns false once the bbox has
   *  detached from the original click position, which signals a
   *  post-release handle drag (user grabbed a corner that ISN'T
   *  anchored at the original click). The dispatcher should then
   *  clear creation state and route to DragSnapper. Candidates
   *  (CREATE fired, no PROPERTY_CHANGE yet) return true because
   *  there's no geometry to check yet.
   *
   *  LINE doesn't apply because it's excluded from the creation
   *  drag snapper entirely. */
  bboxStillAtClick = (node: SceneNode): boolean => {
    if (this.creationCandidates.has(node.id)) return true;

    const state = this.creationStates.get(node.id);

    if (!state) return false;
    if (!('width' in node) || !('height' in node)) return false;

    const leftAtClickX = Math.abs(node.x - state.rawClickX) < SNAP_EPSILON;
    const rightAtClickX = Math.abs(node.x + node.width - state.rawClickX) < SNAP_EPSILON;
    const topAtClickY = Math.abs(node.y - state.rawClickY) < SNAP_EPSILON;
    const bottomAtClickY = Math.abs(node.y + node.height - state.rawClickY) < SNAP_EPSILON;

    return (leftAtClickX || rightAtClickX) && (topAtClickY || bottomAtClickY);
  };

  /** Free per-node state on DELETE so the Maps and timer set don't
   *  grow unbounded. */
  pruneNode = (nodeId: string): void => {
    this.creationCandidates.delete(nodeId);
    this.creationStates.delete(nodeId);
    const timer = this.creationIdleTimers.get(nodeId);

    if (timer) {
      clearTimeout(timer);
      this.creationIdleTimers.delete(nodeId);
    }
  };

  /** Snap entry point for a creation drag. Promotes the candidate
   *  out of the candidates set, refreshes the idle timer, and runs
   *  the click+mouse-corner snap math (or the line endpoint snap
   *  path, for LINE nodes). */
  snap = (node: SceneNode, stepNumber: number): boolean => {
    this.creationCandidates.delete(node.id);
    this.bumpIdleTimer(node.id);

    if (node.type === 'LINE') {
      return this.snapLineCreatingLive(node, stepNumber);
    }

    return this.snapCreatingNodeLive(node, stepNumber);
  };

  /** Snap during a creation drag (mouse held down while drawing).
   *  Click corner is snapped on the first event and held fixed at
   *  that snapped position throughout the rest of the drag; mouse
   *  corner snaps directionally on each subsequent event. */
  private snapCreatingNodeLive = (node: SceneNode, stepNumber: number): boolean => {
    if (!('width' in node) || !('height' in node) || !('resize' in node)) return false;

    let state = this.creationStates.get(node.id);

    if (state) {
      const distToBboxX = Math.min(
        Math.abs(node.x - state.rawClickX),
        Math.abs(node.x + node.width - state.rawClickX),
      );
      const distToBboxY = Math.min(
        Math.abs(node.y - state.rawClickY),
        Math.abs(node.y + node.height - state.rawClickY),
      );

      if (distToBboxX > COORD_SPACE_JUMP_THRESHOLD
          || distToBboxY > COORD_SPACE_JUMP_THRESHOLD) {
        if (DEBUG_SNAP) {
          console.log(`[snap] create reseed (coord-space jump)`);
        }

        state.rawClickX = node.x;
        state.rawClickY = node.y;
        state.snappedClickX = Math.round(node.x / stepNumber) * stepNumber;
        state.snappedClickY = Math.round(node.y / stepNumber) * stepNumber;
        state.lastMouseX = node.x + node.width;
        state.lastMouseY = node.y + node.height;
        state.lastSnappedMouseX = state.snappedClickX + node.width;
        state.lastSnappedMouseY = state.snappedClickY + node.height;
        state.stepNumber = stepNumber;

        return false;
      }
    }

    if (!state) {
      // We don't snap the click corner — Figma's drag-tracker
      // would just revert any write to node.x/y on the next mouse
      // event, and fighting per-event produces visible flicker.
      // The click corner stays at rawClickX (the user's actual
      // click position, off-grid). After release, the user can
      // adjust the click corner manually via DragSnapper if they
      // want it on-grid. snappedClickX/Y are still computed and
      // stored because the coord-space-jump reseed branch uses
      // them, but no node.x/y write happens here.
      const rawClickX = node.x;
      const rawClickY = node.y;
      const snappedClickX = Math.round(node.x / stepNumber) * stepNumber;
      const snappedClickY = Math.round(node.y / stepNumber) * stepNumber;

      state = {
        rawClickX,
        rawClickY,
        snappedClickX,
        snappedClickY,
        lastMouseX: rawClickX + node.width,
        lastMouseY: rawClickY + node.height,
        lastSnappedMouseX: rawClickX + node.width,
        lastSnappedMouseY: rawClickY + node.height,
        stepNumber,
      };
      this.creationStates.set(node.id, state);

      if (DEBUG_SNAP) {
        console.log(
          `[snap] create event 1: `
          + `rawClick=(${rawClickX},${rawClickY}) snappedClick=(${snappedClickX},${snappedClickY}) `
          + `(no node.x/y write — click corner stays at raw click)`,
        );
      }

      return false;
    }

    state.stepNumber = stepNumber;

    // Figma's drag-tracker owns node.x/y during creation drag and
    // overwrites any plugin write on the next event. So this path
    // only snaps the MOUSE corner; the click corner stays at the
    // user's raw click position (off-grid) and the user can adjust
    // it via DragSnapper after release.
    //
    // Forward direction (mouse right of click): node.x stays at
    // rawClickX (Figma's value). Width snap puts the mouse-side
    // edge on the grid. No node.x write needed.
    //
    // Backward direction (mouse left of click): node.x sits at the
    // raw mouse position, not the click. We MUST write node.x =
    // snappedMouseX so the mouse-side edge lands on the grid AND
    // the click-side edge ends at rawClickX. A width-only snap
    // leaves the right edge off-grid in this direction.
    const nodeXIsClickCorner = Math.abs(node.x - state.rawClickX) < SNAP_EPSILON;
    const nodeYIsClickCorner = Math.abs(node.y - state.rawClickY) < SNAP_EPSILON;
    const mouseX = nodeXIsClickCorner ? node.x + node.width : node.x;
    const mouseY = nodeYIsClickCorner ? node.y + node.height : node.y;

    const xIsEcho = Math.abs(mouseX - state.lastSnappedMouseX) < SNAP_EPSILON;
    const yIsEcho = Math.abs(mouseY - state.lastSnappedMouseY) < SNAP_EPSILON;
    // Direction compares against the previous RAW mouse position, not
    // the snap target. When the user stops between grid points, the
    // raw-vs-snap comparison would flip-flop each event and snap to
    // alternating grid points; comparing raw-to-raw keeps direction
    // stable.
    const xMoved = Math.abs(mouseX - state.lastMouseX) > SNAP_EPSILON;
    const yMoved = Math.abs(mouseY - state.lastMouseY) > SNAP_EPSILON;

    let snappedMouseX = state.lastSnappedMouseX;
    let snappedMouseY = state.lastSnappedMouseY;

    if (!xIsEcho && xMoved) {
      snappedMouseX = mouseX > state.lastMouseX
        ? Math.ceil(mouseX / stepNumber) * stepNumber
        : Math.floor(mouseX / stepNumber) * stepNumber;
    }

    if (!yIsEcho && yMoved) {
      snappedMouseY = mouseY > state.lastMouseY
        ? Math.ceil(mouseY / stepNumber) * stepNumber
        : Math.floor(mouseY / stepNumber) * stepNumber;
    }

    // Width/height anchored on rawClickX/Y because that's where
    // Figma keeps node.x/y during forward drag. In backward we
    // override node.x = snappedMouseX below, so the right edge
    // ends at rawClickX. Click corner stays at rawClickX both
    // directions (off-grid; user adjusts manually after release).
    const newWidth = Math.max(stepNumber, Math.abs(snappedMouseX - state.rawClickX));
    const newHeight = Math.max(stepNumber, Math.abs(snappedMouseY - state.rawClickY));

    let changed = false;
    const sizeChanged = Math.abs(newWidth - node.width) > SNAP_EPSILON
      || Math.abs(newHeight - node.height) > SNAP_EPSILON;

    if (sizeChanged) {
      if (DEBUG_SNAP) {
        console.log(
          `[snap] create\n`
          + `  x: prev=${state.lastSnappedMouseX}  curr=${mouseX.toFixed(4)}  snap=${snappedMouseX}\n`
          + `  y: prev=${state.lastSnappedMouseY}  curr=${mouseY.toFixed(4)}  snap=${snappedMouseY}\n`
          + `  size=${newWidth}x${newHeight}  rawClick=${state.rawClickX},${state.rawClickY}`,
        );
      }

      node.resize(newWidth, newHeight);
      changed = true;
    }

    // node.x/y write ONLY in backward direction (when node.x is
    // the mouse-side edge). Forward direction skips the write —
    // Figma keeps node.x at rawClickX and re-writing causes
    // per-event flicker. Backward is safe because the target
    // moves with the mouse (no static oscillation).
    if (!nodeXIsClickCorner && Math.abs(snappedMouseX - node.x) > SNAP_EPSILON) {
      node.x = snappedMouseX;
      changed = true;
    }

    if (!nodeYIsClickCorner && Math.abs(snappedMouseY - node.y) > SNAP_EPSILON) {
      node.y = snappedMouseY;
      changed = true;
    }

    // Only update lastMouseX/Y on REAL user motion (not echo events).
    // Echo events have mouseX/Y = snappedMouseX/Y (the post-write
    // state). Updating lastMouseX/Y on echos would set it to the snap
    // target, and then any subsequent tiny user motion crossing the
    // target would flip the direction logic and snap to the next/prev
    // grid point — visible "short to tall" oscillation during slow
    // drags. Keeping lastMouseX/Y at the last RAW user position means
    // direction is computed against where the user actually is, not
    // where we last snapped them.
    if (!xIsEcho) {
      state.lastMouseX = mouseX;
      state.lastSnappedMouseX = snappedMouseX;
    }

    if (!yIsEcho) {
      state.lastMouseY = mouseY;
      state.lastSnappedMouseY = snappedMouseY;
    }

    return changed;
  };

  /** Snap during a LINE creation drag and post-release end-handle
   *  drag. Lines are 1D: geometry is start = (node.x, node.y) +
   *  width=length + rotation=angle.
   *
   *  Approach: compute the line's endpoint in world coords, snap to
   *  the nearest grid intersection per axis, back-solve a new width
   *  and rotation so the endpoint lands on the grid. The start
   *  stays where it is (= click position during creation, or the
   *  non-moving end after release).
   *
   *  Known limitation: post-release START-handle drag falls through
   *  to DragSnapper (bboxStillAtClick returns false when node.x
   *  moves), where it gets a naive width snap. Snapping the start
   *  while preserving the other endpoint requires a rotation write
   *  that doesn't rotate around bbox-center — both `node.rotation`
   *  and `relativeTransform` produce visible artifacts. */
  private snapLineCreatingLive = (node: SceneNode, stepNumber: number): boolean => {
    if (node.type !== 'LINE') return false;
    if (!('rotation' in node) || !('width' in node) || !('resize' in node)) return false;

    let state = this.creationStates.get(node.id);

    if (!state) {
      state = {
        rawClickX: node.x,
        rawClickY: node.y,
        snappedClickX: node.x,
        snappedClickY: node.y,
        lastMouseX: 0,
        lastMouseY: 0,
        lastSnappedMouseX: 0,
        lastSnappedMouseY: 0,
        stepNumber,
      };
      this.creationStates.set(node.id, state);
    }

    state.stepNumber = stepNumber;

    const startX = node.x;
    const startY = node.y;
    const currentWidth = node.width;
    const currentRotation = node.rotation;
    const rotationRad = currentRotation * Math.PI / 180;
    const endX = startX + currentWidth * Math.cos(rotationRad);
    const endY = startY + currentWidth * Math.sin(rotationRad);

    const snappedEndX = Math.round(endX / stepNumber) * stepNumber;
    const snappedEndY = Math.round(endY / stepNumber) * stepNumber;

    const deltaX = snappedEndX - startX;
    const deltaY = snappedEndY - startY;
    const newWidth = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

    if (newWidth < stepNumber * 0.5) {
      if (DEBUG_SNAP) {
        console.log(`[snap] line: snapped endpoint too close to start, skip`);
      }

      return false;
    }

    const newRotation = Math.atan2(deltaY, deltaX) * 180 / Math.PI;
    const widthChanged = Math.abs(newWidth - currentWidth) > SNAP_EPSILON;
    const rotationChanged = Math.abs(newRotation - currentRotation) > SNAP_EPSILON;

    if (DEBUG_SNAP) {
      console.log(
        `[snap] line\n`
        + `  start=(${startX},${startY})\n`
        + `  end=(${endX.toFixed(4)},${endY.toFixed(4)}) → snapped=(${snappedEndX},${snappedEndY})\n`
        + `  width: ${currentWidth.toFixed(4)} → ${newWidth.toFixed(4)}\n`
        + `  rotation: ${currentRotation.toFixed(4)}° → ${newRotation.toFixed(4)}°`,
      );
    }

    let changed = false;

    if (widthChanged) {
      node.resize(newWidth, node.height);
      changed = true;
    }

    if (rotationChanged) {
      (node as LineNode).rotation = newRotation;
      changed = true;
    }

    return changed;
  };

  /** Schedule (or extend) the idle timer that drops a node out of
   *  creation mode after CREATION_IDLE_MS of no PROPERTY_CHANGE
   *  events. State is cleaned up so subsequent manipulation of the
   *  rect (translate, resize via Figma handles) routes through the
   *  per-axis DragSnapper instead. We do NOT do an active snap on
   *  idle anymore — the click corner is already snapped at event 1
   *  and held fixed throughout the drag, so there's nothing to clean
   *  up here. */
  private bumpIdleTimer = (nodeId: string): void => {
    const existing = this.creationIdleTimers.get(nodeId);

    if (existing) {
      clearTimeout(existing);
    }

    this.creationIdleTimers.set(nodeId, setTimeout(() => {
      this.creationStates.delete(nodeId);
      this.creationIdleTimers.delete(nodeId);
    }, CREATION_IDLE_MS));
  };
}
