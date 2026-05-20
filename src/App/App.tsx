import { h, JSX } from 'preact';

import { Controls } from '../components/Controls/Controls';
import { HelpPanel } from '../components/HelpPanel/HelpPanel';
import { useAppModel } from './App.model';
import './App.css';

export const App = (): JSX.Element => {
  const { settings, helpOpen, setHelpOpen } = useAppModel();

  return (
    <div class="sps-app">
      <Controls settings={settings} helpOpen={helpOpen} onHelpOpenChange={setHelpOpen} />
      {helpOpen && <HelpPanel />}
    </div>
  );
};
