import { beforeEach, describe, it, expect, vi } from 'vitest';

import {
  detectAndEjectStrays,
  integerSnapFrame,
  wasManagedFrameDeleted,
} from './gridGuards';
import { createMockSceneNode, installFigmaStub, resetNodeIds } from '../../utils/figmaFixture';

interface MockFrame {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  resize: (width: number, height: number) => void;
}

const createMockFrame = (overrides: Partial<MockFrame> = {}): MockFrame => {
  const base: MockFrame = {
    id: 'grid-frame',
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    resize(width: number, height: number) {
      base.width = width;
      base.height = height;
    },
  };

  return Object.assign(base, overrides);
};

interface GridStub {
  findFrame: () => MockFrame | null;
  isManagedLine: (nodeId: string) => boolean;
  scheduleResizeRepopulate: ReturnType<typeof vi.fn>;
}

const createGridStub = (frame: MockFrame | null): GridStub => ({
  findFrame: () => frame,
  isManagedLine: () => false,
  scheduleResizeRepopulate: vi.fn(),
});

const settingsStub = { grid: true, live: true, step: '0.5' as const, load: vi.fn(), save: vi.fn() };

beforeEach(() => {
  resetNodeIds();
  installFigmaStub();
});

describe('wasManagedFrameDeleted', () => {
  it('returns true when a DELETE arrived and no frame is findable', () => {
    const grid = createGridStub(null);
    const event = { documentChanges: [{ type: 'DELETE' as const }] } as DocumentChangeEvent;

    expect(wasManagedFrameDeleted(grid as never, event)).toBe(true);
  });

  it('returns false when DELETE arrived but the frame still exists', () => {
    const grid = createGridStub(createMockFrame());
    const event = { documentChanges: [{ type: 'DELETE' as const }] } as DocumentChangeEvent;

    expect(wasManagedFrameDeleted(grid as never, event)).toBe(false);
  });

  it('returns false when no DELETE arrived', () => {
    const grid = createGridStub(null);
    const event = { documentChanges: [{ type: 'CREATE' as const }] } as DocumentChangeEvent;

    expect(wasManagedFrameDeleted(grid as never, event)).toBe(false);
  });
});

describe('detectAndEjectStrays', () => {
  it('reparents a node Figma dropped inside the managed frame to the page', () => {
    const frame = createMockFrame();
    const stray = createMockSceneNode({ x: 5, y: 5, parent: { id: frame.id } });
    Object.defineProperty(stray, 'absoluteBoundingBox', {
      value: { x: 5, y: 5, width: 100, height: 100 },
      configurable: true,
    });
    const grid = createGridStub(frame);
    const figma = (globalThis as unknown as { figma: { currentPage: { appendChild: ReturnType<typeof vi.fn> } } }).figma;
    const onEjected = vi.fn();

    const event = {
      documentChanges: [{ type: 'CREATE', node: stray }],
    } as unknown as DocumentChangeEvent;

    detectAndEjectStrays(grid as never, event, onEjected);

    expect(figma.currentPage.appendChild).toHaveBeenCalledWith(stray);
    expect(onEjected).toHaveBeenCalledWith(stray.id);
  });

  it('ignores nodes that already live outside the frame', () => {
    const frame = createMockFrame();
    const sibling = createMockSceneNode({ parent: { id: 'page' } });
    const grid = createGridStub(frame);
    const onEjected = vi.fn();

    const event = {
      documentChanges: [{ type: 'CREATE', node: sibling }],
    } as unknown as DocumentChangeEvent;

    detectAndEjectStrays(grid as never, event, onEjected);

    expect(onEjected).not.toHaveBeenCalled();
  });

  it('no-ops when no managed frame is present', () => {
    const stray = createMockSceneNode();
    const grid = createGridStub(null);
    const onEjected = vi.fn();

    const event = {
      documentChanges: [{ type: 'CREATE', node: stray }],
    } as unknown as DocumentChangeEvent;

    detectAndEjectStrays(grid as never, event, onEjected);

    expect(onEjected).not.toHaveBeenCalled();
  });
});

describe('integerSnapFrame', () => {
  it('rounds frame geometry when an x change arrives', async () => {
    const frame = createMockFrame({ x: 12.7, y: 5, width: 100, height: 50 });
    const grid = createGridStub(frame);
    const event = {
      documentChanges: [{
        type: 'PROPERTY_CHANGE',
        node: { id: frame.id },
        properties: ['x'],
      }],
    } as unknown as DocumentChangeEvent;

    await integerSnapFrame(grid as never, event, settingsStub as never);

    expect(frame.x).toBe(13);
  });

  it('floors frame size at MIN_FRAME_DIMENSION', async () => {
    const frame = createMockFrame({ x: 0, y: 0, width: 0.4, height: 0.4 });
    const grid = createGridStub(frame);
    const event = {
      documentChanges: [{
        type: 'PROPERTY_CHANGE',
        node: { id: frame.id },
        properties: ['width'],
      }],
    } as unknown as DocumentChangeEvent;

    await integerSnapFrame(grid as never, event, settingsStub as never);

    expect(frame.width).toBe(1);
  });

  it('schedules a repopulate when a size change landed', async () => {
    const frame = createMockFrame({ x: 0, y: 0, width: 99.6, height: 50 });
    const grid = createGridStub(frame);
    const event = {
      documentChanges: [{
        type: 'PROPERTY_CHANGE',
        node: { id: frame.id },
        properties: ['width'],
      }],
    } as unknown as DocumentChangeEvent;

    await integerSnapFrame(grid as never, event, settingsStub as never);

    expect(grid.scheduleResizeRepopulate).toHaveBeenCalled();
  });

  it('does nothing when the property change is unrelated to geometry', async () => {
    const frame = createMockFrame({ x: 12.7 });
    const grid = createGridStub(frame);
    const event = {
      documentChanges: [{
        type: 'PROPERTY_CHANGE',
        node: { id: frame.id },
        properties: ['name'],
      }],
    } as unknown as DocumentChangeEvent;

    await integerSnapFrame(grid as never, event, settingsStub as never);

    expect(frame.x).toBe(12.7);
  });
});
