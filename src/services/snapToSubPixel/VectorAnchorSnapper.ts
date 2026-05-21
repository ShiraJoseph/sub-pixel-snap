import { SNAP_EPSILON, VERTEX_MOVE_THRESHOLD } from '../../constants/snap';
import type { SnapStep } from '../../types';
import { quantize } from '../../utils/snap';
import { applyTransform } from '../../utils/transform';
import { inverseRotationApply, quantizeHandle } from './snapMath';

/**
 * What the user did in this vector-network event. Largest tangent
 * delta vs largest vertex delta; whichever is bigger wins.
 */
type VectorAction =
  | { kind: 'vertex'; vertexIndex: number }
  | { kind: 'handle'; segmentIndex: number; isStart: boolean }
  | { kind: 'none' };

/**
 * Snapshot of a VECTOR node's geometry at the end of the previous
 * event. `absoluteTransform` walks the full parent chain so quantize
 * lands on the document grid rather than a parent's grid.
 */
interface PreviousVectorState {
  absoluteTransform: Transform;
  vertices: ReadonlyArray<VectorVertex>;
  segments: ReadonlyArray<VectorSegment>;
}

/**
 * Diff-based snap for VECTOR nodes during pen-tool authoring and
 * anchor / handle drags. Compares the current network against the
 * previous-event snapshot in world space and snaps only the single
 * vertex (or handle) the user actively dragged.
 */
export class VectorAnchorSnapper {
  private previousNetworks = new Map<string, PreviousVectorState>();

  /**
   * Eject reparent flips x/y between frame-local and world coords;
   * a stale snapshot's transform would no longer match the parent.
   */
  onNodeEjected = (nodeId: string): void => {
    this.previousNetworks.delete(nodeId);
  };

  pruneNode = (nodeId: string): void => {
    this.previousNetworks.delete(nodeId);
  };

  /**
   * Snap a VectorNode's vertices and handle endpoints.
   * - Single-vertex networks (pen-tool first click): shift node.x/y
   * rather than `setVectorNetworkAsync`, which would force Figma
   * to early-commit the vector.
   * - 2+ vertices, no previous snapshot or length mismatch: record
   * baseline, skip; index-based diff would lie.
   * - 2+ vertices, length +1 (append): snap only the new vertex.
   * - 2+ vertices, same length: per-vertex world diff; snap the
   * most-moved vertex (or handle) only.
   */
  snap = async (node: VectorNode, step: SnapStep): Promise<boolean> => {
    const network = node.vectorNetwork;

    if (!network.vertices.length) return false;

    const transform = node.absoluteTransform;

    if (network.vertices.length === 1) {
      const changed = this.snapSingleVertex(node, step, transform, network.vertices[0]);
      this.recordPreviousNetwork(node, node.absoluteTransform, network.vertices, network.segments);

      return changed;
    }

    const previous = this.previousNetworks.get(node.id);

    if (!previous) {
      this.recordPreviousNetwork(node, transform, network.vertices, network.segments);

      return false;
    }

    if (previous.vertices.length !== network.vertices.length) {
      // Append case (length +1): snap only the newly-added vertex.
      // Previously-placed vertices stay put even if Figma's bbox
      // re-anchor shifted their world positions; single-mover policy.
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

  /**
   * Compare largest vertex world-delta vs largest tangent delta.
   * A real handle drag has a large tangent delta and ~zero vertex
   * delta; a real vertex drag has the opposite.
   */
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

  /**
   * Pen-tool first click. `setVectorNetworkAsync` would early-commit
   * the vector; shifting node.x/y instead keeps vertex local coords
   * intact and the vector inside its transient parent.
   */
  private snapSingleVertex = (
    node: VectorNode,
    step: SnapStep,
    transform: Transform,
    vertex: VectorVertex,
  ): boolean => {
    // Figma stores pen-tool-placed vertex coords in a high-precision
    // internal unit (~100 vertex-storage units per canvas pixel) while
    // node.x/y stays in canvas units. Heuristic: vertex magnitude
    // above 1000 vertex units means storage space; divide by 100.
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

    if (Math.abs(localDelta.x) > SNAP_EPSILON) {
      node.x = node.x + localDelta.x;
      changed = true;
    }

    if (Math.abs(localDelta.y) > SNAP_EPSILON) {
      node.y = node.y + localDelta.y;
      changed = true;
    }

    return changed;
  };

  private recordPreviousNetwork = (
    node: VectorNode,
    transform: Transform,
    vertices: ReadonlyArray<VectorVertex>,
    segments: ReadonlyArray<VectorSegment>,
  ): void => {
    this.previousNetworks.set(node.id, { absoluteTransform: transform, vertices, segments });
  };
}
