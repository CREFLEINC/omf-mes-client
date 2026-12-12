import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoFacts } from '../../patterns/info-facts';

import type { ShipmentRow } from './shipment-types';

const t = messages.shipmentConfirm.confirmDialog;
const shipmentNoLabel = messages.shipmentConfirm.cancelDialog.shipmentNo;

export interface ConfirmDialogProps {
  rows: readonly ShipmentRow[];
  isRunning: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const ConfirmDialog = ({ rows, isRunning, onClose, onConfirm }: ConfirmDialogProps) => {
  const single = rows.length === 1 ? rows[0] : undefined;

  return (
    <Dialog
      className="dialog-icon-check"
      closeOnBackdropClick={false}
      footer={
        <>
          <Button disabled={isRunning} variant="outlined" onClick={onClose}>
            {t.cancel}
          </Button>
          <Button loading={isRunning} variant="filled" onClick={onConfirm}>
            {t.confirm}
          </Button>
        </>
      }
      open
      showCloseButton={false}
      title={t.title}
      onClose={() => {
        if (!isRunning) onClose();
      }}
    >
      <div className="users-roles-worker-dialog">
        {single !== undefined ? (
          <InfoFacts rows={[[{ label: shipmentNoLabel, value: single.shipmentNo, isKey: true }]]} />
        ) : (
          <div className="dialog-scroll">
            <h3 className="field-label">{t.list}</h3>
            <ul>
              {rows.map((row) => (
                <li key={row.shipmentId}>{row.shipmentNo}</li>
              ))}
            </ul>
          </div>
        )}
        <p>{t.question(rows.length)}</p>
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
          <Icon name="warning" size={16} aria-hidden />
          {t.irreversible}
        </p>
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
          <Icon name="info" size={16} aria-hidden />
          {t.erpQueued}
        </p>
      </div>
    </Dialog>
  );
};
