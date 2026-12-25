import { useLocation } from 'react-router';

import { usePopIdentity } from '../../patterns/pop-identity';
import { popSettingsTabOf } from '../../patterns/pop-screen-catalog';
import { PuScreen, puCx } from '../../patterns/pop-uniform';
import { usePopViewMode } from '../../patterns/pop-view-mode';
import { PrinterTab } from './printer-tab';
import { TerminalTab } from './terminal-tab';
import './uniform.css';
import './pc.css';

export const PopSettingsScreen = () => {
  const { search } = useLocation();
  const tab = popSettingsTabOf(search);
  const { warehouseId } = usePopIdentity();
  const isPc = usePopViewMode(warehouseId) === 'pc';

  return (
    <PuScreen className={puCx('settings-u', isPc && 'is-pc pu-compact')}>
      {tab === 'printer' ? <PrinterTab hasKeypad={!isPc} /> : <TerminalTab hasKeypad={!isPc} />}
    </PuScreen>
  );
};
