import type { WarehouseMovementDocument } from '@omf-mes/api-client';
import { Button, Dialog, Icon, TextArea, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { formatBaseQty } from '../../patterns/package-qty';
import { Select } from '../../patterns/select';
import { plantMinute } from '../production-warehouse-replenishment/types';
import { useCancelReceipt } from './queries';

const t = messages.warehouseMovement.receiptCancel;

const REASON_MAX = 500;

export interface ReceiptCancelDialogProps {
  document: WarehouseMovementDocument;
  shopfloorReceiptId: number;
  versionNo: number;
  uomCode: string;
  onClose: () => void;
}

export const ReceiptCancelDialog = ({
  document,
  shopfloorReceiptId,
  versionNo,
  uomCode,
  onClose,
}: ReceiptCancelDialogProps) => {
  const toast = useToast();
  const reasonId = useId();
  const pickId = useId();
  const receipts = document.shopfloorReceipts ?? [];
  const [pickedId, setPickedId] = useState(shopfloorReceiptId);
  const picked = receipts.find((receipt) => receipt.shopfloorReceiptId === pickedId);
  const target =
    picked === undefined
      ? { shopfloorReceiptId, versionNo }
      : { shopfloorReceiptId: picked.shopfloorReceiptId, versionNo: picked.versionNo };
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
              cancel.write({ ...target, cancelReason: trimmed });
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
        {receipts.length > 1 ? t.pickedOnly : t.wholeDocument(document.documentNo)}
      </p>
      {receipts.length > 1 ? (
        <div className="movement-receipt-cancel-reason">
          <label htmlFor={pickId} className="movement-reason-label">
            {t.pick}
          </label>
          <Select
            id={pickId}
            plain
            value={String(target.shopfloorReceiptId)}
            options={receipts.map((receipt) => ({
              value: String(receipt.shopfloorReceiptId),
              label: t.pickOption(
                receipt.shopfloorReceiptNo,
                plantMinute(receipt.receivedAt),
                formatBaseQty(receipt.receivedQty, uomCode),
              ),
            }))}
            onChange={(value) => {
              cancel.reset();
              setPickedId(Number(value));
            }}
          />
        </div>
      ) : null}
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
