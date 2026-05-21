import type { Grid } from '../grid/Grid';
import { COORD_SPACE_JUMP_THRESHOLD, SNAP_EPSILON } from '../../constants/snap';

/**
 * Time after the last PROPERTY_CHANGE before a node drops out of
 * creation-drag mode and subsequent moves route to DragSnapper.
 */
const CREATION_IDLE_MS = 60000;

interface CreationState {
  rawClickX: number;
  rawClickY: number;
  snappedClickX: number;
  snappedClickY: number;
  lastMouseX: number;
  lastMouseY: number;
  lastSnappedMouseX: number;
  lastSnappedMouseY: number;
  stepNumber: number;
}

interface MotionClassification {
  nodeXIsClickCorner: boolean;
  nodeYIsClickCorner: boolean;
  snappedMouseX: number;
  snappedMouseY: number;
  xIsEcho: boolean;
  yIsEcho: boolean;
}

/**
 * Shape types that drag out from a click corner. Vectors use the
 * pen-tool flow and go through VectorAnchorSnapper.
 */
const SHAPE_TYPES_FOR_CREATION_DRAG: ReadonlySet<string> = new Set([
  'RECTANGLE', 'ELLIPSE', 'FRAME', 'POLYGON', 'STAR', 'LINE',
]);

/**
 * Click-corner-fixed snap for nodes being drawn out with the mouse
 * held down. Snaps the mouse corner directionally per event; the
 * bbox is recomputed from click + snapped mouse. LINE is handled
 * separately because its geometry is width + rotation, not bbox.
 */
