import { Fragment, h, JSX } from 'preact';

import { useHelpPanelModel } from './HelpPanel.model';
import '!./HelpPanel.css';

/**
 * Render a note string with a leading `**bold**` segment as a
 * `<strong>` followed by the remaining plain text. If the string
 * has no leading bold marker, returns it unchanged.
 */
const renderNote = (note: string): JSX.Element | string => {
  const match = note.match(/^\*\*(.+?)\*\*(.*)$/);
  return match
    ? <Fragment><strong>{match[1]}</strong>{match[2]}</Fragment>
    : note;
};

/**
 * Help drawer that slides in under the controls row. CSS-grid
 * layout: 24px icon column + 1fr text column for the feature
 * entries, followed by a "Heads up" notes section that spans both
 * columns at the bottom.
 */
export const HelpPanel = (): JSX.Element => {
  const { entries, notesHeading, notes } = useHelpPanelModel();

  return (
    <div class={'sps-help-panel'}>
      {entries.map((entry) => (
        <Fragment key={entry.key}>
          <div class={'sps-help-panel-icon'}>
            {entry.icon}
          </div>
          <span class={'sps-help-panel-text'}>
            <strong class={'sps-help-panel-title'}>
              {entry.title}
            </strong>
            {' '}
            {entry.description}
          </span>
        </Fragment>
      ))}
      <section class={'sps-help-panel-notes'}>
        <h3 class={'sps-help-panel-notes-heading'}>{notesHeading}</h3>
        <ul class={'sps-help-panel-notes-list'}>
          {notes.map((note) => (
            <li key={note}>{renderNote(note)}</li>
          ))}
        </ul>
      </section>
    </div>
  );
};
