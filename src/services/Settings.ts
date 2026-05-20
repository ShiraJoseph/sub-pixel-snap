import { loadSettingsAsync, saveSettingsAsync } from '@create-figma-plugin/utilities';

import type { PersistedSettings, SnapStep } from '../types';
import { isValidSettings } from '../utils';

const STORAGE_KEY = 'sub-pixel-snap.settings.v1';

const DEFAULTS: PersistedSettings = {
  step: '0.5',
  live: true,
  grid: false,
};

/**
 * Persisted plugin settings. Loaded from clientStorage on startup and
 * written back on every change. The Live snap toggle is the actual
 * on/off for live snapping; `step` is always a real value.
 *
 * Backed by CFP's `loadSettingsAsync` / `saveSettingsAsync`, which wrap
 * `figma.clientStorage` with a typed defaults merge. The post-load
 * `isValidSettings` guard catches corrupted stored entries that the
 * merge would otherwise let through (e.g., a `step: '1'` left over
 * from a pre-rename version of the plugin).
 */
export class Settings {
  step: SnapStep = DEFAULTS.step;
  live = DEFAULTS.live;
  grid = DEFAULTS.grid;

  /** Read clientStorage and overwrite in-memory fields. Falls back to
   *  defaults silently if the stored blob fails validation. */
  load = async (): Promise<void> => {
    const stored = await loadSettingsAsync<PersistedSettings>(DEFAULTS, STORAGE_KEY);

    if (!isValidSettings(stored)) return;

    this.step = stored.step;
    this.live = stored.live;
    this.grid = stored.grid;
  };

  /** Write the current values back to clientStorage. */
  save = async (): Promise<void> => {
    await saveSettingsAsync<PersistedSettings>({
      step: this.step,
      live: this.live,
      grid: this.grid,
    }, STORAGE_KEY);
  };
}
