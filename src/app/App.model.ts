import { emit, on } from '@create-figma-plugin/utilities';
import { useEffect, useState } from 'preact/hooks';

import type { LoadHandler, StateHandler } from '../types/events';
import type { PersistedSettings } from '../types';

const DEFAULT_SETTINGS: PersistedSettings = {
  step: '0.5',
  live: true,
  grid: false,
};

interface AppModel {
  settings: PersistedSettings;
  helpOpen: boolean;
  setHelpOpen: (open: boolean) => void;
}

/**
 * Wire up the plugin UI's persisted settings and help-panel toggle.
 * The plugin emits STATE whenever settings change; the UI emits LOAD
 * on mount so the plugin sends the initial snapshot.
 */
export const useAppModel = (): AppModel => {
  const [settings, setSettings] = useState<PersistedSettings>(DEFAULT_SETTINGS);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const unsubscribeState = on<StateHandler>('STATE', setSettings);

    emit<LoadHandler>('LOAD');

    return () => {
      unsubscribeState();
    };
  }, []);

  return { settings, helpOpen, setHelpOpen };
};
