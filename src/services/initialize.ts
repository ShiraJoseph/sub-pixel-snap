import { on } from '@create-figma-plugin/utilities';

import type {
  LoadHandler,
  RecenterGridHandler,
  SetGridHandler,
  SetHelpHandler,
  SetLiveHandler,
  SetStepHandler,
} from '../types/events';
import type { SnapStep } from '../types';
import { UI_HEIGHT_COLLAPSED, UI_HEIGHT_HELP, UI_WIDTH } from '../constants/uiSize';
import { VALID_SNAP_STEPS } from '../constants/snap';
import { getZoomTier } from '../utils/zoomGrid';
import type { Grid } from './grid/Grid';
import { handleDocumentChange } from './handlers/handleDocumentChange';
import type { SnapToSubPixel } from './snapToSubPixel/SnapToSubPixel';
import { pushState } from './messaging';
import type { Settings } from './Settings';

/** Figma has no zoom-change event; poll instead. */
const ZOOM_POLL_INTERVAL_MS = 250;

interface InitializeDeps {
  grid: Grid;
  snapToSubPixel: SnapToSubPixel;
  settings: Settings;
}

const logFailure = (label: string) => (error: unknown): void => {
  console.error(`[plugin] ${label}`, error);
};

/**
 * Load settings, register UI and Figma event handlers, start the
 * zoom poller, push initial UI state. Cleanup is registered with
 * `figma.on('close')` so callers don't need to manage teardown.
 */
export const initialize = async (deps: InitializeDeps): Promise<void> => {
  const { grid, snapToSubPixel, settings } = deps;

  await settings.load();
  pushState(settings);

  on<LoadHandler>('LOAD', () => {
    pushState(settings);
  });

  on<SetStepHandler>('SET_STEP', async (step: SnapStep) => {
    if (!VALID_SNAP_STEPS.includes(step)) return;

    settings.step = step;
    await settings.save();

    if (settings.grid) {
      await grid.populate();
    }

    pushState(settings);
  });

  on<SetLiveHandler>('SET_LIVE', async (live: boolean) => {
    settings.live = live;
    await settings.save();
    pushState(settings);
  });

  on<SetGridHandler>('SET_GRID', async (gridOn: boolean) => {
    settings.grid = gridOn;
    await settings.save();

    if (gridOn) {
      await grid.populate({ clearSelection: true });
    } else {
      grid.clear();
    }

    pushState(settings);
  });

  on<RecenterGridHandler>('RECENTER_GRID', async () => {
    if (!settings.grid) return;

    await grid.populate({ forceRecenter: true, clearSelection: true });
  });

  on<SetHelpHandler>('SET_HELP', (help: boolean) => {
    figma.ui.resize(UI_WIDTH, help ? UI_HEIGHT_HELP : UI_HEIGHT_COLLAPSED);
  });

  figma.on('selectionchange', () => {
    snapToSubPixel.onSelectionChange();
    pushState(settings);
  });

  figma.on('currentpagechange', () => {
    if (!settings.grid) return;

    grid.populate({ forceRecenter: true, clearSelection: true })
      .catch(logFailure('grid populate failed on page change'));
  });

  // Returning false from a drop handler tells Figma the plugin
  // declined the drop; without this the user can drag files INTO
  // the plugin iframe and get unexpected behavior.
  figma.on('drop', () => false);

  await figma.loadAllPagesAsync();

  figma.on('documentchange', (event) => {
    handleDocumentChange(event, { grid, snapToSubPixel, settings })
      .catch(logFailure('documentchange handler failed'));
  });

  const zoomPollHandle = setInterval(() => {
    if (!settings.grid) return;

    const tier = getZoomTier(figma.viewport.zoom);

    if (tier === grid.lastPopulatedTier) return;

    grid.populate().catch(logFailure(`grid populate failed on tier change to ${tier}`));
  }, ZOOM_POLL_INTERVAL_MS);

  figma.on('close', () => {
    clearInterval(zoomPollHandle);
    grid.onClose();
  });
};
