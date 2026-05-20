import { IconButton, IconToggleButton, SegmentedControl } from '@create-figma-plugin/ui';
import { emit } from '@create-figma-plugin/utilities';
import { h, JSX } from 'preact';

import { translate } from '../../i18n/translate';
import type {
  RecenterGridHandler,
  SetGridHandler,
  SetLiveHandler,
  SetStepHandler,
} from '../../types/events';
import type { PersistedSettings, SnapStep } from '../../types';
import { HelpIcon } from '../icons/Help/Help';
import { RecenterGridIcon } from '../icons/RecenterGrid/RecenterGrid';
import { ShowGridIcon } from '../icons/ShowGrid/ShowGrid';
import { SnapToSubpixelIcon } from '../icons/SnapToSubpixel/SnapToSubpixel';
import { useControlsModel } from './Controls.model';
import './Controls.css';

interface ControlsProps {
  settings: PersistedSettings;
  helpOpen: boolean;
  onHelpOpenChange: (open: boolean) => void;
}

/** Toolbar row: live-snap toggle, snap-step segmented control, grid
 *  toggle, recenter grid (visible only when grid is on), spacer, help
 *  toggle. Tooltips flip to the action that will fire on click for
 *  Live snap and Show grid. */
export const Controls = (props: ControlsProps): JSX.Element => {
  const { stepOptions, toggleHelp } = useControlsModel({
    helpOpen: props.helpOpen,
    onHelpOpenChange: props.onHelpOpenChange,
  });

  return (
    <div class="sps-controls">
      <span title={props.settings.live ? translate('controls.snap.off') : translate('controls.snap.on')}>
        <IconToggleButton
          value={props.settings.live}
          onValueChange={(live) => emit<SetLiveHandler>('SET_LIVE', live)}
        >
          <SnapToSubpixelIcon />
        </IconToggleButton>
      </span>

      <span class="sps-controls-segmented">
        <SegmentedControl
          options={stepOptions}
          value={props.settings.step}
          onValueChange={(step) => emit<SetStepHandler>('SET_STEP', step as SnapStep)}
        />
      </span>

      <span title={props.settings.grid ? translate('controls.grid.off') : translate('controls.grid.on')}>
        <IconToggleButton
          value={props.settings.grid}
          onValueChange={(gridOn) => emit<SetGridHandler>('SET_GRID', gridOn)}
        >
          <ShowGridIcon />
        </IconToggleButton>
      </span>

      {props.settings.grid && (
        <IconButton
          title={translate('controls.recenter')}
          onClick={() => emit<RecenterGridHandler>('RECENTER_GRID')}
        >
          <RecenterGridIcon />
        </IconButton>
      )}

      <div class="sps-controls-spacer" />

      <IconButton title={props.helpOpen ? translate('controls.help.off') : translate('controls.help.on')} onClick={toggleHelp}>
        <HelpIcon />
      </IconButton>
    </div>
  );
};
