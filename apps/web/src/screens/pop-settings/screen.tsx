import { useLocation } from 'react-router';

import { popSettingsTabOf } from '../../patterns/pop-screen-catalog';
import { PuScreen } from '../../patterns/pop-uniform';
import { PrinterTab } from './printer-tab';
import { TerminalTab } from './terminal-tab';
import './uniform.css';

export const PopSettingsScreen = () => {
  const { search } = useLocation();
  const tab = popSettingsTabOf(search);

  return (
    <PuScreen className="settings-u">
      {tab === 'printer' ? <PrinterTab /> : <TerminalTab />}
    </PuScreen>
  );
};
