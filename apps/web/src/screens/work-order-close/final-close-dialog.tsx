import { AlertBanner, Button, Dialog, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { toFinalCloseSummary } from './final-close-model';
import { useWorkOrderFinalClosePreview } from './queries';

const t = messages.workOrderClose.finalClose;

export interface WorkOrderFinalCloseDialogProps {
  workOrderId: number;
  workOrderNo: string;
  cancelled?: boolean;
  banner?: ReactNode;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const WorkOrderFinalCloseDialog = ({
  workOrderId,
  workOrderNo,
  cancelled = false,
  banner,
  isSubmitting,
  onClose,
  onConfirm,
}: WorkOrderFinalCloseDialogProps) => {
  const preview = useWorkOrderFinalClosePreview(workOrderId);
  const summary = preview.data === undefined ? null : toFinalCloseSummary(preview.data);

  return (
    <Dialog
      open
      size="md"
      className="work-order-final-close-dialog dialog-icon-lock"
      title={t.dialog.title(workOrderNo)}
      onClose={isSubmitting ? () => undefined : onClose}
      footer={
        <div className="work-order-close-actions">
          <Button variant="outlined" disabled={isSubmitting} onClick={onClose}>
            {t.dialog.cancel}
          </Button>
          <Button loading={isSubmitting} onClick={onConfirm}>
            {t.dialog.confirm}
          </Button>
        </div>
      }
    >
      <div className="work-order-final-close-dialog-body">
        <AlertBanner variant="warning">
          <p>{cancelled ? t.cancelled.lead : t.lead}</p>
        </AlertBanner>
        {cancelled ? null : summary !== null ? (
          <ul className="work-order-final-close-summary">
            {summary.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : preview.isError ? (
          <p className="field-note">{t.dialog.previewUnavailable}</p>
        ) : (
          <div role="status" aria-label={t.loading}>
            <SkeletonText lines={2} />
          </div>
        )}
        {banner}
      </div>
    </Dialog>
  );
};
