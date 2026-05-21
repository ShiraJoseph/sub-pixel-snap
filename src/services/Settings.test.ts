import { beforeEach, describe, it, expect, vi } from 'vitest';

import { Settings } from './Settings';
import { installFigmaStub } from '../utils/figmaFixture';

const loadSettingsAsync = vi.fn();
const saveSettingsAsync = vi.fn();

vi.mock('@create-figma-plugin/utilities', () => ({
  loadSettingsAsync: (...args: unknown[]) => loadSettingsAsync(...args),
  saveSettingsAsync: (...args: unknown[]) => saveSettingsAsync(...args),
}));

beforeEach(() => {
  installFigmaStub();
  loadSettingsAsync.mockReset();
  saveSettingsAsync.mockReset();
  loadSettingsAsync.mockResolvedValue(undefined);
  saveSettingsAsync.mockResolvedValue(undefined);
});

describe('Settings', () => {
  it('initializes with the documented defaults', () => {
    const settings = new Settings();

    expect(settings.step).toBe('0.5');
    expect(settings.live).toBe(true);
    expect(settings.grid).toBe(false);
  });

  it('loads valid stored settings', async () => {
    loadSettingsAsync.mockResolvedValue({ step: '0.25', live: false, grid: true });
    const settings = new Settings();

    await settings.load();

    expect(settings.step).toBe('0.25');
    expect(settings.live).toBe(false);
    expect(settings.grid).toBe(true);
  });

  it('falls back to defaults when stored data is corrupted', async () => {
    loadSettingsAsync.mockResolvedValue({ step: 'nope', live: 'yes', grid: 0 });
    const settings = new Settings();

    await settings.load();

    expect(settings.step).toBe('0.5');
    expect(settings.live).toBe(true);
    expect(settings.grid).toBe(false);
  });

  it('falls back to defaults when no stored data exists', async () => {
    loadSettingsAsync.mockResolvedValue(undefined);
    const settings = new Settings();

    await settings.load();

    expect(settings.step).toBe('0.5');
    expect(settings.live).toBe(true);
    expect(settings.grid).toBe(false);
  });

  it('save writes the current snapshot to storage', async () => {
    const settings = new Settings();
    settings.step = '0.125';
    settings.live = false;
    settings.grid = true;

    await settings.save();

    expect(saveSettingsAsync).toHaveBeenCalledWith(
      { step: '0.125', live: false, grid: true },
      'sub-pixel-snap.settings.v1',
    );
  });
});
