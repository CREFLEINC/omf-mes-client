import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoFacts } from '../../patterns/info-facts';

const t = messages.disposalIssue;

export type PostReasonSummary = { kind: 'known'; firstLine: string } | { kind: 'unread' };

export interface PostSummary {
  goodsIssueNo: string;
  lineCount: number;
  totalQtyText: string;
  reason: PostReasonSummary;
  isJudgePending: boolean;
  hasPostedLine: boolean;
}

export interface PostConfirmDialogProps {
  summary: PostSummary;
  onConfirm: () => void;
  onClose: () => void;
}

export const PostConfirmDialog = ({ summary, onConfirm, onClose }: PostConfirmDialogProps) => (
  <Dialog
    className="dialog-icon-check"
    open
    onClose={onClose}
    size="md"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.dialog.postTitle}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {t.actions.keepReviewing}
        </Button>
        <Button onClick={onConfirm}>{t.actions.confirmPost}</Button>
      </>
    }
  >
    <InfoFacts
      rows={[
        [{ label: t.issueSummary.goodsIssueNo, value: summary.goodsIssueNo, isKey: true }],
        [{ label: t.issueLineTable.issueQty, value: summary.totalQtyText }],
      ]}
    />

    <p>{t.dialog.lineCount(summary.lineCount)}</p>

    {summary.reason.kind === 'known' && (
      <section aria-label={t.dialog.postReasonFirstLine}>
        <p className="field-label">{t.dialog.postReasonFirstLine}</p>
        <p>{summary.reason.firstLine}</p>
      </section>
    )}

    <p>{t.dialog.postDeducts}</p>
    <p>{t.dialog.postNoUndo}</p>

    {summary.reason.kind === 'unread' && (
      <p className="field-note">{t.dialog.postProgressUnread}</p>
    )}
    {summary.hasPostedLine && <p className="field-note">{t.dialog.postAlreadyPosted}</p>}
  </Dialog>
);
