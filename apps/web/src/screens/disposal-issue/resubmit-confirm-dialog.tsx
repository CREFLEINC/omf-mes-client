import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoFacts } from '../../patterns/info-facts';
import { toVisibleLine } from './approval-progress-pane';
import { toReasonLines } from './types';

const t = messages.disposalIssue;

export interface ResubmitSummary {
  goodsIssueNo: string;
  lineCount: number;
  totalQtyText: string;
  reason: string;
  reasonFirstLine: string;
}

export interface ResubmitConfirmDialogProps {
  summary: ResubmitSummary;
  onConfirm: () => void;
  onClose: () => void;
}

export const ResubmitConfirmDialog = ({
  summary,
  onConfirm,
  onClose,
}: ResubmitConfirmDialogProps) => (
  <Dialog
    className="dialog-icon-send"
    open
    onClose={onClose}
    size="md"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.dialog.resubmitTitle}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {t.actions.keepEditing}
        </Button>
        <Button onClick={onConfirm}>{t.actions.confirmSubmit}</Button>
      </>
    }
  >
    <p>{t.dialog.resubmitLead}</p>

    <InfoFacts
      rows={[
        [{ label: t.issueSummary.goodsIssueNo, value: summary.goodsIssueNo, isKey: true }],
        [{ label: t.issueLineTable.issueQty, value: summary.totalQtyText }],
      ]}
    />

    <p>{t.dialog.lineCount(summary.lineCount)}</p>

    <section aria-label={t.dialog.reasonFull}>
      <p className="field-label">{t.dialog.reasonFull}</p>
      {toReasonLines(summary.reason).map((line, index) => (
        <p key={`${String(index)}:${line}`}>{toVisibleLine(line)}</p>
      ))}
    </section>

    <section aria-label={t.dialog.reasonFirstLine}>
      <p className="field-label">{t.dialog.reasonFirstLine}</p>
      <p>{summary.reasonFirstLine}</p>
    </section>

    <p>{t.dialog.submitEffects}</p>
    <p>{t.dialog.submitNoUndo}</p>
  </Dialog>
);
