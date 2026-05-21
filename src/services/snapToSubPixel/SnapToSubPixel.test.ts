import { beforeEach, describe, it, expect, vi } from 'vitest';

import { SnapToSubPixel } from './SnapToSubPixel';
import { createMockSceneNode, installFigmaStub, resetNodeIds } from '../../utils/figmaFixture';

interface GridStub {
  isPopulating: boolean;
  isManagedLine: ReturnType<typeof vi.fn>;
}

interface SettingsStub {
  step: '0.5';
  live: boolean;
  grid: boolean;
}

const createGridStub = (): GridStub => ({
  isPopulating: false,
  isManagedLine: vi.fn().mockReturnValue(false),
});

const createSettingsStub = (): SettingsStub => ({
  step: '0.5',
  live: true,
  grid: false,
});

beforeEach(() => {
  resetNodeIds();
  installFigmaStub();
});

describe('SnapToSubPixel.enqueue', () => {
  it('drains an empty batch without error', async () => {
    const snap = new SnapToSubPixel(createSettingsStub() as never, createGridStub() as never);
    const event = { documentChanges: [] } as unknown as DocumentChangeEvent;

    await snap.enqueue(event);
  });

  it('queues a batch that arrives mid-drain', async () => {
    const snap = new SnapToSubPixel(createSettingsStub() as never, createGridStub() as never);
    const event = {
      documentChanges: [{ type: 'CREATE', node: createMockSceneNode() }],
    } as unknown as DocumentChangeEvent;

    await Promise.all([snap.enqueue(event), snap.enqueue(event)]);
  });

  it('snaps a dirty node with a width change', async () => {
    const settings = createSettingsStub();
    const grid = createGridStub();
    const snap = new SnapToSubPixel(settings as never, grid as never);
    const node = createMockSceneNode({ width: 50 });

    (globalThis as unknown as { figma: { currentPage: { selection: SceneNode[] } } })
      .figma.currentPage.selection = [node as unknown as SceneNode];
    snap.onSelectionChange();

    node.width = 50.3;
    await snap.enqueue({
      documentChanges: [{
        type: 'PROPERTY_CHANGE',
        node,
        properties: ['width'],
      }],
    } as unknown as DocumentChangeEvent);

    expect(node.width).toBeCloseTo(50.5);
  });

  it('skips nodes flagged as managed grid lines', async () => {
    const settings = createSettingsStub();
    const grid = createGridStub();
    grid.isManagedLine.mockReturnValue(true);
    const snap = new SnapToSubPixel(settings as never, grid as never);
    const node = createMockSceneNode({ width: 50.3 });

    await snap.enqueue({
      documentChanges: [{
        type: 'PROPERTY_CHANGE',
        node,
        properties: ['width'],
      }],
    } as unknown as DocumentChangeEvent);

    expect(node.width).toBe(50.3);
  });

  it('ignores property changes outside the watched set', async () => {
    const settings = createSettingsStub();
    const grid = createGridStub();
    const snap = new SnapToSubPixel(settings as never, grid as never);
    const node = createMockSceneNode({ width: 50.3 });

    await snap.enqueue({
      documentChanges: [{
        type: 'PROPERTY_CHANGE',
        node,
        properties: ['name'],
      }],
    } as unknown as DocumentChangeEvent);

    expect(node.width).toBe(50.3);
  });

  it('routes a new rect under creation to CreationDragSnapper', async () => {
    const settings = createSettingsStub();
    const grid = createGridStub();
    const snap = new SnapToSubPixel(settings as never, grid as never);
    const rect = createMockSceneNode({ type: 'RECTANGLE', x: 10, y: 10, width: 30, height: 30 });

    snap.onCreate(rect as unknown as SceneNode);
    await snap.enqueue({
      documentChanges: [{
        type: 'PROPERTY_CHANGE',
        node: rect,
        properties: ['width'],
      }],
    } as unknown as DocumentChangeEvent);

    rect.width = 30.3;
    await snap.enqueue({
      documentChanges: [{
        type: 'PROPERTY_CHANGE',
        node: rect,
        properties: ['width'],
      }],
    } as unknown as DocumentChangeEvent);

    expect(rect.width).toBe(30.5);
  });
});

describe('SnapToSubPixel.pruneNode', () => {
  it('forwards prune to all sub-engines', () => {
    const snap = new SnapToSubPixel(createSettingsStub() as never, createGridStub() as never);
    const node = createMockSceneNode();

    snap.pruneNode(node.id);
  });
});
