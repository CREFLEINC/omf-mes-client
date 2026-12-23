import { Button, Chip, Icon, SkeletonText, type ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { readSubmission } from './approval-progress';
import { LoadErrorBanner } from './load-error-banner';
import { usePartnerNames } from './lookups';
import { describeIssueDestination } from './post-pane';
import { useApprovalRequest, useGoodsIssueDetail } from './queries';
import type { RequestedIssue } from './requested-lots';
import { formatDateTime, type IssueLineView } from './types';

const t = messages.disposalIssue;

const APPROVAL_TONES: Partial<Record<string, ChipStatus>> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
};

interface RequestedLineText {
  code: string;
  name: string;
  lot: string;
  qty: string;
}

export interface RequestedIssuePaneProps {
  requested: RequestedIssue;
  codeName: (key: 'issueType' | 'reason', code: string) => string;
  describeLine: (line: IssueLineView) => RequestedLineText;
  isLocked: boolean;
  onOpen: () => void;
}

export const RequestedIssuePane = ({
  requested,
  codeName,
  describeLine,
  isLocked,
  onOpen,
}: RequestedIssuePaneProps) => {
  const detail = useGoodsIssueDetail(requested.goodsIssueId, true);
  const issue = detail.data?.issue;
  const submission = readSubmission(issue?.approvalRequestId);
  const approval = useApprovalRequest(submission, true);
  const partnerNames = usePartnerNames((issue?.destinationId ?? null) !== null);

  if (detail.isError) {
    return (
      <LoadErrorBanner
        error={detail.error}
        onRetry={() => {
          void detail.refetch();
        }}
      />
    );
  }

  if (issue === undefined) {
    return (
      <div role="status" aria-label={t.loading.issueDetail}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const request = approval.data?.request;
  const approvalText = (value: string | undefined): string => {
    if (submission.kind === 'notSubmitted') return t.values.notSubmitted;
    if (value !== undefined) return value;

    return approval.isPending && submission.kind === 'submitted'
      ? t.values.referenceLoading
      : t.values.onHandUnknown;
  };

  const approvalStatus = approvalText(
    request &&
      (messages.approvalInbox.requestStatusNames[request.statusCode] ?? request.statusCode),
  );

  const rows: [string, string][] = [
    [t.issueSummary.goodsIssueNo, issue.goodsIssueNo],
    [t.requested.approvalStatus, approvalStatus],
    [t.formFields.issueType, codeName('issueType', issue.issueTypeCode)],
    [t.formFields.sourceDocumentType, t.codeNames.sourceDocumentType.GOODS_RECEIPT ?? ''],
    [
      t.formFields.reason,
      issue.reasonCode === null ? t.values.noReasonCode : codeName('reason', issue.reasonCode),
    ],
    [t.issueSummary.issuedAt, formatDateTime(issue.issuedAt)],
    [t.formFields.disposalPartner, describeIssueDestination(issue, partnerNames)],
    [t.formFields.remarks, requested.remarks === '' ? t.values.empty : requested.remarks],
    [t.formFields.submitReason, approvalText(request?.reason)],
  ];

  return (
    <section
      className="disposal-requested-card"
      role="group"
      aria-label={t.requested.label(issue.goodsIssueNo)}
    >
      <header className="disposal-requested-head">
        <strong>{issue.goodsIssueNo}</strong>
        <Chip size="sm" status={APPROVAL_TONES[request?.statusCode ?? ''] ?? 'idle'}>
          {approvalStatus}
        </Chip>
      </header>

      <div className="bom-parent-box inbound-head">
        <dl className="bom-parent-grid">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <ul className="disposal-requested-items" aria-label={t.requested.items}>
        {detail.data?.lines.map((line) => {
          const text = describeLine(line);

          return (
            <li key={line.goodsIssueLineId}>
              <div className="disposal-requested-item-head">
                <span>{t.requested.items}</span>
                <strong>{text.qty}</strong>
              </div>
              <span>{text.code}</span>
              {text.name !== '' && <span className="disposal-requested-sub">{text.name}</span>}
              <span className="disposal-requested-sub">{t.requested.lot(text.lot)}</span>
            </li>
          );
        })}
      </ul>

      <div className="form-actions">
        <Button
          variant="outlined"
          trailingIcon={<Icon name="chevron_right" size={18} aria-hidden="true" />}
          disabled={isLocked}
          onClick={onOpen}
        >
          {t.requested.openDetail}
        </Button>
      </div>
    </section>
  );
};
