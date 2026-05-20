import type { Settings } from '../Settings';
import { computeGridLOD, getZoomTier } from '../../utils';

/** Sentinel name for the auto-managed grid frame. The plugin finds and
 *  removes any frame with this name on toggle-off, recenter, and plugin
 *  close. The diamond glyph keeps it visually distinct in the layers
 *  panel. */
const GRID_FRAME_NAME = '◇ Sub-Pixel Grid';

const COLOR_RED = { r: 0.94, g: 0.27, b: 0.27 } satisfies RGB;
const COLOR_SUBPIXEL = { r: 0.55, g: 0.58, b: 0.66 } satisfies RGB;
const OPACITY_INTEGER = 0.72;
const OPACITY_SUBPIXEL = 0.32;
const OPACITY_FRAME_BORDER = 0.55;
const MAX_LINES = 3000;

/** Fraction of the viewport the initial grid stencil occupies. Leaves
 *  a small inset on each side so the red frame border is visible. */
const VIEWPORT_FILL_RATIO = 0.95;

/** Smallest meaningful integer-position delta for the line-coloring
 *  pass: positions within this tolerance of an integer get the "integer
 *  marker" red treatment; everything else gets the subpixel gray. */
const INTEGER_POSITION_EPSILON = 1e-9;

/** Floor for the managed frame's width and height after rounding, so
 *  the frame can never resize to zero. */
const MIN_FRAME_DIMENSION = 1;

/** Idle window before a frame-resize triggers a debounced repopulate. */
const RESIZE_REPOPULATE_DEBOUNCE_MS = 250;

interface PopulateOptions {
  /** Force the frame to recenter on the current viewport even if an
   *  existing frame's position should otherwise be preserved. */
  forceRecenter?: boolean;
  /** Clear `figma.currentPage.selection` after placing the frame so
   *  the pen tool (and other drawing tools) don't auto-nest new shapes
   *  inside the just-placed grid frame. Only enabled when the user
   *  explicitly toggles the grid on or hits Recenter — routine
   *  zoom-tier repopulates must NOT clobber a mid-drag selection. */
  clearSelection?: boolean;
}

/**
 * Manages the lifecycle of the on-canvas grid stencil: a draggable
 * frame with thin vector lines marking integer + sub-pixel canvas
 * positions, used as a visual reference while drawing at
 * fractional-pixel steps.
 *
 * Owns `findFrame` / `populate` / `clear` / `onClose` / line creation.
 * The eject-strays and integer-snap-frame guards that defend the
 * stencil's coexistence with user content live in `gridGuards.ts` —
 * they read from this class via `findFrame`, `isManagedLine`, and
 * `scheduleResizeRepopulate`.
 */
export class Grid {
  /** Set to true on figma.close so in-flight populate work can abort
   *  cleanly instead of leaving orphan vectors after shutdown. */
  private isClosing = false;

  /** True while `populate` is creating + appending lines. Held across
   *  awaits so it gates the entire frame-creation window. The host
   *  skips live-snap during this time to avoid feeding our own line
   *  creates back into the snap pipeline. */
  isPopulating = false;

  /** Vectors created by `createLine` that haven't been parented to the
   *  managed frame yet. createVector auto-parents to the page, so
   *  until appendChild moves them in they're orphans. The close
   *  handler sweeps this synchronously to prevent leaks. */
  private inFlightLines = new Set<VectorNode>();

  /** IDs of every grid line currently in the managed frame. The host's
   *  live-snap consults this so it doesn't try to snap our own lines.
   *  Cleared in `clear` and rebuilt on each `populate`. */
  private managedLineIds = new Set<string>();

  /** Zoom tier the last populate ran at. Initialized to -1 so the first
   *  poll after grid-on doesn't immediately fire a redundant repopulate.
   *  The host's zoom poller compares `getZoomTier(figma.viewport.zoom)`
   *  against this and only repopulates when the tier changes. */
  lastPopulatedTier = -1;

  /** Pending repopulate timer for resize debounce. */
  private resizeRepopulateTimer: ReturnType<typeof setTimeout> | null = null;

  /** When `populate` is called while another populate is in flight,
   *  the latest requested options are recorded here. The in-flight
   *  populate picks this up after it finishes and runs again so the
   *  user's most recent set-step / recenter still takes effect. */
  private pendingPopulateOptions: PopulateOptions | null = null;

  constructor(
    private settings: Settings,
  ) {}

  /** Walk the current page's top-level children for an existing
   *  managed frame. Used by clear and populate so each operation
   *  starts from a known state. */
  findFrame = (): FrameNode | null => {
    for (const child of figma.currentPage.children) {
      if (child.type === 'FRAME' && child.name === GRID_FRAME_NAME) {
        return child;
      }
    }

    return null;
  };

