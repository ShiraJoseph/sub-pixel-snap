import type { SnapStep } from '../../types';
import { SNAP_EPSILON, applyTransform, quantize } from '../../utils';
import {
  VERTEX_MOVE_THRESHOLD,
  inverseRotationApply,
  quantizeHandle,
} from './snapMath';

/** Flip to `true` to surface per-snap diagnostic logs for vector
 *  network changes (single-vertex snap math, multi-vertex classify
 *  action, length-mismatch skips). Default off — these fire many
 *  times per drag and the console becomes unreadable. */
const DEBUG_SNAP = false;

/** Classification of what the user did in this vector-network event.
 *  Each event is one of these: vertex drag (most-moved vertex), handle
 *  drag (most-moved tangent), or no-op (everything below the noise
 *  threshold). The classifier is `largest tangent-value delta vs.
 *  largest vertex world-position delta` — whichever is bigger wins. */
type VectorAction =
  | { kind: 'vertex'; vertexIndex: number }
  | { kind: 'handle'; segmentIndex: number; isStart: boolean }
  | { kind: 'none' };

/** Snapshot of a VECTOR node's geometry at the end of the previous
 *  vectorNetwork-touching event. Used to diff vertex / handle moves
 *  in world space so we only quantize what the user actually moved
 *  (rather than re-snapping every anchor on every event).
 *
 *  Stores `absoluteTransform` (vector-local → world matrix, walking
 *  the full parent chain) instead of node.x/y. node.x is PARENT-local,
 *  so a vector inside a frame at non-integer offset would snap to the
 *  frame's grid, not the world grid. absoluteTransform encodes the
 *  cumulative offset so quantize lands on the actual document grid. */
interface PreviousVectorState {
  absoluteTransform: Transform;
  vertices: ReadonlyArray<VectorVertex>;
  segments: ReadonlyArray<VectorSegment>;
}

/**
 * Diff-based snap for VECTOR nodes during pen-tool authoring and
 * anchor / handle drags. Compares the current network against the
 * previous-event snapshot in world space and snaps only the single
 * vertex (or single handle) the user is actively dragging — never
 * unrelated geometry.
 *
 * Owns the per-node "last seen network" map. The orchestrator calls
 * `snap` from `processBatch` when a `vectorNetwork` property change
 * arrives.
 */
export class VectorAnchorSnapper {
  /** Last-seen vector network per VECTOR node, used to diff vertex
   *  moves so we only snap what the user touched. */
  private previousNetworks = new Map<string, PreviousVectorState>();

  /** Drop the per-node snapshot for an ejected node. The eject
   *  reparent flips x/y from frame-local to world coords; a stale
   *  snapshot's transform would no longer match the new parent. */
  onNodeEjected = (nodeId: string): void => {
    this.previousNetworks.delete(nodeId);
  };

  /** Free per-node state on DELETE so the map doesn't grow unbounded. */
  pruneNode = (nodeId: string): void => {
    this.previousNetworks.delete(nodeId);
  };

