import type { WarehouseMovementDocument } from '@omf-mes/api-client';
import { Button, Dialog, Icon, TextArea, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { useCancelReceipt } from './queries';

const t = messages.warehouseMovement.receiptCancel;

const REASON_MAX = 500;

export interface ReceiptCancelDialogProps {
  document: WarehouseMovementDocument;
  shopfloorReceiptId: number;
  versionNo: number;
  onClose: () => void;
}

export const ReceiptCancelDialog = ({
  document,
  shopfloorReceiptId,
  versionNo,
  onClose,
}: ReceiptCancelDialogProps) => {
  const toast = useToast();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const trimmed = reason.trim();
  const cancel = useCancelReceipt(() => {
    toast.show({ variant: 'success', description: t.done(document.documentNo) });
    onClose();
  });

  return (
    <Dialog
      className="movement-receipt-cancel"
      closeOnBackdropClick={false}
      open
      showCloseButton={false}
      title={t.title}
      onClose={() => {
        if (!cancel.isSaving) onClose();
      }}
      footer={
        <>
          <Button disabled={cancel.isSaving} variant="outlined" onClick={onClose}>
            {t.close}
          </Button>
          <Button
            loading={cancel.isSaving}
            variant="filled"
            onClick={() => {
              setTried(true);
              if (trimmed === '') return;
              cancel.write({ shopfloorReceiptId, versionNo, cancelReason: trimmed });
            }}
          >
            {t.submit}
          </Button>
        </>
      }
    >
      {cancel.error !== null && <SaveErrorBanner error={cancel.error} />}
      <p className="iqc-inspection-action-note" data-tone="warning">
        <Icon name="warning" size={14} aria-hidden />
        {t.wholeDocument(document.documentNo)}
      </p>
      <div className="movement-receipt-cancel-reason">
        <label htmlFor={reasonId} className="movement-reason-label">
          {t.reason}
        </label>
        <TextArea
          id={reasonId}
          placeholder={t.reasonPlaceholder}
          value={reason}
          required
          fullWidth
          rows={3}
          maxLength={REASON_MAX}
          error={tried && trimmed === '' ? t.reasonRequired : undefined}
          onChange={(event) => setReason(event.target.value)}
        />
      </div>
    </Dialog>
  );
};
