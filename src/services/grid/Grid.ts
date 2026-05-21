import { COLOR_RED, MAX_LINES } from '../../constants/grid';
import { translate } from '../../i18n/translate';
import type { Settings } from '../Settings';
import { computeGridStyle, getZoomTier } from '../../utils/zoomGrid';
import { decideFrameGeometry, projectLineCount } from './gridGeometry';
import { buildLineDescriptors, createLineVector } from './gridLines';

/**
 * Sentinel name for the auto-managed grid frame. The plugin finds and
 * removes any frame with this name on toggle-off, recenter, and plugin
 * close. The diamond glyph keeps it visually distinct in the layers
 * panel.
 */
const GRID_FRAME_NAME = '◇ Sub-Pixel Grid';

const OPACITY_FRAME_BORDER = 0.55;

/** Idle window before a frame-resize triggers a debounced repopulate. */
const RESIZE_REPOPULATE_DEBOUNCE_MS = 250;

interface PopulateOptions {
  /**
   * Force the frame to recenter on the current viewport even if an
   * existing frame's position should otherwise be preserved.
   */
  forceRecenter?: boolean;
  /**
   * Clear `figma.currentPage.selection` after placing the frame so
   * the pen tool (and other drawing tools) don't auto-nest new shapes
   * inside the just-placed grid frame. Only enabled when the user
   * explicitly toggles the grid on or hits Recenter; routine
   * zoom-tier repopulates must NOT clobber a mid-drag selection.
   */
  clearSelection?: boolean;
}

/**
 * Manages the lifecycle of the on-canvas grid stencil: a draggable
 * frame with thin vector lines marking integer and sub-pixel canvas
 * positions, used as a visual reference while drawing at fractional
 * steps.
 *
 * Geometry math lives in `gridGeometry.ts`; per-line vector creation
 * lives in `gridLines.ts`; the eject-strays and integer-snap-frame
 * guards live in `gridGuards.ts`.
 */
export class Grid {
  /**
   * Set to true on figma.close so in-flight populate work can abort
   * cleanly instead of leaving orphan vectors after shutdown.
   */
  private isClosing = false;

  /**
   * True while `populate` is creating and appending lines. Held
   * across awaits to gate the entire frame-creation window. The
   * snap engine checks this to avoid feeding the plugin's own line
   * creates back into the snap pipeline.
   */
  isPopulating = false;

  /**
   * Vectors created by the line factory that haven't been parented
   * to the managed frame yet. createVector auto-parents to the page,
   * so until appendChild moves them in they're orphans. The close
   * handler sweeps this synchronously to prevent leaks.
   */
  private inFlightLines = new Set<VectorNode>();

  /**
   * IDs of every grid line currently in the managed frame. The snap
   * engine consults this to skip the plugin's own lines. Cleared in
   * `clear` and rebuilt on each `populate`.
   */
  private managedLineIds = new Set<string>();

  /**
   * Zoom tier the last populate ran at. Initialized to -1 so the first
   * poll after grid-on doesn't immediately fire a redundant repopulate.
   * The zoom poller compares `getZoomTier(figma.viewport.zoom)`
   * against this and only repopulates when the tier changes.
   */
  lastPopulatedTier = -1;

  /** Pending repopulate timer for resize debounce. */
  private resizeRepopulateTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * When `populate` is called while another populate is in flight,
   * the latest requested options are recorded here. The in-flight
   * populate picks this up after it finishes and runs again so the
   * user's most recent set-step / recenter still takes effect.
   */
  private pendingPopulateOptions: PopulateOptions | null = null;

  constructor(
    private settings: Settings,
  ) {}

  /**
   * Walk the current page's top-level children for an existing
   * managed frame. Used by clear and populate so each operation
   * starts from a known state.
   */
  findFrame = (): FrameNode | null => {
    for (const child of figma.currentPage.children) {
      if (child.type === 'FRAME' && child.name === GRID_FRAME_NAME) {
        return child;
      }
    }

    return null;
  };

  /**
   * True if the given node is a managed grid line; the snap engine
   * uses this to skip plugin-owned content.
   */
  isManagedLine = (nodeId: string): boolean => this.managedLineIds.has(nodeId);

  /**
   * Build (or rebuild) the managed grid frame. If a frame already
   * exists, position and size are preserved unless `forceRecenter`
   * is set. Concurrent calls coalesce: the latest options are stored
   * in `pendingPopulateOptions` and picked up after the in-flight
   * populate completes.
   */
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

  /**
   * figma.close handler. Sweeps in-flight orphan lines, clears any
   * pending resize-debounce timer, and tears down the frame so closing
   * mid-populate doesn't leave debris.
   */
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

  /**
   * Trigger a debounced repopulate after a frame resize so the line
   * layout follows the new bounds. Called by `gridGuards.integerSnapFrame`.
   */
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

  private populateInner = async (options: PopulateOptions): Promise<number> => {
    const zoom = figma.viewport.zoom;
    const style = computeGridStyle(zoom, this.settings.step);
    const gridSpacing = style.spacing;
    const existing = this.findFrame();
    const geometry = decideFrameGeometry({
      existing,
      forceRecenter: options.forceRecenter ?? false,
      gridSpacing,
      viewport: figma.viewport.bounds,
    });

    this.clear();

    const lineRange = projectLineCount({ ...geometry, gridSpacing });

    if (lineRange.total > MAX_LINES) {
      figma.notify(translate('notify.grid.limit', { count: lineRange.total, max: MAX_LINES }));
      this.lastPopulatedTier = getZoomTier(zoom);

      return 0;
    }

    const descriptors = [
      ...buildLineDescriptors({
        axis: 'X',
        min: lineRange.minX,
        max: lineRange.maxX,
        gridSpacing,
        frameOrigin: geometry.frameX,
        spanLength: geometry.frameHeight,
        lineStroke: style.lineStroke,
      }),
      ...buildLineDescriptors({
        axis: 'Y',
        min: lineRange.minY,
        max: lineRange.maxY,
        gridSpacing,
        frameOrigin: geometry.frameY,
        spanLength: geometry.frameWidth,
        lineStroke: style.lineStroke,
      }),
    ];

    const linePromises = descriptors.map((descriptor) => {
      const promise = createLineVector(descriptor);

      promise.then((vector) => {
        this.inFlightLines.add(vector);
      }).catch(() => {
        // Vector creation errors surface through Promise.all below.
      });

      return promise;
    });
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
    frame.x = geometry.frameX;
    frame.y = geometry.frameY;
    frame.resize(geometry.frameWidth, geometry.frameHeight);
    frame.fills = [];
    frame.strokes = [{ type: 'SOLID', color: COLOR_RED, opacity: OPACITY_FRAME_BORDER }];
    frame.strokeWeight = style.borderStroke;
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