  /** Snap a VectorNode's vertices (and handle endpoints) to the active
   *  increment. Diff-based against the prior event's network so we
   *  only quantize what the user actually moved.
   *
   *  Rules:
   *  - Single-vertex networks: pen-tool's first click. Write via
   *    node.x/y (NOT setVectorNetworkAsync, which would force Figma
   *    to early-commit the vector).
   *  - 2+ vertices, no previous snapshot: capture baseline, skip snap.
   *  - 2+ vertices, length mismatch with previous (insert / delete):
   *    capture fresh baseline, skip snap — index-based diff would lie.
   *  - 2+ vertices, same-length previous: per-vertex world diff. Snap
   *    only the single most-moved vertex (the dragged one). Tangents
   *    follow the same single-mover rule. */
  snap = async (node: VectorNode, step: SnapStep): Promise<boolean> => {
    const network = node.vectorNetwork;

    if (DEBUG_SNAP) {
      console.log(`[snap] vector snap entry: id=${node.id} step=${step} vertexCount=${network.vertices.length} nodeXY=${node.x},${node.y}`);
    }

    if (!network.vertices.length) return false;

    const transform = node.absoluteTransform;

    if (network.vertices.length === 1) {
      const changed = this.snapSingleVertex(node, step, transform, network.vertices[0]);
      this.recordPreviousNetwork(node, node.absoluteTransform, network.vertices, network.segments);

      if (DEBUG_SNAP) {
        console.log(`[snap] single-vertex result: changed=${changed} nodeXYAfter=${node.x},${node.y}`);
      }

      return changed;
    }

    const previous = this.previousNetworks.get(node.id);

    if (!previous) {
      this.recordPreviousNetwork(node, transform, network.vertices, network.segments);

      if (DEBUG_SNAP) {
        console.log(`[snap] no previous snapshot, captured baseline`);
      }

      return false;
    }

    if (previous.vertices.length !== network.vertices.length) {
      // Pen-tool append case (length +1): snap ONLY the newly-added
      // vertex (the last index). Previously-placed vertices are left
      // alone even if Figma's bbox re-anchor on this event has
      // shifted their world positions off-grid — touching them would
      // violate the single-mover policy (we only modify what the user
      // just acted on). For a rare middle-insert this still targets
      // the last index (whose previous world was already on-grid from
      // a prior snap → safe no-op). Skipped for delete or multi-add.
      if (network.vertices.length === previous.vertices.length + 1) {
        const newIndex = network.vertices.length - 1;
        const newVertex = network.vertices[newIndex];
        const newVertexWorld = applyTransform(transform, newVertex);
        const snappedWorldX = quantize(newVertexWorld.x, step);
        const snappedWorldY = quantize(newVertexWorld.y, step);
        const localDelta = inverseRotationApply(transform, {
          x: snappedWorldX - newVertexWorld.x,
          y: snappedWorldY - newVertexWorld.y,
        });

        if (DEBUG_SNAP) {
          console.log(
            `[snap] appended-vertex: index=${newIndex} `
            + `world=(${newVertexWorld.x},${newVertexWorld.y}) `
            + `snapped=(${snappedWorldX},${snappedWorldY}) `
            + `localDelta=(${localDelta.x},${localDelta.y})`,
          );
        }

        if (Math.abs(localDelta.x) > SNAP_EPSILON
            || Math.abs(localDelta.y) > SNAP_EPSILON) {
          const nextVertices = network.vertices.map((vertex, index) =>
            index === newIndex
              ? { ...vertex, x: vertex.x + localDelta.x, y: vertex.y + localDelta.y }
              : vertex,
          );

          await node.setVectorNetworkAsync({
            ...network,
            vertices: nextVertices,
          });

          this.recordPreviousNetwork(node, node.absoluteTransform, nextVertices, network.segments);

          return true;
        }
      }

      this.recordPreviousNetwork(node, transform, network.vertices, network.segments);

      if (DEBUG_SNAP) {
        console.log(`[snap] length mismatch (previous=${previous.vertices.length} current=${network.vertices.length}), no append-snap`);
      }

      return false;
    }

    let changed = false;

    const action = this.classifyAction(network, previous, transform);

    const nextVertices = network.vertices.map((vertex, index) => {
      if (action.kind !== 'vertex' || index !== action.vertexIndex) return vertex;

      const vertexWorld = applyTransform(transform, vertex);
      const snappedWorldX = quantize(vertexWorld.x, step);
      const snappedWorldY = quantize(vertexWorld.y, step);
      const localDelta = inverseRotationApply(transform, {
        x: snappedWorldX - vertexWorld.x,
        y: snappedWorldY - vertexWorld.y,
      });

      if (Math.abs(localDelta.x) > SNAP_EPSILON
          || Math.abs(localDelta.y) > SNAP_EPSILON) {
        changed = true;

        return { ...vertex, x: vertex.x + localDelta.x, y: vertex.y + localDelta.y };
      }

      return vertex;
    });

    const nextSegments = network.segments.map((segment, index) => {
      if (action.kind !== 'handle' || index !== action.segmentIndex) return segment;

      let mutated = false;
      let nextTangentStart = segment.tangentStart;
      let nextTangentEnd = segment.tangentEnd;

      if (action.isStart && segment.tangentStart) {
        nextTangentStart = quantizeHandle(
          network.vertices[segment.start], nextVertices[segment.start], segment.tangentStart, transform, step,
        );

        if (nextTangentStart.x !== segment.tangentStart.x || nextTangentStart.y !== segment.tangentStart.y) {
          mutated = true;
        }
      }

      if (!action.isStart && segment.tangentEnd) {
        nextTangentEnd = quantizeHandle(
          network.vertices[segment.end], nextVertices[segment.end], segment.tangentEnd, transform, step,
        );

        if (nextTangentEnd.x !== segment.tangentEnd.x || nextTangentEnd.y !== segment.tangentEnd.y) {
          mutated = true;
        }
      }

      if (mutated) {
        changed = true;

        return { ...segment, tangentStart: nextTangentStart, tangentEnd: nextTangentEnd };
      }

      return segment;
    });

    if (!changed) {
      this.recordPreviousNetwork(node, transform, network.vertices, network.segments);

      return false;
    }

    await node.setVectorNetworkAsync({
      ...network,
      vertices: nextVertices,
      segments: nextSegments,
    });

    this.recordPreviousNetwork(node, node.absoluteTransform, nextVertices, nextSegments);

    return true;
  };

