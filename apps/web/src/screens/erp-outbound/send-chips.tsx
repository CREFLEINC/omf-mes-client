import { messages } from '@omf-mes/i18n';

import { HubActions, useHubActionsTarget } from '../../patterns/hub-actions';
import { useSendEnabled } from './queries';

const t = messages.erpOutbound;

export const ERP_OUTBOUND_PATH = '/master-data/erp-outbound';

export const ErpSendState = () => {
  const target = useHubActionsTarget();
  const sendEnabled = useSendEnabled(target !== null);

  if (target === null || sendEnabled === null) return null;

  return (
    <HubActions target={target}>
      <span className="erp-link-state" data-on={sendEnabled ? 'true' : 'false'}>
        {sendEnabled ? t.chips.sendOn : t.chips.sendOff}
      </span>
    </HubActions>
  );
};
