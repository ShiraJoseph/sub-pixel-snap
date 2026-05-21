import type { Grid } from '../grid/Grid';
import type { Settings } from '../Settings';
import type { SnapStep } from '../../types';
import { isSceneNode } from '../../utils/typeGuards';
import { CreationDragSnapper } from './CreationDragSnapper';
import { DragSnapper } from './DragSnapper';
import { VectorAnchorSnapper } from './VectorAnchorSnapper';

/**
 * Live-mode snap orchestrator. Owns the documentchange event queue
 * and dispatches dirty nodes to one of three sub-engines based on
 * what the user is doing:
 *
 * - **VectorAnchorSnapper**; VECTOR node with a `vectorNetwork`
 *   property change (pen-tool authoring, anchor drag, handle drag).
 * - **CreationDragSnapper**; node that was just CREATEd and is
 *   being dragged out from a click corner (rectangles, ellipses,
 *   frames, polygons, stars, lines).
 * - **DragSnapper**; everything else: translation or resize of an
 *   existing node, with each axis snapping independently in its own
 *   direction.
 *
 * The orchestrator handles selection capture, CREATE tracking, node
 * lifecycle hooks (eject / DELETE), and queue draining. The actual
 * snap math lives in the sub-engines and `snapMath.ts`.
 */
export class SnapToSubPixel {
  private dragSnapper = new DragSnapper();
  private creationSnapper: CreationDragSnapper;
  private vectorSnapper = new VectorAnchorSnapper();

  private pendingChanges: DocumentChangeEvent[] = [];
  private isDrainingQueue = false;

  constructor(
    private settings: Settings,
    private grid: Grid,
  ) {
    this.creationSnapper = new CreationDragSnapper(grid);
  }

  onSelectionChange = (): void => {
    this.dragSnapper.onSelectionChange();
  };

  onCreate = (node: SceneNode): void => {
    this.creationSnapper.onCreate(node);
  };

  onNodeEjected = (nodeId: string): void => {
    this.dragSnapper.onNodeEjected(nodeId);
    this.vectorSnapper.onNodeEjected(nodeId);
  };

  /**
   * Free per-node state across all three sub-engines on DELETE so
   * the per-engine state Maps don't grow unbounded across a long
   * session. Safe to call for nodes never seen by snap engine; each
   * sub-engine's `.delete` is a no-op for missing keys.
   */
  pruneNode = (nodeId: string): void => {
    this.dragSnapper.pruneNode(nodeId);
    this.creationSnapper.pruneNode(nodeId);
    this.vectorSnapper.pruneNode(nodeId);
  };

  /**
   * Run snap engine on a batch of documentchange events. Events that
   * arrive during snap get queued via `pendingChanges` and drain
   * after the in-flight processBatch finishes.
   */
  enqueue = async (event: DocumentChangeEvent): Promise<void> => {
    this.pendingChanges.push(event);

    if (this.isDrainingQueue) return;

    this.isDrainingQueue = true;
    try {
      while (this.pendingChanges.length > 0) {
        const batch = this.pendingChanges;
        this.pendingChanges = [];
        await this.processBatch(batch);
      }
    } finally {
      this.isDrainingQueue = false;
    }
  };

  private processBatch = async (events: DocumentChangeEvent[]): Promise<void> => {
    const propertiesOfInterest = new Set(['x', 'y', 'width', 'height', 'vectorNetwork']);
    const dirtyNodes = new Map<SceneNode, Set<string>>();

    for (const event of events) {
      for (const change of event.documentChanges) {
        if (change.type !== 'PROPERTY_CHANGE') continue;

        const matched = change.properties.filter((property) => propertiesOfInterest.has(property));

        if (matched.length === 0) continue;

        const node = change.node;

        if (node.removed || !isSceneNode(node)) continue;

        const existing = dirtyNodes.get(node) ?? new Set<string>();

        for (const property of matched) {
          existing.add(property);
        }

        dirtyNodes.set(node, existing);
      }
    }

    if (!dirtyNodes.size) return;

    for (const [node, changedProperties] of dirtyNodes) {
      if (node.removed || this.grid.isManagedLine(node.id)) continue;

      if (node.type === 'VECTOR' && changedProperties.has('vectorNetwork')) {
        await this.vectorSnapper.snap(node, this.settings.step);
      } else {
        this.snapNodeLive(node, this.settings.step, changedProperties);
      }
    }
  };

  /**
   * Dispatch a non-vector dirty node to either the creation-drag
   * snapper or the per-axis drag snapper. Creation-drag handles
   * events where width or height is changing (a new rect being
   * shaped). When only x or y changes, it's a translate; creation
   * state is cleared and DragSnapper takes over using its captured
   * selection anchor.
   */
  private snapNodeLive = (
    node: SceneNode,
    step: SnapStep,
    changedProperties: Set<string>,
  ): boolean => {
    const stepNumber = Number(step);

    if (!Number.isFinite(stepNumber) || stepNumber <= 0) return false;

    const hasSizeChange = changedProperties.has('width') || changedProperties.has('height');

    if (hasSizeChange && this.creationSnapper.isCreating(node.id)) {
      // After release, if the user grabs a handle that isn't at the
      // click corner, the bbox detaches from rawClickX; the creation
      // snapper assumes the click side is anchored at rawClickX, so
      // it would yank the rect back to a creation-pattern bbox. Route
      // to DragSnapper in that case.
      if (this.creationSnapper.bboxStillAtClick(node)) {
        return this.creationSnapper.snap(node, stepNumber);
      }

      this.creationSnapper.pruneNode(node.id);
    }

    if (this.creationSnapper.isCreating(node.id)) {
      this.creationSnapper.pruneNode(node.id);
    }

    return this.dragSnapper.snapPerAxis(node, stepNumber);
  };
}
