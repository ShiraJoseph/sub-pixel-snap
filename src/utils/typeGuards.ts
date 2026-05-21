import { VALID_SNAP_STEPS } from '../constants/snap';
import type { PersistedSettings, SnapStep } from '../types';

export const isSceneNode = (node: BaseNode): node is SceneNode =>
  'x' in node && 'y' in node;

/** Guards a corrupted clientStorage entry from crashing the plugin. */
export const isPersistedSettings = (value: unknown): value is PersistedSettings => {
  if (!value || typeof value !== 'object') return false;

  const candidate = value as Record<string, unknown>;

  return (
    typeof candidate.live === 'boolean'
    && typeof candidate.grid === 'boolean'
    && typeof candidate.step === 'string'
    && VALID_SNAP_STEPS.includes(candidate.step as SnapStep)
  );
};
