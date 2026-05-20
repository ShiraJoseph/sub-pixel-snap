import { showUI } from '@create-figma-plugin/utilities';

import { Grid } from './services/grid/Grid';
import { initialize } from './services/initialize';
import { LiveSnap } from './services/liveSnap/LiveSnap';
import { pushDebug } from './services/messaging';
import { Settings } from './services/Settings';
import { UI_HEIGHT_COLLAPSED, UI_WIDTH } from './utils/uiSize';

export default (): void => {
  const settings = new Settings();
  const grid = new Grid(settings);
  const liveSnap = new LiveSnap(settings, grid, { pushDebug });

  showUI({ width: UI_WIDTH, height: UI_HEIGHT_COLLAPSED });

  initialize({ settings, grid, liveSnap }).catch((error: unknown) => {
    console.error('[plugin] initialize failed', error);
    figma.notify(`Sub-Pixel Snap failed to start: ${String(error)}`);
  });
};
