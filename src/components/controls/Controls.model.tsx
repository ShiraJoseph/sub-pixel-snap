import { emit } from '@create-figma-plugin/utilities';
import { h, JSX } from 'preact';

import { translate } from '../../i18n/translate';
import type {
  RecenterGridHandler,
  SetGridHandler,
  SetHelpHandler,
  SetLiveHandler,
  SetStepHandler,
} from '../../types/events';
import type { PersistedSettings, SnapStep } from '../../types';
import { StepEighthIcon } from '../icons/stepEighth/StepEighth';
import { StepHalfIcon } from '../icons/stepHalf/StepHalf';
import { StepQuarterIcon } from '../icons/stepQuarter/StepQuarter';

interface StepOption {
  value: SnapStep;
  children: JSX.Element;
}

const STEP_OPTIONS: StepOption[] = [
  {
    value: '0.5',
    children: (
      <span class={'sps-controls-step-icon'} title={translate('controls.step.half')}>
        <StepHalfIcon />
      </span>
    ),
  },
  {
    value: '0.25',
    children: (
      <span class={'sps-controls-step-icon'} title={translate('controls.step.quarter')}>
        <StepQuarterIcon />
      </span>
    ),
  },
  {
    value: '0.125',
    children: (
      <span class={'sps-controls-step-icon'} title={translate('controls.step.eighth')}>
        <StepEighthIcon />
      </span>
    ),
  },
];

/** Provide step-picker options, derived tooltip strings, and toolbar event handlers. */
export const useControlsModel = ({ settings, helpOpen, onHelpOpenChange }: {
  settings: PersistedSettings;
  helpOpen: boolean;
  onHelpOpenChange: (open: boolean) => void;
}) => {
  const snapTitle = settings.live ? translate('controls.snap.off') : translate('controls.snap.on');
  const gridTitle = settings.grid ? translate('controls.grid.off') : translate('controls.grid.on');
  const helpTitle = helpOpen ? translate('controls.help.off') : translate('controls.help.on');
  const recenterTitle = translate('controls.recenter');

  const handleLiveChange = (live: boolean): void => {
    emit<SetLiveHandler>('SET_LIVE', live);
  };

  const handleStepChange = (step: string): void => {
    emit<SetStepHandler>('SET_STEP', step as SnapStep);
  };

  const handleGridChange = (gridOn: boolean): void => {
    emit<SetGridHandler>('SET_GRID', gridOn);
  };

  const handleRecenter = (): void => {
    emit<RecenterGridHandler>('RECENTER_GRID');
  };

  const handleHelpToggle = (): void => {
    const next = !helpOpen;
    onHelpOpenChange(next);
    emit<SetHelpHandler>('SET_HELP', next);
  };

  return {
    stepOptions: STEP_OPTIONS,
    snapTitle,
    gridTitle,
    helpTitle,
    recenterTitle,
    handleLiveChange,
    handleStepChange,
    handleGridChange,
    handleRecenter,
    handleHelpToggle,
  };
};