  /** True if the given node is one of our managed grid lines. Host's
   *  live-snap uses this to skip snapping our own content. */
  isManagedLine = (nodeId: string): boolean => this.managedLineIds.has(nodeId);

  /** Build (or rebuild) the managed grid frame: a draggable, finite
   *  stencil that shows the active sub-pixel grid only inside its
   *  bounds. If a frame already exists, position and size are
   *  preserved unless `forceRecenter` is set. Concurrent calls coalesce:
   *  the latest options are stored in `pendingPopulateOptions` and
   *  picked up after the in-flight populate completes. */
  populate = async (options: PopulateOptions = {}): Promise<number> => {
    if (this.isPopulating) {
      this.pendingPopulateOptions = options;

      return 0;
    }

    this.isPopulating = true;
    try {
      let placed = await this.populateInner(options);

      while (this.pendingPopulateOptions) {
        const pending = this.pendingPopulateOptions;
        this.pendingPopulateOptions = null;
        placed = await this.populateInner(pending);
      }

      return placed;
    } finally {
      this.isPopulating = false;
    }
  };

  /** Remove any managed frame from the current page. Idempotent. */
  clear = (): void => {
    const existing = this.findFrame();

    if (existing) {
      existing.remove();
    }

    this.managedLineIds.clear();
  };

  /** figma.close handler. Sweeps in-flight orphan lines, clears any
   *  pending resize-debounce timer, and tears down the frame so closing
   *  mid-populate doesn't leave debris. */
  onClose = (): void => {
    this.isClosing = true;

    if (this.resizeRepopulateTimer !== null) {
      clearTimeout(this.resizeRepopulateTimer);
      this.resizeRepopulateTimer = null;
    }

    for (const line of this.inFlightLines) {
      if (!line.removed) {
        line.remove();
      }
    }

    this.inFlightLines.clear();

    if (this.settings.grid) {
      this.clear();
    }
  };

  /** Trigger a debounced repopulate after a frame resize so the line
   *  layout follows the new bounds. Called by
   *  `gridGuards.integerSnapFrame`. */
  scheduleResizeRepopulate = (): void => {
    if (this.resizeRepopulateTimer !== null) {
      clearTimeout(this.resizeRepopulateTimer);
    }

    this.resizeRepopulateTimer = setTimeout(() => {
      this.resizeRepopulateTimer = null;

      if (this.settings.grid && !this.isClosing) {
        void this.populate();
      }
    }, RESIZE_REPOPULATE_DEBOUNCE_MS);
  };

  private createLine = async (args: {
    axis: 'X' | 'Y';
    position: number;
    spanStart: number;
    spanLength: number;
    color: RGB;
    opacity: number;
    strokeWeight: number;
  }): Promise<VectorNode> => {
    const vector = figma.createVector();
    this.inFlightLines.add(vector);
    vector.strokes = [{ type: 'SOLID', color: args.color, opacity: args.opacity }];
    vector.strokeWeight = args.strokeWeight;
    vector.fills = [];
    const start = args.axis === 'X'
      ? { x: args.position, y: args.spanStart }
      : { x: args.spanStart, y: args.position };
    const end = args.axis === 'X'
      ? { x: args.position, y: args.spanStart + args.spanLength }
      : { x: args.spanStart + args.spanLength, y: args.position };
    await vector.setVectorNetworkAsync({
      vertices: [
        { x: start.x, y: start.y },
        { x: end.x, y: end.y },
      ],
      segments: [{ start: 0, end: 1 }],
      regions: [],
    });
    vector.locked = true;

    return vector;
  };

  /** Build the line vectors for one axis of the grid. Returns the
   *  promises so the caller can `Promise.all` X + Y together. Each
   *  integer-aligned position gets the "integer marker" red coloring;
   *  in-between sub-pixel positions get the muted gray. */
  private createLinesForAxis = (args: {
    axis: 'X' | 'Y';
    min: number;
    max: number;
    gridSpacing: number;
    frameOrigin: number;
    spanLength: number;
    lineStroke: number;
  }): Promise<VectorNode>[] => {
    const lines: Promise<VectorNode>[] = [];

    for (let position = args.min; position <= args.max + args.gridSpacing / 2; position += args.gridSpacing) {
      const rounded = Math.round(position / args.gridSpacing) * args.gridSpacing;
      const isInteger = Math.abs(rounded % 1) < INTEGER_POSITION_EPSILON;
      lines.push(this.createLine({
        axis: args.axis,
        position: rounded - args.frameOrigin,
        spanStart: 0,
        spanLength: args.spanLength,
        color: isInteger ? COLOR_RED : COLOR_SUBPIXEL,
        opacity: isInteger ? OPACITY_INTEGER : OPACITY_SUBPIXEL,
        strokeWeight: args.lineStroke,
      }));
    }

    return lines;
  };

