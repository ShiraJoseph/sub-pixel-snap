import { emit } from '@create-figma-plugin/utilities';

import type { StateHandler } from '../types/events';
import type { Settings } from './Settings';

/** Send the current settings to the UI. */
export const pushState = (settings: Settings): void => {
  emit<StateHandler>('STATE', {
    step: settings.step,
    live: settings.live,
    grid: settings.grid,
  });
};
