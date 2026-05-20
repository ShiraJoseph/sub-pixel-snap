import { emit } from '@create-figma-plugin/utilities';
import { h, JSX } from 'preact';

import { translate } from '../../i18n/translate';
import type { SetHelpHandler } from '../../types/events';
import { StepEighthIcon } from '../icons/StepEighth/StepEighth';
import { StepHalfIcon } from '../icons/StepHalf/StepHalf';
import { StepQuarterIcon } from '../icons/StepQuarter/StepQuarter';

interface StepOption {
  value: '0.5' | '0.25' | '0.125';
  children: JSX.Element;
}

const STEP_OPTIONS: StepOption[] = [
  {
    value: '0.5',
    children: (
      <span class="sps-controls-step-icon" title={translate('controls.step.half')}>
        <StepHalfIcon />
      </span>
    ),
  },
  {
    value: '0.25',
    children: (
      <span class="sps-controls-step-icon" title={translate('controls.step.quarter')}>
        <StepQuarterIcon />
      </span>
    ),
  },
  {
    value: '0.125',
    children: (
      <span class="sps-controls-step-icon" title={translate('controls.step.eighth')}>
        <StepEighthIcon />
      </span>
    ),
  },
];

interface ControlsModelProps {
  helpOpen: boolean;
  onHelpOpenChange: (open: boolean) => void;
}

interface ControlsModel {
  stepOptions: StepOption[];
  toggleHelp: () => void;
}

/** Provide the step-picker options and a help-toggle handler. The
 *  handler flips the parent's helpOpen state AND notifies the plugin
 *  so it can resize the iframe to fit the drawer. */
export const useControlsModel = (props: ControlsModelProps): ControlsModel => {
  const toggleHelp = (): void => {
    const next = !props.helpOpen;
    props.onHelpOpenChange(next);
    emit<SetHelpHandler>('SET_HELP', next);
  };

  return { stepOptions: STEP_OPTIONS, toggleHelp };
};
