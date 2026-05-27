import { h, JSX } from 'preact';

import { translate } from '../../i18n/translate';
import { RecenterGridIcon } from '../icons/recenterGrid/RecenterGrid';
import { ShowGridIcon } from '../icons/showGrid/ShowGrid';
import { SnapToSubpixelIcon } from '../icons/snapToSubpixel/SnapToSubpixel';
import { StepHalfIcon } from '../icons/stepHalf/StepHalf';

type HelpEntryKey = 'snap' | 'step' | 'grid' | 'recenter';

interface HelpEntry {
  key: HelpEntryKey;
  icon: JSX.Element;
  title: string;
  description: string;
}

/**
 * Help-drawer entries and disclaimers, built each call so locale
 * changes flow through `translate()` at render time rather than at
 * module load.
 */
export const useHelpPanelModel = () => {
  const entries: HelpEntry[] = [
    {
      key: 'snap',
      icon: <SnapToSubpixelIcon />,
      title: translate('help.snap.title'),
      description: translate('help.snap.description'),
    },
    {
      key: 'step',
      icon: <StepHalfIcon />,
      title: translate('help.step.title'),
      description: translate('help.step.description'),
    },
    {
      key: 'grid',
      icon: <ShowGridIcon />,
      title: translate('help.grid.title'),
      description: translate('help.grid.description'),
    },
    {
      key: 'recenter',
      icon: <RecenterGridIcon />,
      title: translate('help.recenter.title'),
      description: translate('help.recenter.description'),
    },
  ];
  const notesHeading = translate('help.notes.heading');
  const notes = [
    translate('help.notes.collaborators'),
    translate('help.notes.midDrag'),
    translate('help.notes.frames'),
  ];

  return { entries, notesHeading, notes };
};
