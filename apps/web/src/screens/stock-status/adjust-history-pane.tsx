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
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import {
  stockAdjustKeys,
  useRequestAdjustmentApproval,
  usePostStockAdjustment,
} from '../stock-adjust/queries';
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

export interface AdjustHistoryScope {
  warehouseId?: number;
  locationId?: number;
  itemId?: number;
  lotId?: number;
}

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
  focus: { inventoryAdjustmentId: number; inventoryAdjustmentNo: string } | null;
  onClearFocus: () => void;
}

export const AdjustHistoryPane = ({
  scope,
  itemTypeCode,
  focus,
  onClearFocus,
}: AdjustHistoryPaneProps) => {
  const [pendingOnly, setPendingOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<ListPageSize>(PAGE_SIZE);
  const [pickedId, setPickedId] = useState<number | null>(null);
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
        {(pendingOnly || (pendingCount !== undefined && pendingCount > 0)) && (
          <div className="po-board-list-head stock-adjust-list-head">
            <span className="stock-adjust-list-actions">
              {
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
              }
            </span>
          </div>
        )}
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
    toast.show({ variant: 'success', description: message });
    void queryClient.invalidateQueries({ queryKey: balanceKeys.all });
    void queryClient.invalidateQueries({ queryKey: transactionKeys.listAll });
    void queryClient.invalidateQueries({ queryKey: ['stock-status-adjust'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory-counts'] });
    void queryClient.invalidateQueries({ queryKey: stockAdjustKeys.varianceLinesAll });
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
      render: (line) => names.locations.get(line.locationId) ?? EMPTY,
    },
    {
      key: 'lot',
      header: t.lines.lot,
      width: '160px',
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
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  return (
    <>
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
            {actions === 'waiting' &&
              approval.kind === 'ready' &&
              approval.detail.request.isMyTurn && (
                <Button
                  size="sm"
                  variant="outlined"
                  onClick={() => {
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
