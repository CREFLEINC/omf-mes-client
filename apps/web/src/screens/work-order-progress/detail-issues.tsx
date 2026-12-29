import { AlertBanner, Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { Link } from 'react-router';

import { hasShortage, requestShortageQty } from './detail-inputs-model';
import { issueRequestHref, materialReadinessHref } from './detail-links';
import { DetailTable } from './detail-table';
import type { WorkOrderIssueRequest } from './detail-tab-queries';
import { STATUS_TONE, statusLabel } from '../material-issue-status/status';
import { formatQtyNumber } from '../work-order-close/final-close-model';

const t = messages.workOrderProgress.detail.issueRequests;
const columns = messages.materialIssueStatus.columns;
const blank = messages.workOrderProgress.list.blank;

const issueRequestColumns = (workOrderNo: string): Column<WorkOrderIssueRequest>[] => [
  {
    key: 'requestNo',
    header: columns.requestNo,
    width: '160px',
    render: (request) => (
      <Link
        aria-label={t.open(request.issueRequestNo)}
        className="work-order-progress-link"
        to={issueRequestHref(workOrderNo, request.materialIssueRequestId)}
      >
        {request.issueRequestNo}
      </Link>
    ),
  },
  {
    key: 'sourceWarehouse',
    header: columns.sourceWarehouse,
    render: (request) => request.sourceWarehouseName ?? blank,
  },
  {
    key: 'issueWorkDate',
    header: columns.issueWorkDate,
    align: 'center',
    width: '110px',
    render: (request) => request.issueWorkDate ?? blank,
  },
  {
    key: 'status',
    header: columns.status,
    width: '120px',
    render: (request) => {
      const displayStatus = request.displayStatus ?? 'WAITING';

      return (
        <Chip size="sm" status={STATUS_TONE[displayStatus]} variant="status">
          {statusLabel({ displayStatus, closeReasonCode: request.closeReasonCode })}
        </Chip>
      );
    },
  },
  {
    key: 'lineCount',
    header: columns.lineCount,
    align: 'end',
    width: '80px',
    render: (request) => String(request.lineCount ?? 0),
  },
  {
    key: 'shortage',
    header: columns.shortage,
    align: 'end',
    width: '96px',
    render: (request) => {
      const shortage = requestShortageQty(request);

      return shortage > 0 ? (
        <span className="work-order-progress-late">{formatQtyNumber(shortage)}</span>
      ) : (
        ''
      );
    },
  },
];

export interface DetailIssuesProps {
  workOrderId: number;
  workOrderNo: string;
  requests: UseQueryResult<WorkOrderIssueRequest[]>;
}

export const DetailIssues = ({ workOrderId, workOrderNo, requests }: DetailIssuesProps) => (
  <div className="work-order-progress-tab-body">
    {hasShortage(requests.data ?? []) && (
      <AlertBanner variant="info">
        {t.shortageNotice}{' '}
        <Link
          className="work-order-progress-link"
          to={materialReadinessHref(workOrderNo, workOrderId, requests.data?.[0]?.productionDate)}
        >
          {t.openReadiness}
        </Link>
      </AlertBanner>
    )}
    <DetailTable
      title={t.heading}
      storageKey="omf-mes:work-order-progress:columns:issue-requests"
      rows={requests.data ?? []}
      getRowId={(request) => String(request.materialIssueRequestId)}
      loadingText={t.loading}
      emptyText={t.empty}
      isPending={requests.isPending}
      error={requests.error}
      onRetry={() => void requests.refetch()}
      columns={issueRequestColumns(workOrderNo)}
    />
  </div>
);
