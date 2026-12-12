import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoFacts } from '../../patterns/info-facts';

const t = messages.materialIssueRequest;

export interface PublishSummary {
  workOrderNo: string;
  warehouse: string | null;
  sourceWarehouse: string | null;
  destination: string | null;
  requiredAt: string | null;
  lineCount: number;
}

export interface PublishConfirmDialogProps {
  summary: PublishSummary;
  onConfirm: () => void;
  onClose: () => void;
}

export const PublishConfirmDialog = ({
  summary,
  onConfirm,
  onClose,
}: PublishConfirmDialogProps) => (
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
        [{ label: t.confirm.workOrder, value: summary.workOrderNo, isKey: true }],
        [
          ...(summary.warehouse !== null
            ? [{ label: t.confirm.warehouse, value: summary.warehouse }]
            : []),
          ...(summary.sourceWarehouse !== null
            ? [{ label: t.lineTable.sourceWarehouse, value: summary.sourceWarehouse }]
            : []),
          ...(summary.destination !== null
            ? [{ label: t.confirm.destination, value: summary.destination }]
            : []),
          ...(summary.requiredAt !== null
            ? [{ label: t.confirm.requiredAt, value: summary.requiredAt }]
            : []),
          { label: t.confirm.lines, value: t.confirm.lineCount(summary.lineCount) },
        ],
      ]}
    />
  </Dialog>
);