  /** Decide the frame's position + size before any teardown so a frame
   *  the user has moved or resized is preserved. Returns the rounded
   *  x/y/width/height, scaled-down to keep the line count within
   *  `MAX_LINES` when a fresh viewport-fill would exceed it. When an
   *  existing frame is present and `forceRecenter` is false, the
   *  existing geometry is returned unchanged. */
  private decideFrameGeometry = (
    options: PopulateOptions,
    existing: FrameNode | null,
    gridSpacing: number,
  ): { frameX: number; frameY: number; frameWidth: number; frameHeight: number } => {
    if (existing && !options.forceRecenter) {
      return {
        frameX: Math.round(existing.x),
        frameY: Math.round(existing.y),
        frameWidth: Math.round(existing.width),
        frameHeight: Math.round(existing.height),
      };
    }

    const viewport = figma.viewport.bounds;
    let targetWidth = viewport.width * VIEWPORT_FILL_RATIO;
    let targetHeight = viewport.height * VIEWPORT_FILL_RATIO;
    const projectedLines = targetWidth / gridSpacing + targetHeight / gridSpacing;

    if (projectedLines > MAX_LINES) {
      const scale = MAX_LINES / projectedLines;
      targetWidth *= scale;
      targetHeight *= scale;
    }

    const frameWidth = Math.max(MIN_FRAME_DIMENSION, Math.round(targetWidth));
    const frameHeight = Math.max(MIN_FRAME_DIMENSION, Math.round(targetHeight));
    const frameX = Math.round(viewport.x + (viewport.width - frameWidth) / 2);
    const frameY = Math.round(viewport.y + (viewport.height - frameHeight) / 2);

    return { frameX, frameY, frameWidth, frameHeight };
  };

  private populateInner = async (
    options: PopulateOptions,
  ): Promise<number> => {
    const zoom = figma.viewport.zoom;
    const lod = computeGridLOD(zoom, this.settings.step);
    const gridSpacing = lod.spacing;

    const existing = this.findFrame();
    const { frameX, frameY, frameWidth, frameHeight } =
      this.decideFrameGeometry(options, existing, gridSpacing);

    this.clear();

    const minX = Math.ceil(frameX / gridSpacing) * gridSpacing;
    const maxX = Math.floor((frameX + frameWidth) / gridSpacing) * gridSpacing;
    const minY = Math.ceil(frameY / gridSpacing) * gridSpacing;
    const maxY = Math.floor((frameY + frameHeight) / gridSpacing) * gridSpacing;

    const projected =
      Math.round((maxX - minX) / gridSpacing + 1) + Math.round((maxY - minY) / gridSpacing + 1);

    if (projected > MAX_LINES) {
      figma.notify(`Grid would draw ${projected} lines, exceeding the ${MAX_LINES} cap. Shrink the stencil or pick a coarser step.`);
      this.lastPopulatedTier = getZoomTier(zoom);

      return 0;
    }

    const linePromises: Promise<VectorNode>[] = [
      ...this.createLinesForAxis({
        axis: 'X', min: minX, max: maxX, gridSpacing,
        frameOrigin: frameX, spanLength: frameHeight, lineStroke: lod.lineStroke,
      }),
      ...this.createLinesForAxis({
        axis: 'Y', min: minY, max: maxY, gridSpacing,
        frameOrigin: frameY, spanLength: frameWidth, lineStroke: lod.lineStroke,
      }),
    ];

    const lines = await Promise.all(linePromises);

    if (this.isClosing) {
      for (const line of lines) {
        if (!line.removed) {
          line.remove();
        }
      }

      return 0;
    }

    const frame = figma.createFrame();
    frame.name = GRID_FRAME_NAME;
    frame.x = frameX;
    frame.y = frameY;
    frame.resize(frameWidth, frameHeight);
    frame.fills = [];
    frame.strokes = [{ type: 'SOLID', color: COLOR_RED, opacity: OPACITY_FRAME_BORDER }];
    frame.strokeWeight = lod.borderStroke;
    frame.clipsContent = true;
    frame.expanded = false;

    for (const line of lines) {
      frame.appendChild(line);
      this.inFlightLines.delete(line);
      this.managedLineIds.add(line.id);
    }

    figma.currentPage.appendChild(frame);

    if (options.clearSelection) {
      figma.currentPage.selection = [];
    }

    this.lastPopulatedTier = getZoomTier(zoom);

    return lines.length;
  };
}
