import { showUI } from '@create-figma-plugin/utilities';

import { translate } from './i18n/translate';
import { Grid } from './services/grid/Grid';
import { initialize } from './services/initialize';
import { SnapToSubPixel } from './services/snapToSubPixel/SnapToSubPixel';
import { Settings } from './services/Settings';
import { UI_HEIGHT_COLLAPSED, UI_WIDTH } from './constants/uiSize';

export default (): void => {
  const settings = new Settings();
  const grid = new Grid(settings);
  const snapToSubPixel = new SnapToSubPixel(settings, grid);

  showUI({ width: UI_WIDTH, height: UI_HEIGHT_COLLAPSED });

  initialize({ settings, grid, snapToSubPixel }).catch((error: unknown) => {
    console.error('[plugin] initialize failed', error);
    figma.notify(translate('notify.plugin.failed', { error: String(error) }));
  });
};
