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
import { UI_HEIGHT_COLLAPSED, UI_HEIGHT_HELP, UI_WIDTH } from '../utils/uiSize';
import { VALID_SNAP_STEPS, getZoomTier } from '../utils';
import type { Grid } from './grid/Grid';
import { handleDocumentChange } from './handlers/handleDocumentChange';
import type { LiveSnap } from './liveSnap/LiveSnap';
import { DEBUG_LOGS, pushDebug, pushState, snapshotNode } from './messaging';
import type { Settings } from './Settings';

/** Cadence at which the zoom poller checks for tier transitions.
 *  Figma has no zoom-change event, so we poll. 250ms is brisk enough
 *  that a wheel-zoom across multiple tiers re-renders mid-motion but
 *  slow enough to be cheap when idle. */
const ZOOM_POLL_INTERVAL_MS = 250;

interface InitializeDeps {
  grid: Grid;
  liveSnap: LiveSnap;
  settings: Settings;
}

/** Load persisted settings, register every UI→sandbox CFP handler
 *  plus every figma plugin event listener, start the zoom poller,
 *  and push the initial UI state. */
export const initialize = async (deps: InitializeDeps): Promise<void> => {
  const { grid, liveSnap, settings } = deps;

  if (DEBUG_LOGS) {
    console.log('[plugin] initialize: start');
  }

  await settings.load();

  if (DEBUG_LOGS) {
    console.log('[plugin] settings loaded', { step: settings.step, live: settings.live, grid: settings.grid });
  }

  pushState(settings);

  on<LoadHandler>('LOAD', () => {
    pushState(settings);
  });

  on<SetStepHandler>('SET_STEP', async (step: SnapStep) => {
    if (!VALID_SNAP_STEPS.includes(step)) return;

    settings.step = step;
    await settings.save();

    if (settings.grid) {
      const placed = await grid.populate();
      pushDebug(`grid refreshed: ${placed} lines`);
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
      const placed = await grid.populate({ clearSelection: true });
      pushDebug(`grid on: ${placed} lines`);
    } else {
      grid.clear();
      pushDebug('grid off');
    }

    pushState(settings);
  });

  on<RecenterGridHandler>('RECENTER_GRID', async () => {
    if (!settings.grid) return;

    const placed = await grid.populate({ forceRecenter: true, clearSelection: true });
    pushDebug(`grid recentered: ${placed} lines`);
  });

  on<SetHelpHandler>('SET_HELP', (help: boolean) => {
    figma.ui.resize(UI_WIDTH, help ? UI_HEIGHT_HELP : UI_HEIGHT_COLLAPSED);
  });

  figma.on('selectionchange', () => {
    if (DEBUG_LOGS) {
      console.log(`[event] selectionchange ${JSON.stringify(figma.currentPage.selection.map(snapshotNode))}`);
    }

    liveSnap.onSelectionChange();
    pushState(settings);
  });

  figma.on('currentpagechange', () => {
    if (DEBUG_LOGS) {
      console.log('[event] currentpagechange', {
        newPageId: figma.currentPage.id,
        name: figma.currentPage.name,
      });
    }

    if (settings.grid) {
      grid.populate({ forceRecenter: true, clearSelection: true }).then((placed) => {
        pushDebug(`grid replaced on page change: ${placed} lines`);
      }).catch((error: unknown) => {
        pushDebug(`grid populate failed on page change: ${String(error)}`);
      });
    }
  });

  figma.on('run', (event) => {
    if (DEBUG_LOGS) {
      console.log('[event] run', event);
    }
  });

  figma.on('drop', (event) => {
    if (DEBUG_LOGS) {
      console.log('[event] drop', event);
    }

    return false;
  });

  await figma.loadAllPagesAsync();

  if (DEBUG_LOGS) {
    console.log('[plugin] loadAllPagesAsync resolved');
  }

  figma.on('documentchange', (event) => {
    if (DEBUG_LOGS) {
      for (const change of event.documentChanges) {
        const payload = {
          properties: change.type === 'PROPERTY_CHANGE' ? change.properties : undefined,
          node: 'node' in change ? snapshotNode(change.node) : undefined,
        };
        console.log(`[event] ${change.type} ${JSON.stringify(payload)}`);
      }
    }

    handleDocumentChange(event, { grid, liveSnap, settings }).catch((error: unknown) => {
      pushDebug(`documentchange handler failed: ${String(error)}`);
    });
  });

  figma.on('close', () => {
    if (DEBUG_LOGS) {
      console.log('[event] close');
    }

    grid.onClose();
  });

  setInterval(() => {
    if (!settings.grid) return;

    const tier = getZoomTier(figma.viewport.zoom);

    if (tier === grid.lastPopulatedTier) return;

    grid.populate().then((placed) => {
      pushDebug(`grid retier ${grid.lastPopulatedTier}: ${placed} lines`);
    }).catch((error: unknown) => {
      pushDebug(`grid populate failed on tier change: ${String(error)}`);
    });
  }, ZOOM_POLL_INTERVAL_MS);

  if (DEBUG_LOGS) {
    console.log('[plugin] all listeners attached');
  }
};
