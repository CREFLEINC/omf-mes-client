import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoFacts } from '../../patterns/info-facts';

const t = messages.returnReceipt;

export interface ConfirmSummary {
  shipmentNo: string | null;
  lines: string;
  total: string | null;
  destination: string;
  reason: string | null;
}

export interface ConfirmDialogProps {
  summary: ConfirmSummary;
  onConfirm: () => void;
  onClose: () => void;
}

export const ConfirmDialog = ({ summary, onConfirm, onClose }: ConfirmDialogProps) => (
  <Dialog
    className="dialog-icon-send"
    open
    onClose={onClose}
    size="md"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.confirm.title}
    footer={
      <div className="confirm-foot">
        <span className="return-receipt-confirm-note">{t.confirm.irreversible}</span>
        <span className="confirm-foot-actions">
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button onClick={onConfirm}>{t.confirm.submit}</Button>
        </span>
      </div>
    }
  >
    <InfoFacts
      rows={[
        [{ label: t.confirm.shipment, value: summary.shipmentNo ?? t.confirm.noShipment }],
        [
          { label: t.panes.lines, value: summary.lines },
          ...(summary.total === null ? [] : [{ label: t.fields.returnQty, value: summary.total }]),
          { label: t.confirm.destination, value: summary.destination },
          ...(summary.reason === null ? [] : [{ label: t.fields.reason, value: summary.reason }]),
          { label: t.fields.lotStatus, value: t.confirm.holdNote },
        ],
      ]}
    />
  </Dialog>
);
