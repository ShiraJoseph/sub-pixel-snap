import { beforeEach, describe, it, expect } from 'vitest';

import { DragSnapper } from './DragSnapper';
import { createMockSceneNode, installFigmaStub, resetNodeIds } from '../../utils/figmaFixture';

const setSelection = (nodes: Array<{ id: string }>): void => {
  (globalThis as unknown as { figma: { currentPage: { selection: SceneNode[] } } })
    .figma.currentPage.selection = nodes as unknown as SceneNode[];
};

beforeEach(() => {
  resetNodeIds();
  installFigmaStub();
});

describe('DragSnapper', () => {
  it('snaps to the next stop in the drag direction', () => {
    const snapper = new DragSnapper();
    const node = createMockSceneNode({ x: 10, y: 20, width: 50, height: 30 });
    setSelection([node]);

    snapper.onSelectionChange();
    node.x = 10.4;
    node.y = 20.6;
    const changed = snapper.snapPerAxis(node as unknown as SceneNode, 0.5);

    expect(changed).toBe(true);
    expect(node.x).toBe(10.5);
    expect(node.y).toBe(21);
  });

  it('floors when dragging backward', () => {
    const snapper = new DragSnapper();
    const node = createMockSceneNode({ x: 10, y: 10 });
    setSelection([node]);

    snapper.onSelectionChange();
    node.x = 9.4;
    snapper.snapPerAxis(node as unknown as SceneNode, 0.5);

    expect(node.x).toBe(9);
  });

  it('preserves anchor across additional selectionchange events when the node stays selected', () => {
    const snapper = new DragSnapper();
    const node = createMockSceneNode({ x: 10, y: 10 });
    setSelection([node]);

    snapper.onSelectionChange();
    node.x = 10.4;
    snapper.snapPerAxis(node as unknown as SceneNode, 0.5);

    setSelection([node]);
    snapper.onSelectionChange();
    node.x = 10.7;
    snapper.snapPerAxis(node as unknown as SceneNode, 0.5);

    expect(node.x).toBe(11);
  });

  it('snaps width and height directionally on resize', () => {
    const snapper = new DragSnapper();
    const node = createMockSceneNode({ width: 50, height: 30 });
    setSelection([node]);

    snapper.onSelectionChange();
    node.width = 50.3;
    node.height = 30.7;
    snapper.snapPerAxis(node as unknown as SceneNode, 0.5);

    expect(node.width).toBe(50.5);
    expect(node.height).toBe(31);
  });

  it('returns false when the node has not moved past the snap step', () => {
    const snapper = new DragSnapper();
    const node = createMockSceneNode({ x: 10, y: 10 });
    setSelection([node]);

    snapper.onSelectionChange();
    const changed = snapper.snapPerAxis(node as unknown as SceneNode, 0.5);

    expect(changed).toBe(false);
    expect(node.x).toBe(10);
  });

  it('drops drag state on pruneNode so the next snap starts fresh', () => {
    const snapper = new DragSnapper();
    const node = createMockSceneNode({ x: 5, y: 5 });
    setSelection([node]);

    snapper.onSelectionChange();
    node.x = 5.4;
    snapper.snapPerAxis(node as unknown as SceneNode, 0.5);

    snapper.pruneNode(node.id);
    node.x = 7.4;
    const changed = snapper.snapPerAxis(node as unknown as SceneNode, 0.5);

    expect(changed).toBe(false);
    expect(node.x).toBe(7.4);
  });

  it('reseeds the anchor after a coord-space jump (reparent / paste / undo)', () => {
    const snapper = new DragSnapper();
    const node = createMockSceneNode({ x: 10, y: 10 });
    setSelection([node]);

    snapper.onSelectionChange();
    node.x = 200;
    const changed = snapper.snapPerAxis(node as unknown as SceneNode, 0.5);

    expect(changed).toBe(false);
    expect(node.x).toBe(200);
  });

  it('clamps resize to step minimum (no shrink-to-zero)', () => {
    const snapper = new DragSnapper();
    const node = createMockSceneNode({ width: 1, height: 1 });
    setSelection([node]);

    snapper.onSelectionChange();
    node.width = 0.05;
    snapper.snapPerAxis(node as unknown as SceneNode, 0.5);

    expect(node.width).toBeGreaterThanOrEqual(0.5);
  });
});
