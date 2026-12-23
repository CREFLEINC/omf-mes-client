import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { formatDateTime, type IssueView } from './types';

const t = messages.disposalIssue;

interface SummaryItem {
  key: string;
  label: string;
  value: ReactNode;
}

export interface IssueDetailPaneProps {
  issue: IssueView;
  warehouseName: string;
}

export const describeErp = (erpMessageQueued: boolean | null): string => {
  if (erpMessageQueued === null) return t.values.erpUnknown;

  return erpMessageQueued ? t.values.erpQueued : t.values.erpNotQueued;
};

export const IssueDetailPane = ({ issue, warehouseName }: IssueDetailPaneProps) => {
  const summary: SummaryItem[] = [
    { key: 'goodsIssueNo', label: t.issueSummary.goodsIssueNo, value: issue.goodsIssueNo },
    { key: 'issueType', label: t.issueSummary.issueType, value: issue.issueTypeCode },
    {
      key: 'reason',
      label: t.issueSummary.reason,
      value: issue.reasonCode ?? t.values.noReasonCode,
    },
    { key: 'issuedAt', label: t.issueSummary.issuedAt, value: formatDateTime(issue.issuedAt) },
    { key: 'status', label: t.issueSummary.status, value: issue.statusCode },
    { key: 'warehouse', label: t.issueSummary.warehouse, value: warehouseName },
    { key: 'erp', label: t.issueSummary.erp, value: describeErp(issue.erpMessageQueued) },
  ];

  return (
    <div
      className="bom-parent-box inbound-head disposal-issue-facts"
      role="group"
      aria-label={t.issueSummary.label}
    >
      <dl className="bom-parent-grid">
        {summary.map((item) => (
          <div key={item.key}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
};
