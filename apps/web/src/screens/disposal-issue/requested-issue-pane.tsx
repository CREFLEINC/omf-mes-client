import { Button, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { readSubmission } from './approval-progress';
import { LoadErrorBanner } from './load-error-banner';
import { usePartnerNames } from './lookups';
import { describeIssueDestination } from './post-pane';
import { useApprovalRequest, useGoodsIssueDetail } from './queries';
import type { RequestedIssue } from './requested-lots';
import { formatDateTime, type IssueLineView } from './types';

const t = messages.disposalIssue;

export interface RequestedIssuePaneProps {
  requested: RequestedIssue;
  codeName: (key: 'issueType' | 'reason', code: string) => string;
  describeLine: (line: IssueLineView) => string;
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

  const rows: [string, string][] = [
    [t.issueSummary.goodsIssueNo, issue.goodsIssueNo],
    [
      t.requested.approvalStatus,
      approvalText(
        request &&
          (messages.approvalInbox.requestStatusNames[request.statusCode] ?? request.statusCode),
      ),
    ],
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
    <div
      className="bom-parent-box inbound-head"
      role="group"
      aria-label={t.requested.label(issue.goodsIssueNo)}
    >
      <dl className="bom-parent-grid">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p>{t.result.lineCount(detail.data?.lines.length ?? 0)}</p>
      <ul>
        {detail.data?.lines.map((line) => (
          <li key={line.goodsIssueLineId}>{describeLine(line)}</li>
        ))}
      </ul>
      <div className="form-actions">
        <Button variant="outlined" disabled={isLocked} onClick={onOpen}>
          {t.actions.openIssue}
        </Button>
      </div>
    </div>
  );
};
