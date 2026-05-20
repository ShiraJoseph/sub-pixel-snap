import { h, JSX } from 'preact';

import { translate } from '../../i18n/translate';
import { RecenterGridIcon } from '../icons/RecenterGrid/RecenterGrid';
import { ShowGridIcon } from '../icons/ShowGrid/ShowGrid';
import { SnapToSubpixelIcon } from '../icons/SnapToSubpixel/SnapToSubpixel';
import { StepHalfIcon } from '../icons/StepHalf/StepHalf';

interface HelpEntry {
  icon: JSX.Element;
  title: string;
  description: string;
}

const ENTRIES: HelpEntry[] = [
  {
    icon: <SnapToSubpixelIcon />,
    title: translate('help.snap.title'),
    description: translate('help.snap.description'),
  },
  {
    icon: <StepHalfIcon />,
    title: translate('help.step.title'),
    description: translate('help.step.description'),
  },
  {
    icon: <ShowGridIcon />,
    title: translate('help.grid.title'),
    description: translate('help.grid.description'),
  },
  {
    icon: <RecenterGridIcon />,
    title: translate('help.recenter.title'),
    description: translate('help.recenter.description'),
  },
];

interface HelpPanelModel {
  entries: HelpEntry[];
}

/** Static list of help-drawer entries. Each entry pairs an icon with
 *  a localized title and description. */
export const useHelpPanelModel = (): HelpPanelModel => ({ entries: ENTRIES });
