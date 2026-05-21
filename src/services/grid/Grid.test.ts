import { beforeEach, describe, it, expect, vi } from 'vitest';

import { Grid } from './Grid';
import { installFigmaStub } from '../../utils/figmaFixture';

interface MockFrame {
  type: 'FRAME';
  name: string;
  id: string;
  remove: ReturnType<typeof vi.fn>;
}

interface SettingsStub {
  step: '0.5';
  live: boolean;
  grid: boolean;
}

const createSettingsStub = (gridOn: boolean): SettingsStub => ({
  step: '0.5',
  live: true,
  grid: gridOn,
});

const createMockFrame = (name: string): MockFrame => ({
  type: 'FRAME',
  name,
  id: `frame-${name}`,
  remove: vi.fn(),
});

beforeEach(() => {
  installFigmaStub();
});

describe('Grid.findFrame', () => {
  it('returns null when no managed frame exists', () => {
    const grid = new Grid(createSettingsStub(false) as never);

    expect(grid.findFrame()).toBeNull();
  });

  it('finds the managed frame by sentinel name', () => {
    const frame = createMockFrame('◇ Sub-Pixel Grid');
    const figma = (globalThis as unknown as {
      figma: { currentPage: { children: unknown[] } };
    }).figma;
    figma.currentPage.children = [frame];
    const grid = new Grid(createSettingsStub(true) as never);

    expect(grid.findFrame()).toBe(frame);
  });

  it('skips frames with a different name', () => {
    const otherFrame = createMockFrame('Some Other Frame');
    const figma = (globalThis as unknown as {
      figma: { currentPage: { children: unknown[] } };
    }).figma;
    figma.currentPage.children = [otherFrame];
    const grid = new Grid(createSettingsStub(true) as never);

    expect(grid.findFrame()).toBeNull();
  });
});

describe('Grid.clear', () => {
  it('is a no-op when no frame exists', () => {
    const grid = new Grid(createSettingsStub(false) as never);

    expect(() => grid.clear()).not.toThrow();
  });

  it('removes the managed frame and clears tracked line IDs', () => {
    const frame = createMockFrame('◇ Sub-Pixel Grid');
    const figma = (globalThis as unknown as {
      figma: { currentPage: { children: unknown[] } };
    }).figma;
    figma.currentPage.children = [frame];
    const grid = new Grid(createSettingsStub(true) as never);

    grid.clear();

    expect(frame.remove).toHaveBeenCalled();
    expect(grid.isManagedLine('any-id')).toBe(false);
  });
});

describe('Grid.isManagedLine', () => {
  it('returns false for an unknown id', () => {
    const grid = new Grid(createSettingsStub(false) as never);

    expect(grid.isManagedLine('unknown')).toBe(false);
  });
});

describe('Grid.onClose', () => {
  it('clears the frame when grid is on', () => {
    const frame = createMockFrame('◇ Sub-Pixel Grid');
    const figma = (globalThis as unknown as {
      figma: { currentPage: { children: unknown[] } };
    }).figma;
    figma.currentPage.children = [frame];
    const grid = new Grid(createSettingsStub(true) as never);

    grid.onClose();

    expect(frame.remove).toHaveBeenCalled();
  });

  it('does not touch the frame when grid is off', () => {
    const frame = createMockFrame('◇ Sub-Pixel Grid');
    const figma = (globalThis as unknown as {
      figma: { currentPage: { children: unknown[] } };
    }).figma;
    figma.currentPage.children = [frame];
    const grid = new Grid(createSettingsStub(false) as never);

    grid.onClose();

    expect(frame.remove).not.toHaveBeenCalled();
  });
});
