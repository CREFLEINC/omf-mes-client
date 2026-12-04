import { EmptyState, SkeletonText, type Column } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { PageNav, type PageSize } from '../../patterns/page-nav';
import { ErpListTable } from '../erp-item/erp-data-parts';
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

/** 재고 미반영 전표를 한 번에 넉넉히 읽는다 — 반려 여부는 전표마다 결재를 읽어야 알 수 있어 화면이 거른다(서버 쪽 크기 상한 200). */
const SCAN_SIZE = 200;
/** 보이는 목록의 한 쪽 줄 수 — 「재고 직접 등록」 탭과 같다(omf-all-around#405). */
const DEFAULT_VIEW_SIZE: PageSize = 20;

/**
 * [반려 건 재상신] 창의 「재고조정」 탭(omf-all-around#400) — 메뉴 범위(품목유형)의 재고 미반영 조정 전표 중 마지막 결재가
 * 반려인 것만 모은다. 재고실사 차이 조정도 같은 재고조정 결재라 함께 보이고 「구분」으로 가른다.
 *
 * 전표를 고르면 「조정 관리」 탭과 **같은 상세**(`AdjustmentDetail`)가 아래에 선다 — 반려 의견 · 조정 품목과 [조정 상신]
 * (확인 창 · 상신 사유)이 그대로다. 다시 올리면 결재가 「결재 중」이 되어 목록에서 빠진다.
 */
export const RejectedAdjustPanel = ({ itemTypeCode }: { itemTypeCode: string[] }) => {
  const [page, setPage] = useState(1);
  const [pickedId, setPickedId] = useState<number | null>(null);
  /* 반려 여부는 화면이 거르므로 쪽 넘김도 거른 목록 위에서 한다 — 「재고 직접 등록」 탭과 같은 쪽 넘김 줄(omf-all-around#405). */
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
    { key: 'inventoryAdjustmentNo', header: t.no, width: '170px', align: 'center' },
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
      render: (row) => adjustReasonName(reasons, row.reasonCode),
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
      <ErpListTable
        label={t.listLabel}
        storageKey="omf-mes:stock-status:columns:rejected-adjust:v1"
        className="erp-data-list-static"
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
