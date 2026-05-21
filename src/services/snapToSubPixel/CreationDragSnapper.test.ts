import { beforeEach, describe, it, expect } from 'vitest';

import { CreationDragSnapper } from './CreationDragSnapper';
import { createMockLineNode, createMockSceneNode, installFigmaStub, resetNodeIds } from '../../utils/figmaFixture';

interface GridStub {
  isManagedLine: (nodeId: string) => boolean;
}

const stubGrid: GridStub = {
  isManagedLine: () => false,
};

beforeEach(() => {
  resetNodeIds();
  installFigmaStub();
});

describe('CreationDragSnapper.onCreate', () => {
  it('tracks supported shape types', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const rect = createMockSceneNode({ type: 'RECTANGLE' });

    snapper.onCreate(rect as unknown as SceneNode);

    expect(snapper.isCreating(rect.id)).toBe(true);
  });

  it('ignores unsupported shape types', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const text = createMockSceneNode({ type: 'TEXT' });

    snapper.onCreate(text as unknown as SceneNode);

    expect(snapper.isCreating(text.id)).toBe(false);
  });

  it('ignores managed grid lines', () => {
    const grid: GridStub = { isManagedLine: () => true };
    const snapper = new CreationDragSnapper(grid as never);
    const line = createMockSceneNode({ type: 'VECTOR' });

    snapper.onCreate(line as unknown as SceneNode);

    expect(snapper.isCreating(line.id)).toBe(false);
  });
});

describe('CreationDragSnapper.bboxStillAtClick', () => {
  it('returns true while the node is still a candidate', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const rect = createMockSceneNode({ type: 'RECTANGLE' });

    snapper.onCreate(rect as unknown as SceneNode);

    expect(snapper.bboxStillAtClick(rect as unknown as SceneNode)).toBe(true);
  });

  it('returns true while the bbox touches the original click corner', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const rect = createMockSceneNode({ type: 'RECTANGLE', x: 10, y: 20, width: 50, height: 30 });

    snapper.onCreate(rect as unknown as SceneNode);
    snapper.snap(rect as unknown as SceneNode, 0.5);

    expect(snapper.bboxStillAtClick(rect as unknown as SceneNode)).toBe(true);
  });

  it('returns false after the bbox detaches from the click corner', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const rect = createMockSceneNode({ type: 'RECTANGLE', x: 10, y: 20, width: 50, height: 30 });

    snapper.onCreate(rect as unknown as SceneNode);
    snapper.snap(rect as unknown as SceneNode, 0.5);

    rect.x += 100;
    rect.y += 100;

    expect(snapper.bboxStillAtClick(rect as unknown as SceneNode)).toBe(false);
  });

  it('returns false for an unknown node', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const rect = createMockSceneNode({ type: 'RECTANGLE' });

    expect(snapper.bboxStillAtClick(rect as unknown as SceneNode)).toBe(false);
  });
});

describe('CreationDragSnapper.snap', () => {
  it('seeds state on first call without writing', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const rect = createMockSceneNode({ type: 'RECTANGLE', x: 10.3, y: 20.7, width: 30, height: 40 });

    snapper.onCreate(rect as unknown as SceneNode);
    const changed = snapper.snap(rect as unknown as SceneNode, 0.5);

    expect(changed).toBe(false);
    expect(rect.x).toBe(10.3);
    expect(rect.y).toBe(20.7);
  });

  it('resizes the bbox so the mouse corner lands on the grid (forward drag)', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const rect = createMockSceneNode({ type: 'RECTANGLE', x: 10, y: 20, width: 30, height: 40 });

    snapper.onCreate(rect as unknown as SceneNode);
    snapper.snap(rect as unknown as SceneNode, 0.5);

    rect.width = 30.3;
    rect.height = 40.4;
    snapper.snap(rect as unknown as SceneNode, 0.5);

    expect(rect.width).toBe(30.5);
    expect(rect.height).toBe(40.5);
  });

  it('writes node.x on backward drag so both edges land on grid', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const rect = createMockSceneNode({ type: 'RECTANGLE', x: 10, y: 10, width: 30, height: 30 });

    snapper.onCreate(rect as unknown as SceneNode);
    snapper.snap(rect as unknown as SceneNode, 0.5);

    rect.x = 9.7;
    rect.width = 30.3;
    snapper.snap(rect as unknown as SceneNode, 0.5);

    expect(rect.x).toBe(9.5);
  });

  it('reseeds state when the node coord-space jumps (reparent / undo)', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const rect = createMockSceneNode({ type: 'RECTANGLE', x: 10, y: 10, width: 30, height: 30 });

    snapper.onCreate(rect as unknown as SceneNode);
    snapper.snap(rect as unknown as SceneNode, 0.5);

    rect.x = 500;
    rect.y = 500;
    const changed = snapper.snap(rect as unknown as SceneNode, 0.5);

    expect(changed).toBe(false);
  });

  it('snaps a LINE endpoint and back-solves width plus rotation', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const line = createMockLineNode({ x: 0, y: 0, width: 10.3, height: 0, rotation: 0 });

    snapper.onCreate(line as unknown as SceneNode);
    snapper.snap(line as unknown as SceneNode, 0.5);

    expect(line.width).toBe(10.5);
  });

  it('skips LINE snap when the endpoint would collapse onto the start', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const line = createMockLineNode({ x: 0, y: 0, width: 0.1, rotation: 0 });
    const beforeWidth = line.width;

    snapper.onCreate(line as unknown as SceneNode);
    snapper.snap(line as unknown as SceneNode, 0.5);

    expect(line.width).toBe(beforeWidth);
  });
});

describe('CreationDragSnapper.pruneNode', () => {
  it('clears candidate and state for a node', () => {
    const snapper = new CreationDragSnapper(stubGrid as never);
    const rect = createMockSceneNode({ type: 'RECTANGLE' });

    snapper.onCreate(rect as unknown as SceneNode);
    snapper.snap(rect as unknown as SceneNode, 0.5);
    snapper.pruneNode(rect.id);

    expect(snapper.isCreating(rect.id)).toBe(false);
  });
});
