import { IconButton, IconToggleButton, SegmentedControl } from '@create-figma-plugin/ui';
import { h, JSX } from 'preact';

import type { PersistedSettings } from '../../types';
import { HelpIcon } from '../icons/help/Help';
import { RecenterGridIcon } from '../icons/recenterGrid/RecenterGrid';
import { ShowGridIcon } from '../icons/showGrid/ShowGrid';
import { SnapToSubpixelIcon } from '../icons/snapToSubpixel/SnapToSubpixel';
import { useControlsModel } from './Controls.model';
import '!./Controls.css';

/**
 * Toolbar row: snap toggle, snap-step segmented control, grid
 * toggle, recenter grid (visible only when grid is on), spacer, help
 * toggle. Tooltips flip to the action that will fire on click for
 * the snap toggle and Show grid.
 */
export const Controls = ({ settings, helpOpen, onHelpOpenChange }: {
  settings: PersistedSettings;
  helpOpen: boolean;
  onHelpOpenChange: (open: boolean) => void;
}): JSX.Element => {
  const {
    stepOptions,
    snapTitle,
    gridTitle,
    helpTitle,
    recenterTitle,
    handleLiveChange,
    handleStepChange,
    handleGridChange,
    handleRecenter,
    handleHelpToggle,
  } = useControlsModel({ settings, helpOpen, onHelpOpenChange });

  return (
    <div class={'sps-controls'}>
      <span title={snapTitle}>
        <IconToggleButton value={settings.live} onValueChange={handleLiveChange}>
          <SnapToSubpixelIcon />
        </IconToggleButton>
      </span>

      <span class={'sps-controls-segmented'}>
        <SegmentedControl options={stepOptions} value={settings.step} onValueChange={handleStepChange} />
      </span>

      <span title={gridTitle}>
        <IconToggleButton value={settings.grid} onValueChange={handleGridChange}>
          <ShowGridIcon />
        </IconToggleButton>
      </span>

      {settings.grid && (
        <IconButton title={recenterTitle} onClick={handleRecenter}>
          <RecenterGridIcon />
        </IconButton>
      )}

      <div class={'sps-controls-spacer'} />

      <IconButton title={helpTitle} onClick={handleHelpToggle}>
        <HelpIcon />
      </IconButton>
    </div>
  );
};
