import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { JSX } from 'react';

const t = messages.workOrderClose.finalClose.adjust.stockConfirm;

export interface StockUnconfirmedConfirmProps {
  lotNo: string;
  qtyText: string;
  availableText: string | null;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const StockUnconfirmedConfirm = ({
  lotNo,
  qtyText,
  availableText,
  isSubmitting,
  onCancel,
  onConfirm,
}: StockUnconfirmedConfirmProps): JSX.Element => (
  <Dialog
    className="dialog-icon-warning"
    open
    size="sm"
    role="alertdialog"
    title={t.title}
    closeOnBackdropClick={false}
    onClose={isSubmitting ? () => undefined : onCancel}
    footer={
      <>
        <Button variant="outlined" disabled={isSubmitting} onClick={onCancel}>
          {t.cancel}
        </Button>
        <Button loading={isSubmitting} onClick={onConfirm}>
          {t.confirm}
        </Button>
      </>
    }
  >
    <p>{t.body}</p>
    <p className="field-note">
      {availableText === null
        ? t.detailUnknown(lotNo, qtyText)
        : t.detail(lotNo, availableText, qtyText)}
    </p>
  </Dialog>
);