  /** Classify the user's action this event by comparing the largest
   *  vertex world-position delta against the largest tangent-value
   *  delta. Whichever is bigger wins (a real handle drag produces a
   *  large tangent delta and ~zero vertex delta; a real vertex drag
   *  produces a large vertex delta and ~zero tangent delta). When
   *  Figma's post-write bbox jitter shifts an unrelated vertex by
   *  ~1e-3 canvas units during a fast handle drag, the user's much
   *  larger tangent motion still wins — so the actually-dragged
   *  handle gets snapped instead of being misclassified as a vertex
   *  drag and skipped. */
  private classifyAction = (
    network: VectorNetwork,
    previous: PreviousVectorState,
    transform: Transform,
  ): VectorAction => {
    let largestVertexDelta = 0;
    let vertexIndex = -1;

    for (let index = 0; index < network.vertices.length; index += 1) {
      const previousVertex = previous.vertices[index];
      const previousWorld = applyTransform(previous.absoluteTransform, previousVertex);
      const currentWorld = applyTransform(transform, network.vertices[index]);
      const deltaX = currentWorld.x - previousWorld.x;
      const deltaY = currentWorld.y - previousWorld.y;
      const delta = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

      if (delta > largestVertexDelta) {
        largestVertexDelta = delta;
        vertexIndex = index;
      }
    }

    let largestHandleDelta = 0;
    let handleSegment = -1;
    let handleIsStart = true;

    for (let index = 0; index < network.segments.length; index += 1) {
      const segment = network.segments[index];
      const previousSegment = previous.segments[index];

      if (segment.tangentStart && previousSegment?.tangentStart) {
        const deltaX = segment.tangentStart.x - previousSegment.tangentStart.x;
        const deltaY = segment.tangentStart.y - previousSegment.tangentStart.y;
        const delta = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

        if (delta > largestHandleDelta) {
          largestHandleDelta = delta;
          handleSegment = index;
          handleIsStart = true;
        }
      }

      if (segment.tangentEnd && previousSegment?.tangentEnd) {
        const deltaX = segment.tangentEnd.x - previousSegment.tangentEnd.x;
        const deltaY = segment.tangentEnd.y - previousSegment.tangentEnd.y;
        const delta = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

        if (delta > largestHandleDelta) {
          largestHandleDelta = delta;
          handleSegment = index;
          handleIsStart = false;
        }
      }
    }

    if (largestVertexDelta <= VERTEX_MOVE_THRESHOLD
        && largestHandleDelta <= VERTEX_MOVE_THRESHOLD) {
      return { kind: 'none' };
    }

    if (largestHandleDelta > largestVertexDelta) {
      return { kind: 'handle', segmentIndex: handleSegment, isStart: handleIsStart };
    }

    return { kind: 'vertex', vertexIndex };
  };

