import { Fragment, h, JSX } from 'preact';

import { translate } from '../../i18n/translate';
import { useHelpPanelModel } from './HelpPanel.model';
import './HelpPanel.css';

/** Help drawer that slides in under the controls row. CSS-grid
 *  layout: 24px icon column + 1fr text column, with two disclaimer
 *  paragraphs spanning both columns at the bottom (one about the
 *  grid being visible to other collaborators, one italic about
 *  Figma fighting mid-drag snaps). */
export const HelpPanel = (): JSX.Element => {
  const { entries } = useHelpPanelModel();

  return (
    <div class="sps-help-panel">
      {entries.map((entry, index) => (
        <Fragment key={index}>
          <div class="sps-help-panel-icon">
            {entry.icon}
          </div>
          <span class="sps-help-panel-text">
            <strong class="sps-help-panel-title">
              {entry.title}
            </strong>
            {' '}
            {entry.description}
          </span>
        </Fragment>
      ))}
      <p class="sps-help-panel-disclaimer">
        {translate('help.disclaimer.collaborators')}
      </p>
      <p class="sps-help-panel-disclaimer-italic">
        {translate('help.disclaimer.figmaConflict')}
      </p>
    </div>
  );
};
