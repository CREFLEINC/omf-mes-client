import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoFacts, InfoLong } from '../../patterns/info-facts';

const t = messages.dispositionRequest;

export interface ConfirmSummary {
  lotNo: string;
  item: string;
  qty: string;
  nonconformanceNo: string | null;
  severity: string | null;
  description: string | null;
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
        <span className="disposition-request-confirm-note">{t.confirm.irreversible}</span>
        <span className="confirm-foot-actions">
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button onClick={onConfirm}>{t.confirm.submit}</Button>
        </span>
      </div>
    }
  >
    <div className="disposition-request-confirm">
      <InfoFacts
        rows={[
          [{ label: t.fields.lotNo, value: summary.lotNo }],
          [
            { label: t.confirm.item, value: summary.item },
            { label: t.fields.requestedQty, value: summary.qty },
            ...(summary.nonconformanceNo === null
              ? []
              : [{ label: t.fields.nonconformanceNo, value: summary.nonconformanceNo }]),
            ...(summary.severity === null
              ? []
              : [{ label: t.fields.severity, value: summary.severity }]),
          ],
        ]}
      />
      {summary.description !== null && (
        <InfoLong label={t.fields.description} value={summary.description} />
      )}
      <p>
        {summary.nonconformanceNo === null ? t.confirm.registerAndRequest : t.confirm.requestOnly}
      </p>
    </div>
  </Dialog>
);
