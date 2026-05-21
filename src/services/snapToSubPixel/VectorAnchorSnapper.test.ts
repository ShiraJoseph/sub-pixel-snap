import { beforeEach, describe, it, expect, vi } from 'vitest';

import { VectorAnchorSnapper } from './VectorAnchorSnapper';
import { installFigmaStub, resetNodeIds } from '../../utils/figmaFixture';

const IDENTITY_TRANSFORM: Transform = [[1, 0, 0], [0, 1, 0]];

interface MockVectorNode {
  id: string;
  type: 'VECTOR';
  removed: boolean;
  x: number;
  y: number;
  absoluteTransform: Transform;
  vectorNetwork: VectorNetwork;
  setVectorNetworkAsync: (network: VectorNetwork) => Promise<void>;
}

const createVectorNode = (overrides: {
  id?: string;
  x?: number;
  y?: number;
  transform?: Transform;
  vertices: VectorVertex[];
  segments?: VectorSegment[];
}): MockVectorNode => {
  const node: MockVectorNode = {
    id: overrides.id ?? 'vector-1',
    type: 'VECTOR',
    removed: false,
    x: overrides.x ?? 0,
    y: overrides.y ?? 0,
    absoluteTransform: overrides.transform ?? IDENTITY_TRANSFORM,
    vectorNetwork: {
      vertices: overrides.vertices,
      segments: overrides.segments ?? [],
      regions: [],
    },
    async setVectorNetworkAsync(network: VectorNetwork) {
      node.vectorNetwork = network;
    },
  };

  vi.spyOn(node, 'setVectorNetworkAsync');

  return node;
};

beforeEach(() => {
  resetNodeIds();
  installFigmaStub();
});

describe('VectorAnchorSnapper.snap', () => {
  it('returns false for an empty vector network', async () => {
    const snapper = new VectorAnchorSnapper();
    const node = createVectorNode({ vertices: [] });
    const changed = await snapper.snap(node as unknown as VectorNode, '0.5');

    expect(changed).toBe(false);
  });

  it('snaps the lone vertex of a pen-tool first click by shifting node.x/y', async () => {
    const snapper = new VectorAnchorSnapper();
    const node = createVectorNode({
      x: 10.3,
      y: 20.7,
      transform: [[1, 0, 10.3], [0, 1, 20.7]],
      vertices: [{ x: 0, y: 0 }],
    });

    const changed = await snapper.snap(node as unknown as VectorNode, '0.5');

    expect(changed).toBe(true);
    expect(node.x).toBe(10.5);
    expect(node.y).toBe(20.5);
  });

  it('does not write when the single vertex is already on the grid', async () => {
    const snapper = new VectorAnchorSnapper();
    const node = createVectorNode({
      x: 10,
      y: 20,
      transform: [[1, 0, 10], [0, 1, 20]],
      vertices: [{ x: 0, y: 0 }],
    });

    const changed = await snapper.snap(node as unknown as VectorNode, '0.5');

    expect(changed).toBe(false);
    expect(node.x).toBe(10);
  });

  it('captures a baseline and skips snap on first multi-vertex call', async () => {
    const snapper = new VectorAnchorSnapper();
    const node = createVectorNode({
      vertices: [{ x: 0, y: 0 }, { x: 10.3, y: 0 }],
      segments: [{ start: 0, end: 1 }],
    });

    const changed = await snapper.snap(node as unknown as VectorNode, '0.5');

    expect(changed).toBe(false);
    expect(node.setVectorNetworkAsync).not.toHaveBeenCalled();
  });

  it('snaps the newly-added vertex when the network grows by one', async () => {
    const snapper = new VectorAnchorSnapper();
    const node = createVectorNode({
      vertices: [{ x: 0, y: 0 }],
    });

    await snapper.snap(node as unknown as VectorNode, '0.5');
    node.vectorNetwork = {
      vertices: [{ x: 0, y: 0 }, { x: 10.3, y: 20.7 }],
      segments: [{ start: 0, end: 1 }],
      regions: [],
    };

    const changed = await snapper.snap(node as unknown as VectorNode, '0.5');

    expect(changed).toBe(true);
    expect(node.setVectorNetworkAsync).toHaveBeenCalled();
    const lastVertex = node.vectorNetwork.vertices[1];
    expect(lastVertex.x).toBe(10.5);
    expect(lastVertex.y).toBe(20.5);
  });

  it('snaps a moved vertex when the user drags an existing anchor', async () => {
    const snapper = new VectorAnchorSnapper();
    const node = createVectorNode({
      vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }],
      segments: [{ start: 0, end: 1 }],
    });

    await snapper.snap(node as unknown as VectorNode, '0.5');
    node.vectorNetwork = {
      vertices: [{ x: 0, y: 0 }, { x: 10.3, y: 0.7 }],
      segments: [{ start: 0, end: 1 }],
      regions: [],
    };

    const changed = await snapper.snap(node as unknown as VectorNode, '0.5');

    expect(changed).toBe(true);
    const movedVertex = node.vectorNetwork.vertices[1];
    expect(movedVertex.x).toBe(10.5);
    expect(movedVertex.y).toBe(0.5);
  });

  it('drops state on pruneNode so the next call captures a fresh baseline', async () => {
    const snapper = new VectorAnchorSnapper();
    const node = createVectorNode({
      vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }],
      segments: [{ start: 0, end: 1 }],
    });

    await snapper.snap(node as unknown as VectorNode, '0.5');
    snapper.pruneNode(node.id);

    node.vectorNetwork = {
      vertices: [{ x: 0, y: 0 }, { x: 10.3, y: 0 }],
      segments: [{ start: 0, end: 1 }],
      regions: [],
    };
    const changed = await snapper.snap(node as unknown as VectorNode, '0.5');

    expect(changed).toBe(false);
  });
});