  /** Pen-tool's first click: writing the network via
   *  `setVectorNetworkAsync` forces Figma to early-commit the vector
   *  (reparents it to the page, dumps it near canvas origin). Instead
   *  we shift node.x / node.y to bring the lone vertex onto the grid
   *  — moving the node preserves vertex local coords AND keeps the
   *  vector inside its transient parent.
   *
   *  Snap math runs in WORLD coords (via absoluteTransform). The
   *  world delta is `inverseRotationApply`'d back to a parent-local
   *  delta so rotated / scaled parent chains land on the world grid
   *  correctly (for an identity transform this is a no-op). */
  private snapSingleVertex = (
    node: VectorNode,
    step: SnapStep,
    transform: Transform,
    vertex: VectorVertex,
  ): boolean => {
    // Figma stores pen-tool-placed vertex coords in a high-precision
    // internal unit where 1 canvas pixel ≈ 100 vertex-storage units,
    // while node.x/y stays in canvas units. Detect this by checking if
    // the vertex's magnitude is wildly larger than the node's bbox
    // (heuristic: > 1000 vertex units, well above any normal canvas
    // value but well below the centi-canvas storage scale for any
    // user-visible click position). Apply /100 when detected.
    const vertexUnitsPerCanvas =
      Math.max(Math.abs(vertex.x), Math.abs(vertex.y)) > 1000 ? 100 : 1;
    const vertexWorld = applyTransform(transform, vertex);
    const vertexCanvas = {
      x: vertexWorld.x / vertexUnitsPerCanvas,
      y: vertexWorld.y / vertexUnitsPerCanvas,
    };
    const snappedCanvasX = quantize(vertexCanvas.x, step);
    const snappedCanvasY = quantize(vertexCanvas.y, step);
    const localDelta = inverseRotationApply(transform, {
      x: snappedCanvasX - vertexCanvas.x,
      y: snappedCanvasY - vertexCanvas.y,
    });
    let changed = false;

    if (DEBUG_SNAP) {
      const parent = node.parent;
      const parentX = parent && 'x' in parent ? parent.x : 'none';
      const parentY = parent && 'y' in parent ? parent.y : 'none';
      console.log(
        `[snap] snapSingleVertex: `
        + `parent=${parent?.id ?? 'none'}(${parent?.name ?? '?'}) parentXY=(${parentX},${parentY}) `
        + `absT=[[${transform[0][0]},${transform[0][1]},${transform[0][2]}],[${transform[1][0]},${transform[1][1]},${transform[1][2]}]] `
        + `vertex=(${vertex.x},${vertex.y}) world=(${vertexWorld.x},${vertexWorld.y}) `
        + `unitScale=${vertexUnitsPerCanvas} vertexCanvas=(${vertexCanvas.x},${vertexCanvas.y}) `
        + `snappedCanvas=(${snappedCanvasX},${snappedCanvasY}) localDelta=(${localDelta.x},${localDelta.y}) `
        + `nodeBefore=(${node.x},${node.y})`,
      );
    }

    if (Math.abs(localDelta.x) > SNAP_EPSILON) {
      node.x = node.x + localDelta.x;
      changed = true;
    }

    if (Math.abs(localDelta.y) > SNAP_EPSILON) {
      node.y = node.y + localDelta.y;
      changed = true;
    }

    if (DEBUG_SNAP) {
      console.log(`[snap] snapSingleVertex wrote: nodeAfter=(${node.x},${node.y}) changed=${changed}`);

      const nodeId = node.id;
      setTimeout(() => {
        figma.getNodeByIdAsync(nodeId).then((latest) => {
          if (!latest || latest.removed) return;

          if (latest.type !== 'VECTOR') return;

          const bbox = latest.absoluteBoundingBox;
          const latestVertex = latest.vectorNetwork.vertices[0];
          const latestParent = latest.parent;
          console.log(
            `[snap] post-commit recheck (id=${nodeId}): `
            + `parent=${latestParent?.id ?? 'none'}(${latestParent?.name ?? '?'}) `
            + `nodeXY=(${latest.x},${latest.y}) `
            + `vertex=(${latestVertex?.x},${latestVertex?.y}) `
            + `absBBox=${JSON.stringify(bbox)} `
            + `absT=${JSON.stringify(latest.absoluteTransform)}`,
          );
        }).catch(() => {});
      }, 100);
    }

    return changed;
  };

  /** Update the cached "last seen" network for a node so the next
   *  diff has a fresh baseline. */
  private recordPreviousNetwork = (
    node: VectorNode,
    transform: Transform,
    vertices: ReadonlyArray<VectorVertex>,
    segments: ReadonlyArray<VectorSegment>,
  ): void => {
    this.previousNetworks.set(node.id, { absoluteTransform: transform, vertices, segments });
  };
}