export class CreationDragSnapper {
  private creationCandidates = new Set<string>();
  private creationStates = new Map<string, CreationState>();
  private creationIdleTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private grid: Grid) {}

  /**
   * Track the node as a creation-drag candidate; the next
   * PROPERTY_CHANGE will capture the click corner.
   */
  onCreate = (node: SceneNode): void => {
    if (this.grid.isManagedLine(node.id) || !SHAPE_TYPES_FOR_CREATION_DRAG.has(node.type)) return;

    this.creationCandidates.add(node.id);
  };

  isCreating = (nodeId: string): boolean =>
    this.creationCandidates.has(nodeId) || this.creationStates.has(nodeId);

  /**
   * True if the bbox still matches Figma's creation-drag pattern.
   * Returns false once the bbox has detached from the original
   * click position, which signals a post-release handle drag.
   */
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

  pruneNode = (nodeId: string): void => {
    this.creationCandidates.delete(nodeId);
    this.creationStates.delete(nodeId);
    const timer = this.creationIdleTimers.get(nodeId);

    if (timer) {
      clearTimeout(timer);
      this.creationIdleTimers.delete(nodeId);
    }
  };

  snap = (node: SceneNode, stepNumber: number): boolean => {
    this.creationCandidates.delete(node.id);
    this.bumpIdleTimer(node.id);

    if (node.type === 'LINE') {
      return this.snapLineCreatingLive(node, stepNumber);
    }

    return this.snapCreatingNodeLive(node, stepNumber);
  };

  private snapCreatingNodeLive = (node: SceneNode, stepNumber: number): boolean => {
    if (!('width' in node) || !('height' in node) || !('resize' in node)) return false;

    const existing = this.creationStates.get(node.id);

    if (existing && this.reseedOnCoordSpaceJump(existing, node, stepNumber)) return false;

    if (!existing) {
      this.creationStates.set(node.id, this.seedCreationState(node, stepNumber));

      return false;
    }

    existing.stepNumber = stepNumber;

    return this.applyBboxSnap(node, existing, stepNumber);
  };

  /**
   * Reparent or undo can shift node.x/y by ~50+ canvas units in a
   * single event. Reseed state from the new geometry and skip snap
   * on this tick so the next event sees a fresh baseline.
   */
  private reseedOnCoordSpaceJump = (
    state: CreationState,
    node: SceneNode & { width: number; height: number },
    stepNumber: number,
  ): boolean => {
    const distToBboxX = Math.min(
      Math.abs(node.x - state.rawClickX),
      Math.abs(node.x + node.width - state.rawClickX),
    );
    const distToBboxY = Math.min(
      Math.abs(node.y - state.rawClickY),
      Math.abs(node.y + node.height - state.rawClickY),
    );

    if (distToBboxX <= COORD_SPACE_JUMP_THRESHOLD
        && distToBboxY <= COORD_SPACE_JUMP_THRESHOLD) return false;

    state.rawClickX = node.x;
    state.rawClickY = node.y;
    state.snappedClickX = Math.round(node.x / stepNumber) * stepNumber;
    state.snappedClickY = Math.round(node.y / stepNumber) * stepNumber;
    state.lastMouseX = node.x + node.width;
    state.lastMouseY = node.y + node.height;
    state.lastSnappedMouseX = state.snappedClickX + node.width;
    state.lastSnappedMouseY = state.snappedClickY + node.height;
    state.stepNumber = stepNumber;

    return true;
  };

  /**
   * Build the initial state on the first PROPERTY_CHANGE. The click
   * corner stays at the user's raw click position (off-grid);
   * Figma's drag-tracker reverts any plugin write to node.x/y on
   * the next event and fighting it produces flicker. After release,
   * DragSnapper can adjust the click corner if the user grabs it.
   */
  private seedCreationState = (
    node: SceneNode & { width: number; height: number },
    stepNumber: number,
  ): CreationState => {
    const rawClickX = node.x;
    const rawClickY = node.y;
    const snappedClickX = Math.round(node.x / stepNumber) * stepNumber;
    const snappedClickY = Math.round(node.y / stepNumber) * stepNumber;

    return {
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
  };

  /**
   * Compute which corner Figma's drag-tracker is treating as the
   * click anchor, where the mouse corner is, whether each axis is
   * an echo of the previous write, and the next snap target.
   * Direction compares against raw mouse position, not the snap
   * target; raw-vs-snap would flip-flop when the user stops
   * between grid points.
   */
  private classifyMotion = (
    node: SceneNode & { width: number; height: number },
    state: CreationState,
    stepNumber: number,
  ): MotionClassification => {
    const nodeXIsClickCorner = Math.abs(node.x - state.rawClickX) < SNAP_EPSILON;
    const nodeYIsClickCorner = Math.abs(node.y - state.rawClickY) < SNAP_EPSILON;
    const mouseX = nodeXIsClickCorner ? node.x + node.width : node.x;
    const mouseY = nodeYIsClickCorner ? node.y + node.height : node.y;
    const xIsEcho = Math.abs(mouseX - state.lastSnappedMouseX) < SNAP_EPSILON;
    const yIsEcho = Math.abs(mouseY - state.lastSnappedMouseY) < SNAP_EPSILON;
    const xMoved = Math.abs(mouseX - state.lastMouseX) > SNAP_EPSILON;
    const yMoved = Math.abs(mouseY - state.lastMouseY) > SNAP_EPSILON;
    const snappedMouseX = !xIsEcho && xMoved
      ? this.snapAxis(mouseX, state.lastMouseX, stepNumber)
      : state.lastSnappedMouseX;
    const snappedMouseY = !yIsEcho && yMoved
      ? this.snapAxis(mouseY, state.lastMouseY, stepNumber)
      : state.lastSnappedMouseY;

    return { nodeXIsClickCorner, nodeYIsClickCorner, snappedMouseX, snappedMouseY, xIsEcho, yIsEcho };
  };

  private snapAxis = (current: number, previous: number, stepNumber: number): number =>
    current > previous
      ? Math.ceil(current / stepNumber) * stepNumber
      : Math.floor(current / stepNumber) * stepNumber;

  /**
   * Resize the node to span from rawClick to snappedMouse on each
   * axis, then write the mouse-side edges where Figma's drag-tracker
   * isn't anchoring them. Updates state's lastMouse tracking with
   * the RAW mouse position so direction stays stable through echo
   * events; recording the snap target would cause oscillation when
   * a tiny mouse motion crosses the snap point.
   */
  private applyBboxSnap = (
    node: SceneNode & { width: number; height: number; resize: (w: number, h: number) => void },
    state: CreationState,
    stepNumber: number,
  ): boolean => {
    const motion = this.classifyMotion(node, state, stepNumber);
    const newWidth = Math.max(stepNumber, Math.abs(motion.snappedMouseX - state.rawClickX));
    const newHeight = Math.max(stepNumber, Math.abs(motion.snappedMouseY - state.rawClickY));
    const sizeChanged = Math.abs(newWidth - node.width) > SNAP_EPSILON
      || Math.abs(newHeight - node.height) > SNAP_EPSILON;
    let changed = false;

    if (sizeChanged) {
      node.resize(newWidth, newHeight);
      changed = true;
    }

    if (!motion.nodeXIsClickCorner && Math.abs(motion.snappedMouseX - node.x) > SNAP_EPSILON) {
      node.x = motion.snappedMouseX;
      changed = true;
    }

    if (!motion.nodeYIsClickCorner && Math.abs(motion.snappedMouseY - node.y) > SNAP_EPSILON) {
      node.y = motion.snappedMouseY;
      changed = true;
    }

    if (!motion.xIsEcho) {
      state.lastMouseX = motion.nodeXIsClickCorner ? node.x + node.width : node.x;
      state.lastSnappedMouseX = motion.snappedMouseX;
    }

    if (!motion.yIsEcho) {
      state.lastMouseY = motion.nodeYIsClickCorner ? node.y + node.height : node.y;
      state.lastSnappedMouseY = motion.snappedMouseY;
    }

    return changed;
  };

  /**
   * Snap a LINE during creation drag or post-release end-handle
   * drag. Geometry is start + width=length + rotation=angle: snap
   * the endpoint to a grid intersection and back-solve width and
   * rotation. Post-release START-handle drag falls through to
   * DragSnapper; preserving the other endpoint would require a
   * rotation pivot that Figma doesn't expose.
   */
  private snapLineCreatingLive = (node: SceneNode, stepNumber: number): boolean => {
    if (node.type !== 'LINE' || !('resize' in node)) return false;

    const lineNode: LineNode = node;

    let state = this.creationStates.get(lineNode.id);

    if (!state) {
      state = {
        rawClickX: lineNode.x,
        rawClickY: lineNode.y,
        snappedClickX: lineNode.x,
        snappedClickY: lineNode.y,
        lastMouseX: 0,
        lastMouseY: 0,
        lastSnappedMouseX: 0,
        lastSnappedMouseY: 0,
        stepNumber,
      };
      this.creationStates.set(lineNode.id, state);
    }

    state.stepNumber = stepNumber;

    const startX = lineNode.x;
    const startY = lineNode.y;
    const currentWidth = lineNode.width;
    const currentRotation = lineNode.rotation;
    const rotationRad = currentRotation * Math.PI / 180;
    const endX = startX + currentWidth * Math.cos(rotationRad);
    const endY = startY + currentWidth * Math.sin(rotationRad);

    const snappedEndX = Math.round(endX / stepNumber) * stepNumber;
    const snappedEndY = Math.round(endY / stepNumber) * stepNumber;

    const deltaX = snappedEndX - startX;
    const deltaY = snappedEndY - startY;
    const newWidth = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

    if (newWidth < stepNumber * 0.5) return false;

    const newRotation = Math.atan2(deltaY, deltaX) * 180 / Math.PI;
    const widthChanged = Math.abs(newWidth - currentWidth) > SNAP_EPSILON;
    const rotationChanged = Math.abs(newRotation - currentRotation) > SNAP_EPSILON;

    let changed = false;

    if (widthChanged) {
      lineNode.resize(newWidth, lineNode.height);
      changed = true;
    }

    if (rotationChanged) {
      lineNode.rotation = newRotation;
      changed = true;
    }

    return changed;
  };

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
