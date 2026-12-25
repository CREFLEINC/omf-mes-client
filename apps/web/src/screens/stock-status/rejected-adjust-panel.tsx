import { EmptyState, SkeletonText, type Column } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { PageNav, type PageSize } from '../../patterns/page-nav';
import { adjustReasonName, useAdjustReasonLookup } from '../stock-adjust/reason-options';
import { AdjustmentDetail } from './adjust-history-pane';
import {
  approvalStateOf,
  useAdjustHistoryDetail,
  useAdjustHistoryList,
  useApprovalStates,
} from './adjust-queries';
import { PickEmpty } from './detail-block';

const t = messages.stockStatus.rejected.adjust;

type InventoryAdjustment = components['schemas']['InventoryAdjustment'];

const SCAN_SIZE = 200;
const DEFAULT_VIEW_SIZE: PageSize = 100;

export const RejectedAdjustPanel = ({ itemTypeCode }: { itemTypeCode: string[] }) => {
  const [page, setPage] = useState(1);
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [viewPage, setViewPage] = useState(1);
  const [viewSize, setViewSize] = useState<PageSize>(DEFAULT_VIEW_SIZE);
  const list = useAdjustHistoryList({
    itemTypeCode,
    statusCode: 'REGISTERED',
    ...(page > 1 ? { page } : {}),
    size: SCAN_SIZE,
  });
  const items = list.data?.items ?? [];
  const detail = useAdjustHistoryDetail(pickedId);
  const approvals = useApprovalStates([
    ...items.map((item) => item.approvalRequestId ?? null),
    detail.data?.inventoryAdjustment.approvalRequestId ?? null,
  ]);
  const reasons = useAdjustReasonLookup();

  const isRejected = (row: InventoryAdjustment): boolean => {
    const state = approvalStateOf(approvals, row.approvalRequestId);
    return state.kind === 'ready' && state.detail.request.statusCode === 'REJECTED';
  };
  const isReading = items.some(
    (row) => approvalStateOf(approvals, row.approvalRequestId).kind === 'loading',
  );
  const rejectedRows = items.filter(isRejected);
  const lastViewPage = Math.max(1, Math.ceil(rejectedRows.length / viewSize));
  const shownPage = Math.min(viewPage, lastViewPage);
  const rows = rejectedRows.slice((shownPage - 1) * viewSize, shownPage * viewSize);

  const columns: Column<InventoryAdjustment>[] = [
    { key: 'inventoryAdjustmentNo', header: t.no, width: '170px' },
    {
      key: 'kind',
      header: t.kind,
      width: '150px',
      align: 'center',
      render: (row) =>
        row.inventoryCountId === null || row.inventoryCountId === undefined
          ? t.kindAdjust
          : t.kindCount,
    },
    {
      key: 'reason',
      header: t.reason,
      width: '200px',
      render: (row) => {
        const reason = adjustReasonName(reasons, row.reasonCode);
        return (
          <CutHint className="cut-hint-text" text={reason}>
            {reason}
          </CutHint>
        );
      },
    },
  ];

  if (list.isError) {
    return <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />;
  }
  if (list.isPending || isReading) {
    return (
      <div role="status" aria-label={t.listLabel}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  return (
    <div className="stock-rejected-panel">
      <ListTable
        label={t.listLabel}
        storageKey="omf-mes:stock-status:columns:rejected-adjust:v1"
        scrollX={false}
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.inventoryAdjustmentId)}
        pick={{
          currentId: pickedId === null ? null : String(pickedId),
          onPick: (row) => setPickedId(row.inventoryAdjustmentId),
          onUnpick: () => setPickedId(null),
        }}
        empty={<EmptyState size="sm" title={t.empty} description={t.emptyDescription} />}
      />
      <PageNav
        buttonSize="md"
        meta={{ page: shownPage, size: viewSize, total: rejectedRows.length }}
        onChangePage={(next) => {
          setViewPage(next);
          setPickedId(null);
        }}
        onChangeSize={(next) => {
          setViewSize(next as PageSize);
          setViewPage(1);
          setPickedId(null);
        }}
      />
      {list.data.page.total > SCAN_SIZE && (
        <PageNav
          meta={list.data.page}
          onChangePage={(next) => {
            setPage(next);
            setViewPage(1);
            setPickedId(null);
          }}
        />
      )}
      {rows.length === 0 ? null : pickedId === null ||
        !rows.some((row) => row.inventoryAdjustmentId === pickedId) ? (
        <PickEmpty title={t.pickTitle} description={t.pick} />
      ) : detail.isError ? (
        <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
      ) : detail.data === undefined ? (
        <div role="status" aria-label={t.listLabel}>
          <SkeletonText lines={3} />
        </div>
      ) : (
        <AdjustmentDetail
          key={detail.data.inventoryAdjustment.inventoryAdjustmentId}
          adjustment={detail.data.inventoryAdjustment}
          lines={detail.data.lines}
          approval={approvalStateOf(approvals, detail.data.inventoryAdjustment.approvalRequestId)}
          reasonName={adjustReasonName(reasons, detail.data.inventoryAdjustment.reasonCode)}
          isMatched={() => false}
          onRefresh={() => {
            void detail.refetch();
            void list.refetch();
          }}
        />
      )}
    </div>
  );
};
