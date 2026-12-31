import { Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Button } from './button';
import type { ScanField } from './use-scan-field';
import './confirm-dialog.css';

const t = messages.common.rescan;

export interface ScanReplaceDialogProps {
  field: ScanField;
  format?: (value: string) => string;
}

export const ScanReplaceDialog = ({ field, format }: ScanReplaceDialogProps) => {
  const show = (value: string) => (format === undefined ? value : format(value));

  return (
    <Dialog
      open={field.pending !== null}
      onClose={field.dismissPending}
      title={t.title}
      size="sm"
      className="confirm-dialog"
      closeOnBackdropClick={false}
      footer={
        <>
          <Button
            variant="outlined"
            size="lg"
            className="confirm-dialog__action"
            onClick={field.dismissPending}
          >
            {t.keep}
          </Button>
          <Button
            variant="filled"
            size="lg"
            className="confirm-dialog__action"
            onClick={field.acceptPending}
          >
            {t.replace}
          </Button>
        </>
      }
    >
      {t.body(show(field.applied ?? ''), show(field.pending ?? ''))}
    </Dialog>
  );
};
