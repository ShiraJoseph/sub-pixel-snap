import type { Grid } from '../grid/Grid';
import type { Settings } from '../Settings';
import type { SnapStep } from '../../types';
import { isSceneNode } from '../../utils';
import { CreationDragSnapper } from './CreationDragSnapper';
import { DragSnapper } from './DragSnapper';
import { VectorAnchorSnapper } from './VectorAnchorSnapper';

interface LiveSnapCallbacks {
  pushDebug: (message: string) => void;
}

/**
 * Live-mode snap orchestrator. Owns the documentchange event queue
 * and dispatches dirty nodes to one of three sub-engines based on
 * what the user is doing:
 *
 * - **VectorAnchorSnapper** — VECTOR node with a `vectorNetwork`
 *   property change (pen-tool authoring, anchor drag, handle drag).
 * - **CreationDragSnapper** — node that was just CREATEd and is
 *   being dragged out from a click corner (rectangles, ellipses,
 *   frames, polygons, stars, lines).
 * - **DragSnapper** — everything else: translation or resize of an
 *   existing node, with each axis snapping independently in its own
 *   direction.
 *
 * The orchestrator handles selection capture, CREATE tracking, node
 * lifecycle hooks (eject / DELETE), and queue draining. The actual
 * snap math lives in the sub-engines and `snapMath.ts`.
 */
export class LiveSnap {
  private dragSnapper = new DragSnapper();
  private creationSnapper: CreationDragSnapper;
  private vectorSnapper = new VectorAnchorSnapper();

  private pendingChanges: DocumentChangeEvent[] = [];
  private isDrainingQueue = false;

  constructor(
    private settings: Settings,
    private grid: Grid,
    private callbacks: LiveSnapCallbacks,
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

  /** Called by the host on any DELETE change so we can free per-node
   *  state across all three sub-engines. Otherwise the per-engine
   *  state Maps grow monotonically for the life of the plugin
   *  session. Safe to call for nodes the live snap has never seen —
   *  each sub-engine's `.delete` calls are no-ops for missing keys. */
  pruneNode = (nodeId: string): void => {
    this.dragSnapper.pruneNode(nodeId);
    this.creationSnapper.pruneNode(nodeId);
    this.vectorSnapper.pruneNode(nodeId);
  };

  /** Run live snap on a batch of documentchange events. Events that
   *  arrive while we're snapping get queued via `pendingChanges` and
   *  drain after the in-flight processBatch finishes. */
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
    let totalChanges = 0;

    for (const event of events) {
      totalChanges += event.documentChanges.length;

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

    if (!dirtyNodes.size) {
      this.callbacks.pushDebug(`docchange (no dirty nodes, ${totalChanges} total)`);

      return;
    }

    let snappedCount = 0;

    for (const [node, changedProperties] of dirtyNodes) {
      if (node.removed || this.grid.isManagedLine(node.id)) continue;

      let nodeChanged = false;

      if (node.type === 'VECTOR' && changedProperties.has('vectorNetwork')) {
        nodeChanged = await this.vectorSnapper.snap(node, this.settings.step);
      } else {
        nodeChanged = this.snapNodeLive(node, this.settings.step, changedProperties);
      }

      if (nodeChanged) {
        snappedCount += 1;
      }
    }

    this.callbacks.pushDebug(`live snap: ${snappedCount}/${dirtyNodes.size} nodes`);
  };

  /** Dispatch a non-vector dirty node to either the creation-drag
   *  snapper or the per-axis drag snapper. Creation-drag handles
   *  events where width / height is actively changing (the user is
   *  shaping a new rect from its click corner). When only x / y
   *  changes (no width / height in the property list), it's a
   *  translate — the user has moved past the creation phase, so we
   *  clear creation state and let DragSnapper handle the translate
   *  with its captured selection anchor. */
  private snapNodeLive = (
    node: SceneNode,
    step: SnapStep,
    changedProperties: Set<string>,
  ): boolean => {
    const stepNumber = Number(step);

    if (!Number.isFinite(stepNumber) || stepNumber <= 0) return false;

    const hasSizeChange = changedProperties.has('width') || changedProperties.has('height');

    if (hasSizeChange && this.creationSnapper.isCreating(node.id)) {
      // Only route to CreationDragSnapper if the bbox still has one
      // edge at the original click position. After release, if the
      // user grabs a handle that ISN'T at the click corner, the bbox
      // detaches from rawClickX — CreationDragSnapper's math assumes
      // the click side is anchored at rawClickX, so it would yank
      // the rect back to a creation-pattern bbox. Route to
      // DragSnapper instead in that case.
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
