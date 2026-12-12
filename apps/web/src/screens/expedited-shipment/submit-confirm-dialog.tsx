import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { InfoFacts } from '../../patterns/info-facts';

const t = messages.expeditedShipment.confirm;
const lotFields = messages.expeditedShipment.lot.fields;
const targetFields = messages.expeditedShipment.target.fields;

export interface SubmitConfirmDialogProps {
  lotNo: string;
  shipmentRequestNo: string;
  qty: string;
  banner: ReactNode;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const SubmitConfirmDialog = ({
  lotNo,
  shipmentRequestNo,
  qty,
  banner,
  isSubmitting,
  onClose,
  onConfirm,
}: SubmitConfirmDialogProps) => (
  <Dialog
    className="dialog-icon-send"
    closeOnBackdropClick={false}
    footer={
      <>
        <Button disabled={isSubmitting} variant="outlined" onClick={onClose}>
          {t.cancel}
        </Button>
        <Button loading={isSubmitting} variant="filled" onClick={onConfirm}>
          {t.confirm}
        </Button>
      </>
    }
    open
    showCloseButton={false}
    title={t.title}
    onClose={() => {
      if (!isSubmitting) onClose();
    }}
  >
    {banner === null || banner === undefined ? null : <div>{banner}</div>}
    <div className="users-roles-worker-dialog">
      <InfoFacts
        rows={[
          [{ label: lotFields.lotNo, value: lotNo, isKey: true }],
          [
            { label: targetFields.shipmentRequestNo, value: shipmentRequestNo },
            { label: targetFields.qty, value: qty },
          ],
        ]}
      />
      <p>{t.question}</p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
        <Icon name="warning" size={16} aria-hidden />
        {t.irreversible}
      </p>
      <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
        <Icon name="info" size={16} aria-hidden />
        {t.unconfirmedNote}
      </p>
    </div>
  </Dialog>
);
