import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CountPane } from './count-pane';

const ts = messages.stocktaking.inStatus;

export interface CountHistoryDialogProps {
  warehouseId: number;
  warehouseLabel: string;
  onClose: () => void;
}

export const CountHistoryDialog = ({
  warehouseId,
  warehouseLabel,
  onClose,
}: CountHistoryDialogProps) => (
  <Dialog
    className="dialog-icon-count-history stock-status-count-history-dialog"
    open
    size="lg"
    title={ts.historyTitle(warehouseLabel)}
    onClose={onClose}
    footer={
      <Button variant="outlined" onClick={onClose}>
        {messages.common.close}
      </Button>
    }
  >
    <CountPane warehouseId={warehouseId} warehouseLabel={warehouseLabel} />
  </Dialog>
);
