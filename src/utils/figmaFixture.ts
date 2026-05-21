import { vi } from 'vitest';

/**
 * Minimal Figma globals for state-machine tests. Replace the global
 * `figma` and the `Transform` type before each test that needs them.
 */

export interface MockSceneNode {
  id: string;
  type: SceneNode['type'];
  removed: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  parent: { id: string } | null;
  resize: (width: number, height: number) => void;
}

let nodeIdCounter = 0;

export const resetNodeIds = (): void => {
  nodeIdCounter = 0;
};

const nextNodeId = (): string => {
  nodeIdCounter += 1;

  return `node-${nodeIdCounter}`;
};

export const createMockSceneNode = (overrides: Partial<MockSceneNode> = {}): MockSceneNode => {
  const base: MockSceneNode = {
    id: overrides.id ?? nextNodeId(),
    type: overrides.type ?? 'RECTANGLE',
    removed: false,
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    parent: null,
    resize(width: number, height: number) {
      base.width = width;
      base.height = height;
    },
  };

  return Object.assign(base, overrides);
};

export interface MockLineNode extends MockSceneNode {
  rotation: number;
}

export const createMockLineNode = (overrides: Partial<MockLineNode> = {}): MockLineNode => {
  const base = createMockSceneNode({ type: 'LINE', height: 0, ...overrides }) as MockLineNode;
  base.rotation = overrides.rotation ?? 0;

  return base;
};

interface FigmaStub {
  currentPage: {
    selection: SceneNode[];
    children: SceneNode[];
    appendChild: ReturnType<typeof vi.fn>;
  };
  notify: ReturnType<typeof vi.fn>;
  viewport: { zoom: number; bounds: { x: number; y: number; width: number; height: number } };
  clientStorage: {
    getAsync: ReturnType<typeof vi.fn>;
    setAsync: ReturnType<typeof vi.fn>;
  };
}

export const installFigmaStub = (overrides: Partial<FigmaStub> = {}): FigmaStub => {
  const stub: FigmaStub = {
    currentPage: {
      selection: [],
      children: [],
      appendChild: vi.fn(),
    },
    notify: vi.fn(),
    viewport: { zoom: 1, bounds: { x: 0, y: 0, width: 1000, height: 800 } },
    clientStorage: {
      getAsync: vi.fn().mockResolvedValue(undefined),
      setAsync: vi.fn().mockResolvedValue(undefined),
    },
    ...overrides,
  };

  (globalThis as unknown as { figma: FigmaStub }).figma = stub;

  return stub;
};
