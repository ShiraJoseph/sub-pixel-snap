import { describe, it, expect } from 'vitest';

import { isPersistedSettings } from './typeGuards';

describe('isPersistedSettings', () => {
  it('accepts the canonical shape with each valid step', () => {
    for (const step of ['0.5', '0.25', '0.125']) {
      expect(isPersistedSettings({ step, live: false, grid: false })).toBe(true);
    }
  });

  it('rejects retired step values', () => {
    expect(isPersistedSettings({ step: '1', live: true, grid: false })).toBe(false);
    expect(isPersistedSettings({ step: 'off', live: true, grid: false })).toBe(false);
  });

  it('rejects missing or wrong-typed fields', () => {
    expect(isPersistedSettings(null)).toBe(false);
    expect(isPersistedSettings(undefined)).toBe(false);
    expect(isPersistedSettings({})).toBe(false);
    expect(isPersistedSettings({ step: '0.5', live: 'yes', grid: false })).toBe(false);
    expect(isPersistedSettings({ step: '0.5', live: true, grid: 1 })).toBe(false);
    expect(isPersistedSettings({ step: 0.5, live: true, grid: false })).toBe(false);
  });

  it('rejects unknown step strings', () => {
    expect(isPersistedSettings({ step: '0.1', live: true, grid: false })).toBe(false);
    expect(isPersistedSettings({ step: '', live: true, grid: false })).toBe(false);
  });
});
