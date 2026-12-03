import {
  AlertBanner,
  Button,
  Chip,
  EmptyState,
  Icon,
  SkeletonText,
  Table,
  type Column,
  useToast,
  type SortState,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { useRequestAdjustmentApproval, usePostStockAdjustment } from '../stock-adjust/queries';
import { adjustReasonName, useAdjustReasonLookup } from '../stock-adjust/reason-options';
import { formatDateTime } from '../stock-adjust/types';
import {
  AdjustConfirmDialog,
  type ConfirmKind,
  type ConfirmPayload,
} from './adjust-confirm-dialog';
import { describeFollowUpError } from './adjust-dialog';
import {
  approvalStateOf,
  useAdjustHistoryDetail,
  useAdjustHistoryList,
  useApprovalStates,
  useLineNames,
  type AdjustHistoryQuery,
  type ApprovalState,
} from './adjust-queries';
import { DetailBlock, InfoTable, PickEmpty } from './detail-block';
import { LIST_PAGE_SIZES, PAGE_SIZE, type ListPageSize } from './filters';
import { useItemNames, useUomOptions } from './lookups';
import { PageNav } from './page-nav';
import { toPageView } from './pagination';
import { balanceKeys, transactionKeys } from './queries';

const t = messages.stockStatus.adjustHistory;
const ta = messages.stockStatus.adjust;
const EMPTY = messages.stockStatus.values.empty;

type InventoryAdjustment = components['schemas']['InventoryAdjustment'];
type InventoryAdjustmentLine = components['schemas']['InventoryAdjustmentLine'];

/** 고른 재고의 축 — 목록이 이 축에 맞는 줄이 하나라도 있는 전표를 고르고(명세 3-1 표), 상세가 맞은 줄을 강조한다. */
export interface AdjustHistoryScope {
  warehouseId?: number;
  locationId?: number;
  itemId?: number;
  lotId?: number;
}

/** 표의 열 → 계약 `sort` 값(omf-all-around#394). */
const SORT_FIELD: Readonly<Record<string, 'inventoryAdjustmentNo' | 'reasonCode' | 'adjustedAt'>> =
  {
    no: 'inventoryAdjustmentNo',
    reason: 'reasonCode',
    posted: 'adjustedAt',
  };

const toAdjustSort = (sort: SortState): NonNullable<AdjustHistoryQuery['sort']> => {
  const field = SORT_FIELD[sort.key] ?? 'adjustedAt';

  return `${field},${sort.direction === 'ascending' ? 'asc' : 'desc'}`;
};

const matchesScope = (scope: AdjustHistoryScope, line: InventoryAdjustmentLine): boolean =>
  (scope.locationId === undefined || line.locationId === scope.locationId) &&
  (scope.itemId === undefined || line.itemId === scope.itemId) &&
  (scope.lotId === undefined || line.lotId === scope.lotId);

/** 결재가 없는 전표는 뜻대로 가른다 — 이미 반영됐으면 「결재 없이 반영」, 아직이면 「미상신」(사용자 지시 2026-12-03). */
const approvalLabel = (state: ApprovalState, isPosted: boolean): string => {
  switch (state.kind) {
    case 'none':
      return (isPosted ? t.approval.postedWithoutApproval : t.approval.notSubmitted) ?? EMPTY;
    case 'loading':
      return t.approval.loading ?? EMPTY;
    case 'failed':
      return t.approval.unknown ?? EMPTY;
    case 'ready':
      return t.approval[state.detail.request.statusCode] ?? state.detail.request.statusCode;
  }
};

const approvalTone = (state: ApprovalState): 'success' | 'warning' | 'error' | 'idle' => {
  if (state.kind !== 'ready') return 'idle';
  if (state.detail.request.statusCode === 'APPROVED') return 'success';
  if (state.detail.request.statusCode === 'REJECTED') return 'error';

  return 'warning';
};

/**
 * 전표 상태별로 할 수 있는 일(명세 4-2).
 *
 * | 전표 | 결재 | 단추 |
 * | --- | --- | --- |
 * | 전기 전 | 없음 | [조정 상신] · [승인 없이 전기] |
 * | 전기 전 | 결재 중 | 없음 — 「결재함에서 승인을 기다리고 있습니다」 |
 * | 전기 전 | 승인 | [재고 전기] |
 * | 전기 전 | 반려 | [조정 상신] (다시 올리기) |
 * | 전기 완료 | — | 없음 |
 */
export type AdjustActions = 'submitOrPost' | 'waiting' | 'post' | 'resubmit' | 'none';

export const actionsOf = (
  adjustment: InventoryAdjustment,
  approval: ApprovalState,
): AdjustActions => {
  if (adjustment.adjustedAt !== null && adjustment.adjustedAt !== undefined) return 'none';
  if (approval.kind === 'none') return 'submitOrPost';
  if (approval.kind !== 'ready') return 'none';

  switch (approval.detail.request.statusCode) {
    case 'PENDING':
      return 'waiting';
    case 'APPROVED':
      return 'post';
    case 'REJECTED':
      return 'resubmit';
    default:
      return 'none';
  }
};

export interface AdjustHistoryPaneProps {
  scope: AdjustHistoryScope;
  itemTypeCode: string[];
  /** [조정 이력에서 보기]로 들어오면 그 전표 하나를 바로 연다(명세 4-1 「전표번호로 열기」). */
  focus: { inventoryAdjustmentId: number; inventoryAdjustmentNo: string } | null;
  onClearFocus: () => void;
  /** [재고조정] 단추 — 조정 관리 탭의 목록 제목 줄 오른쪽 끝에 둔다(사용자 지시 2026-12-03). */
  adjustAction?: ReactNode;
}

export const AdjustHistoryPane = ({
  scope,
  itemTypeCode,
  focus,
  onClearFocus,
  adjustAction,
}: AdjustHistoryPaneProps) => {
  const [pendingOnly, setPendingOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<ListPageSize>(PAGE_SIZE);
  const [pickedId, setPickedId] = useState<number | null>(null);
  /* 열 정렬 — 고르지 않으면 서버 기본(최근 등록이 위 · 사용자 지시 2026-12-03). */
  const [sort, setSort] = useState<SortState | null>(null);
  const selectedId = focus?.inventoryAdjustmentId ?? pickedId;

  const query: AdjustHistoryQuery | null =
    focus !== null
      ? null
      : {
          ...scope,
          itemTypeCode,
          ...(pendingOnly ? { statusCode: 'REGISTERED' as const } : {}),
          ...(sort === null ? {} : { sort: toAdjustSort(sort) }),
          ...(page > 1 ? { page } : {}),
          ...(size === PAGE_SIZE ? {} : { size }),
        };
  const list = useAdjustHistoryList(query);
  /* 「재고 미반영만 보기 N건」의 건수 — 같은 범위의 미반영 전표 수(사용자 지시 2026-12-03). */
  const pendingCount = useAdjustHistoryList(
    focus !== null ? null : { ...scope, itemTypeCode, statusCode: 'REGISTERED' },
  ).data?.page.total;
  const items = list.data?.items ?? [];
  const reasons = useAdjustReasonLookup();
  const detail = useAdjustHistoryDetail(selectedId);
  const approvals = useApprovalStates([
    ...items.map((item) => item.approvalRequestId ?? null),
    detail.data?.inventoryAdjustment.approvalRequestId ?? null,
  ]);

  const columns: Column<InventoryAdjustment>[] = [
    {
      key: 'no',
      header: t.table.no,
      width: '170px',
      align: 'center',
      sortable: true,
      render: (row) => (
        <button
          type="button"
          className={`link-cell ${ROW_PICK_CLASS}`}
          aria-current={row.inventoryAdjustmentId === selectedId ? 'true' : undefined}
          onClick={() => {
            setPickedId((current) =>
              current === row.inventoryAdjustmentId ? null : row.inventoryAdjustmentId,
            );
          }}
        >
          {row.inventoryAdjustmentNo}
        </button>
      ),
    },
    {
      key: 'reason',
      header: t.table.reason,
      width: '160px',
      /* 조정 사유만 왼쪽, 나머지는 가운데(사용자 지시 2026-12-03). */
      align: 'start',
      sortable: true,
      render: (row) => adjustReasonName(reasons, row.reasonCode),
    },
    {
      key: 'approval',
      header: t.table.approval,
      width: '110px',
      align: 'center',
      render: (row) => {
        const state = approvalStateOf(approvals, row.approvalRequestId);

        return (
          <Chip variant="status" size="sm" status={approvalTone(state)}>
            {approvalLabel(state, row.adjustedAt !== null && row.adjustedAt !== undefined)}
          </Chip>
        );
      },
    },
    {
      key: 'posted',
      header: t.table.posted,
      width: '150px',
      align: 'center',
      sortable: true,
      render: (row) =>
        row.adjustedAt === null || row.adjustedAt === undefined
          ? t.notPosted
          : formatDateTime(row.adjustedAt),
    },
  ];
  const ordered = useColumnOrder('omf-mes:stock-status:columns:adjust-history:order', columns);
  const resizable = useColumnWidths('omf-mes:stock-status:columns:adjust-history', ordered);
  const fit = useFitColumns(resizable.columns);

  const listSection = () => {
    if (focus !== null) {
      return (
        <p className="iqc-inspection-action-note" data-tone="info" role="status">
          <Icon name="info" size={16} aria-hidden />
          {t.focusOnly(focus.inventoryAdjustmentNo)}
          <Button size="sm" variant="text" onClick={onClearFocus}>
            {t.clearFocus}
          </Button>
        </p>
      );
    }

    return (
      <>
        {/*
         * 「조정 목록 N건」 제목 — 「재고 잔액 목록 N건」과 같은 글꼴 · 건수 모양. 「재고 미반영만 보기」는 제목 줄 오른쪽 끝의
         * 라벨로 누르는 즉시 건다(사용자 지시 2026-12-03 — 검사 조회 판정 라벨과 같은 모양).
         */}
        <div className="po-board-list-head stock-adjust-list-head">
          <h3 className="pane-title">{t.listTitle}</h3>
          {list.data !== undefined && (
            <span className="po-board-list-count">{t.listCount(list.data.page.total)}</span>
          )}
          <span className="stock-adjust-list-actions">
            {/* 0건이면 라벨을 두지 않는다 — 켜 둔 채 0건이 되면 끌 수 있게 남긴다(사용자 지시 2026-12-03). */}
            {(pendingOnly || (pendingCount !== undefined && pendingCount > 0)) && (
              <Chip
                className="stock-adjust-pending-chip"
                variant="filter"
                size="sm"
                selected={pendingOnly}
                aria-pressed={pendingOnly}
                onSelectedChange={() => {
                  setPendingOnly((current) => !current);
                  setPage(1);
                  setPickedId(null);
                }}
              >
                {pendingCount === undefined ? t.pendingOnly : t.pendingOnlyCount(pendingCount)}
              </Chip>
            )}
            {(pendingOnly || (pendingCount !== undefined && pendingCount > 0)) &&
              adjustAction !== undefined &&
              adjustAction !== null && (
                <span className="stock-adjust-list-divider" aria-hidden="true" />
              )}
            {adjustAction}
          </span>
        </div>
        {list.isError ? (
          <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
        ) : list.isPending ? (
          <div role="status" aria-label={t.table.label}>
            <SkeletonText lines={3} />
          </div>
        ) : (
          <>
            <div
              ref={fit.ref}
              className="wide-table stock-adjust-history-table"
              style={resizable.style}
              {...rowPickHandlers}
            >
              <Table
                density="compact"
                aria-label={t.table.label}
                columns={fit.columns}
                rows={items}
                sort={sort}
                onSortChange={(next) => {
                  setSort(next);
                  setPage(1);
                  setPickedId(null);
                }}
                getRowId={(row) => String(row.inventoryAdjustmentId)}
                empty={<EmptyState size="sm" title={pendingOnly ? t.emptyPending : t.empty} />}
              />
            </div>
            {list.data !== undefined && list.data.page.total > 0 && (
              <PageNav
                view={toPageView(list.data.page, items.length)}
                onChange={(next) => {
                  setPage(next);
                  setPickedId(null);
                }}
                sizes={LIST_PAGE_SIZES}
                onChangeSize={(next) => {
                  setSize(next);
                  setPage(1);
                  setPickedId(null);
                }}
              />
            )}
          </>
        )}
      </>
    );
  };

  return (
    <section
      className="stock-adjust-history"
      aria-label={messages.stockStatus.detailTabs.adjustHistory}
    >
      {listSection()}
      {/* 목록이 0건이면 고를 전표가 없다 — 「고른 전표가 없습니다」는 두지 않는다(사용자 지시 2026-12-03). */}
      {selectedId === null ? (
        items.length === 0 ? null : (
          <PickEmpty title={t.pickTitle} description={t.pickDescription} />
        )
      ) : detail.isError ? (
        <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
      ) : detail.data === undefined ? (
        <div role="status" aria-label={t.detail.info}>
          <SkeletonText lines={3} />
        </div>
      ) : (
        <AdjustmentDetail
          key={detail.data.inventoryAdjustment.inventoryAdjustmentId}
          adjustment={detail.data.inventoryAdjustment}
          lines={detail.data.lines}
          approval={approvalStateOf(approvals, detail.data.inventoryAdjustment.approvalRequestId)}
          reasonName={adjustReasonName(reasons, detail.data.inventoryAdjustment.reasonCode)}
          isMatched={(line) => focus === null && matchesScope(scope, line)}
          onRefresh={() => {
            void detail.refetch();
          }}
        />
      )}
    </section>
  );
};

interface AdjustmentDetailProps {
  adjustment: InventoryAdjustment;
  lines: InventoryAdjustmentLine[];
  approval: ApprovalState;
  reasonName: string;
  isMatched: (line: InventoryAdjustmentLine) => boolean;
  onRefresh: () => void;
}

export const AdjustmentDetail = ({
  adjustment,
  lines,
  approval,
  reasonName,
  isMatched,
  onRefresh,
}: AdjustmentDetailProps) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState<ConfirmKind | null>(null);
  const toast = useToast();
  const id = adjustment.inventoryAdjustmentId;
  const done = (message: string): void => {
    setConfirming(null);
    /* 성공은 오른쪽 아래 짧은 알림으로(사용자 지시 2026-12-03). */
    toast.show({ variant: 'success', description: message });
    /* 전기는 재고를 움직인다 — 현황 목록 · 상세도 다시 읽는다. */
    void queryClient.invalidateQueries({ queryKey: balanceKeys.all });
    void queryClient.invalidateQueries({ queryKey: transactionKeys.listAll });
    void queryClient.invalidateQueries({ queryKey: ['stock-status-adjust'] });
    onRefresh();
  };
  const submit = useRequestAdjustmentApproval({
    inventoryAdjustmentId: id,
    onSuccess: () => {
      done(ta.done.submitted);
    },
  });
  const post = usePostStockAdjustment({
    inventoryAdjustmentId: id,
    onSuccess: () => {
      done(ta.done.posted);
    },
  });
  const isSaving = submit.isSaving || post.isSaving;
  const writeError = submit.error ?? post.error;
  const actions = actionsOf(adjustment, approval);
  const itemNames = useItemNames(lines.map((line) => line.itemId));
  /* 이름 풀이 라벨은 「코드 · 이름」 한 글자열이라 두 열로 다시 가른다. */
  const itemPartsOf = (itemId: number): [string, string] => {
    const label = itemNames.get(itemId)?.entries[0]?.label;

    if (label === undefined) return [EMPTY, EMPTY];

    const [code = EMPTY, ...rest] = label.split(' · '); // ui-check-ignore: C-13 이름 풀이 라벨을 코드와 이름으로 다시 가른다

    return [code, rest.length === 0 ? EMPTY : rest.join(' · ')]; // ui-check-ignore: C-13 이름 안의 가운뎃점은 그대로 둔다
  };
  const names = useLineNames(
    lines.map((line) => line.locationId),
    lines.flatMap((line) => (line.lotId === null || line.lotId === undefined ? [] : [line.lotId])),
  );

  const open = (kind: ConfirmKind): void => {
    submit.reset();
    post.reset();
    setConfirming(kind);
  };

  const confirm = (payload: ConfirmPayload): void => {
    if (payload.kind === 'submit') submit.write({ reason: payload.reason });
    else post.write(payload.post);
  };

  const approvalItems =
    approval.kind === 'ready'
      ? [
          {
            key: 'approvalNo',
            label: t.detail.approvalNo,
            value: approval.detail.request.approvalRequestNo,
          },
          {
            key: 'approver',
            label: t.detail.approver,
            value: approval.detail.steps.map((step) => step.approverName).join(', ') || EMPTY,
          },
          ...approval.detail.steps
            .filter(
              (step) => step.decisionCode === 'REJECTED' && (step.decisionComment ?? '') !== '',
            )
            .map((step) => ({
              key: `reject-${String(step.stepNo)}`,
              label: t.detail.rejectComment,
              value: step.decisionComment ?? '',
              wide: true,
            })),
        ]
      : [];

  const uoms = useUomOptions();
  const lineColumns: Column<InventoryAdjustmentLine>[] = [
    /* 품목은 코드 · 이름 두 열(사용자 지시 2026-12-03). */
    {
      key: 'itemCode',
      header: t.lines.itemCode,
      width: '140px',
      render: (line) => (
        <span
          className="stock-adjust-line-item"
          data-matched={isMatched(line) ? 'true' : undefined}
        >
          {itemPartsOf(line.itemId)[0]}
        </span>
      ),
    },
    {
      key: 'itemName',
      header: t.lines.itemName,
      width: '200px',
      render: (line) => <span className="stock-adjust-nowrap">{itemPartsOf(line.itemId)[1]}</span>,
    },
    {
      key: 'location',
      header: t.lines.location,
      width: '130px',
      align: 'center',
      render: (line) => names.locations.get(line.locationId) ?? EMPTY,
    },
    {
      key: 'lot',
      header: t.lines.lot,
      width: '160px',
      align: 'center',
      render: (line) =>
        line.lotId === null || line.lotId === undefined
          ? EMPTY
          : (names.lots.get(line.lotId) ?? EMPTY),
    },
    {
      key: 'qty',
      header: t.lines.qty,
      width: '110px',
      align: 'end',
      /* 수량에 단위를 붙인다(사용자 지시 2026-12-03). */
      render: (line) => {
        const qty =
          line.adjustmentQty > 0 ? `+${String(line.adjustmentQty)}` : String(line.adjustmentQty);
        const uom = uoms.entries.find((entry) => entry.value === String(line.uomId))?.label;

        return uom === undefined ? qty : `${qty} ${uom}`;
      },
    },
  ];
  const ordered = useColumnOrder('omf-mes:stock-status:columns:adjust-lines:order', lineColumns);
  const resizable = useColumnWidths('omf-mes:stock-status:columns:adjust-lines', ordered);
  /* 칸 글자가 두 줄로 꺾이지 않게(사용자 지시 2026-12-03) — 넘치면 표가 옆으로 밀린다. */
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  return (
    <>
      {/* 목록과 전표 정보 사이 가는 선(사용자 지시 2026-12-03). */}
      <DetailBlock
        title={t.detail.info}
        divided
        actions={
          <div className="stock-status-lot-actions">
            {(actions === 'submitOrPost' || actions === 'resubmit') && (
              <Button
                size="sm"
                leadingIcon={<Icon name="send" size={18} />}
                // ui-check-ignore: C-4 보내는 중에만 잠긴다 — 누른 단추가 진행 표시를 한다
                disabled={isSaving}
                onClick={() => {
                  open('resubmit');
                }}
              >
                {ta.submit}
              </Button>
            )}
            {actions === 'submitOrPost' && (
              <Button
                size="sm"
                variant="outlined"
                // ui-check-ignore: C-4 보내는 중에만 잠긴다 — 누른 단추가 진행 표시를 한다
                disabled={isSaving}
                onClick={() => {
                  open('post');
                }}
              >
                {ta.postWithoutApproval}
              </Button>
            )}
            {actions === 'post' && (
              <Button
                size="sm"
                leadingIcon={<Icon name="check" size={18} />}
                // ui-check-ignore: C-4 보내는 중에만 잠긴다 — 누른 단추가 진행 표시를 한다
                disabled={isSaving}
                onClick={() => {
                  open('postApproved');
                }}
              >
                {ta.post}
              </Button>
            )}
            {actions === 'waiting' && (
              <p className="iqc-inspection-action-note" data-tone="info" role="status">
                <Icon name="info" size={16} aria-hidden />
                {t.waiting}
              </p>
            )}
            {/* 지금 결재할 차례인 사람에게만 [결재함 이동](사용자 지시 2026-12-03). */}
            {actions === 'waiting' &&
              approval.kind === 'ready' &&
              approval.detail.request.isMyTurn && (
                <Button
                  size="sm"
                  variant="outlined"
                  onClick={() => {
                    /* 화면은 app/ 을 가져오지 않는다(의존 규칙) — 알림 센터 `target-link` 와 같은 주소다. */
                    void navigate(
                      `/approval/inbox?rq=${String(approval.detail.request.approvalRequestId)}`,
                    );
                  }}
                >
                  {t.openInbox}
                </Button>
              )}
          </div>
        }
      >
        {/* 전기 거절 · 상신 거절 — 서버 문구를 그대로 상세에 보인다(명세 4-2 「전기 거절」 · 4-3). */}
        {confirming === null && writeError !== null && (
          <div className="banner-slot">
            <AlertBanner variant="error">{describeFollowUpError(writeError)}</AlertBanner>
          </div>
        )}
        <InfoTable
          label={t.detail.info}
          items={[
            {
              key: 'no',
              label: t.detail.no,
              value: <strong>{adjustment.inventoryAdjustmentNo}</strong>,
            },
            { key: 'reason', label: t.detail.reason, value: reasonName },
            {
              key: 'posted',
              label: t.detail.posted,
              value:
                adjustment.adjustedAt === null || adjustment.adjustedAt === undefined
                  ? t.notPosted
                  : formatDateTime(adjustment.adjustedAt),
            },
            {
              key: 'approval',
              label: t.detail.approval,
              value: (
                <Chip variant="status" size="sm" status={approvalTone(approval)}>
                  {approvalLabel(
                    approval,
                    adjustment.adjustedAt !== null && adjustment.adjustedAt !== undefined,
                  )}
                </Chip>
              ),
            },
            ...approvalItems,
          ]}
        />
      </DetailBlock>

      <DetailBlock title={t.detail.lines} divided>
        <div ref={fit.ref} className="stock-status-row-detail-table" style={resizable.style}>
          <Table
            density="compact"
            aria-label={t.detail.lines}
            columns={fit.columns}
            rows={lines}
            getRowId={(line) => String(line.inventoryAdjustmentLineId)}
          />
        </div>
      </DetailBlock>

      {confirming !== null && (
        <AdjustConfirmDialog
          kind={confirming}
          adjustmentNo={adjustment.inventoryAdjustmentNo}
          isSaving={isSaving}
          banner={
            writeError === null ? null : (
              <div className="banner-slot">
                <AlertBanner variant="error">{describeFollowUpError(writeError)}</AlertBanner>
              </div>
            )
          }
          onConfirm={confirm}
          onClose={() => {
            if (!isSaving) setConfirming(null);
          }}
        />
      )}
    </>
  );
};
