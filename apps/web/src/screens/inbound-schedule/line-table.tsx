import { Button, type Column, EmptyState, SkeletonText, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { formatCustomsClearance } from '../erp-purchase-order/customs-clearance';
import type { ExcessEntry } from './excess-entry';
import { lineExcessesOf } from './excess-match';
import type { ExcessRow } from './excess-types';
import {
  LotDetailCell,
  LotNoCell,
  LotPlaceCell,
  StageChip,
  StageGroupChip,
  TreeGuide,
  TreeToggle,
} from './lot-row';
import { formatDate } from './period';
import { formatQty, OneLine, orEmpty, ReceiptStatusCell, receiptLinesOf } from './receipt-status';
import {
  lineTableRowId,
  linesWithLots,
  lotRowQtyOf,
  presentGroups,
  toLineTableRows,
  type LineTableRow,
} from './stage';
import { sortRows, type SortAccessors } from './table-sort';
import type { InboundLotProgress, InboundScheduleLine, PurchaseOrderSummary } from './types';

const t = messages.inboundSchedule;

export interface LineTableProps {
  order: PurchaseOrderSummary | null;
  rows: InboundScheduleLine[];
  isLoading: boolean;
  storageLocationNameOf: (code: string | null) => string;
  matchedItemId: number | null;
  lineExcesses?: ReadonlyMap<number, readonly ExcessRow[]>;
  onOpenExcess?: (entry: Partial<ExcessEntry>) => void;
  lots?: ReadonlyMap<number, InboundLotProgress[]>;
  progressFailed?: boolean;
  notice?: ReactNode;
  canOpenWorkRecord?: boolean;
  showCustomsClearance?: boolean;
  linesAction?: ReactNode;
}

const NO_LINE_EXCESSES: ReadonlyMap<number, readonly ExcessRow[]> = new Map();

const useMergedLotCells = (
  boxRef: RefObject<HTMLDivElement | null>,
  pairs: readonly (readonly [string, string])[],
): void => {
  useLayoutEffect(() => {
    const box = boxRef.current;

    if (box === null) return;

    const heads = Array.from(box.querySelectorAll<HTMLTableCellElement>('thead th'));
    const indexOf = (key: string): number =>
      heads.findIndex((head) => head.id.endsWith(`-col-${key}`));
    const spans = pairs
      .map(([head, tail]) => [indexOf(head), indexOf(tail)] as const)
      .filter(([first, next]) => first >= 0 && next === first + 1);

    for (const row of box.querySelectorAll<HTMLTableRowElement>('tbody tr')) {
      if (row.cells.length !== heads.length) continue;

      for (const cell of Array.from(row.cells)) {
        if (cell.colSpan !== 1) cell.colSpan = 1;
        if (cell.hidden) cell.hidden = false;
      }

      if (row.querySelector('[data-lot-row]') === null) continue;

      for (const [first, next] of spans) {
        const head = row.cells.item(first);
        const tail = row.cells.item(next);

        if (head === null || tail === null) continue;

        head.colSpan = 2;
        tail.hidden = true;
      }
    }
  });
};

const RECEIPT_STATUS_ORDER: Readonly<Record<string, number>> = {
  NOT_STARTED: 0,
  PARTIAL: 1,
  COMPLETED: 2,
  CANCELLED: 3,
};

const lineSortAccessors = (
  storageLocationNameOf: (code: string | null) => string,
): SortAccessors<InboundScheduleLine> => ({
  receiptStatusCode: (line) => RECEIPT_STATUS_ORDER[line.receiptStatusCode] ?? null,
  lineNo: (line) => line.lineNo,
  itemCode: (line) => line.itemCode,
  itemName: (line) => line.itemName,
  orderedQty: (line) => line.orderedQty,
  receivedQty: (line) => line.receivedQty,
  remainingQty: (line) => line.remainingQty,
  uomCode: (line) => line.uomCode,
  erpCustomsClearanceNo: (line) =>
    formatCustomsClearance(line.erpCustomsClearanceNo, line.erpCustomsClearanceSeq),
  erpStorageLocationCode: (line) =>
    line.erpStorageLocationCode === null
      ? null
      : storageLocationNameOf(line.erpStorageLocationCode),
});
const NO_COLLAPSED: ReadonlySet<number> = new Set();

const MERGED_LOT_CELLS = [
  ['lineNo', 'itemCode'],
  ['itemName', 'itemSpec'],
] as const;

const te = messages.inboundSchedule.excess;

const ExcessCell = ({
  row,
  excesses,
  onOpen,
}: {
  row: InboundScheduleLine;
  excesses: readonly ExcessRow[];
  onOpen: (entry: Partial<ExcessEntry>) => void;
}) => {
  const first = excesses[0];
  if (first === undefined) return null;
  const qty =
    excesses.length === 1
      ? `${formatQty(first.unallocatedQty)} ${first.uomCode}`
      : `${String(excesses.length)}건`;

  return (
    <Button
      variant="outlined"
      size="sm"
      aria-label={te.lineLinkableLabel(row.lineNo, qty)}
      onClick={() => {
        onOpen({
          inboundReceiptLineId: excesses.length === 1 && first.source === 'line' ? first.id : null,
          inboundLotId: excesses.length === 1 && first.source === 'lot' ? first.id : null,
          purchaseOrderLineId: row.purchaseOrderLineId,
        });
      }}
    >
      {te.lineLinkable(qty)}
    </Button>
  );
};

const OrderProgress = ({ order }: { order: PurchaseOrderSummary }) => {
  const groups = presentGroups(order.inboundStageCounts);

  if (groups.length === 0) {
    return (
      <div className="inbound-head-row">
        <dt>{t.table.progress}</dt>
        <dd>
          {order.receiptStatusCode === 'NOT_STARTED' ? t.stage.beforeReceipt : t.values.empty}
        </dd>
      </div>
    );
  }

  return (
    <div className="inbound-head-row">
      <dt>{t.table.progress}</dt>
      <dd>
        <span className="po-board-progress">
          {groups.map((group) => (
            <StageGroupChip key={group} group={group} count={order.inboundStageCounts[group]} />
          ))}
        </span>
      </dd>
    </div>
  );
};

export const LineTable = ({
  order,
  rows,
  isLoading,
  storageLocationNameOf,
  matchedItemId,
  lineExcesses = NO_LINE_EXCESSES,
  onOpenExcess,
  lots,
  progressFailed = false,
  notice,
  canOpenWorkRecord = false,
  showCustomsClearance = false,
  linesAction = null,
}: LineTableProps) => {
  const isTree = lots !== undefined;

  const [sort, setSort] = useState<SortState | null>(null);

  /** 접은 라인(라인 번호). 발주가 바뀌면 비운다 — 앞 발주의 접힘이 다음 발주에 남지 않는다. */
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(NO_COLLAPSED);
  const orderId = order?.purchaseOrderId ?? null;

  useEffect(() => {
    setCollapsed(NO_COLLAPSED);
  }, [orderId]);

  const withLots = linesWithLots(rows, lots);
  const isAllCollapsed = withLots.length > 0 && withLots.every((id) => collapsed.has(id));

  const toggleAll = (): void => {
    setCollapsed(isAllCollapsed ? NO_COLLAPSED : new Set(withLots));
  };

  const toggleLine = (purchaseOrderLineId: number): void => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(purchaseOrderLineId)) next.delete(purchaseOrderLineId);
      else next.add(purchaseOrderLineId);

      return next;
    });
  };

  const sortedLines = sortRows(rows, sort, lineSortAccessors(storageLocationNameOf));
  const tableRows = toLineTableRows(sortedLines, lots, collapsed);

  const columns: Column<LineTableRow>[] = [
    ...(isTree
      ? [
          {
            key: 'tree',
            header:
              withLots.length > 0 ? (
                <TreeToggle
                  isExpanded={!isAllCollapsed}
                  label={isAllCollapsed ? t.actions.expandAll : t.actions.collapseAll}
                  onToggle={toggleAll}
                />
              ) : null,
            width: '40px',
            render: (row: LineTableRow) =>
              row.kind === 'lot' ? (
                <TreeGuide isLast={row.isLast} />
              ) : row.lots.length > 0 ? (
                <TreeToggle
                  isExpanded={row.isExpanded}
                  label={
                    row.isExpanded
                      ? t.actions.collapseLine(row.line.lineNo)
                      : t.actions.expandLine(row.line.lineNo)
                  }
                  onToggle={() => {
                    toggleLine(row.line.purchaseOrderLineId);
                  }}
                />
              ) : (
                <span className="po-board-tree-spacer" aria-hidden="true" data-tree-cell />
              ),
          } satisfies Column<LineTableRow>,
        ]
      : []),
    {
      key: 'receiptStatusCode',
      sortable: true,
      header: t.table.receiptStatus,
      width: '88px',
      align: 'center',
      render: (row) =>
        row.kind === 'lot' ? (
          <span className="po-board-tree-cell">
            <StageChip code={row.lot.stageCode} />
          </span>
        ) : (
          <span className="po-board-tree-cell">
            <ReceiptStatusCell code={row.line.receiptStatusCode} overdue={false} />
            {matchedItemId === row.line.itemId && (
              <span className="erp-data-table-caption" data-matched="true">
                {t.values.matchedLine}
              </span>
            )}
          </span>
        ),
    },
    {
      key: 'lineNo',
      sortable: true,
      header: t.table.lineNo,
      width: '64px',
      align: 'center',
      render: (row) => (row.kind === 'line' ? row.line.lineNo : <LotNoCell lot={row.lot} />),
    },
    {
      key: 'itemCode',
      sortable: true,
      header: t.table.itemCode,
      width: '112px',
      render: (row) => (row.kind === 'line' ? <OneLine text={orEmpty(row.line.itemCode)} /> : ''),
    },
    {
      key: 'itemName',
      sortable: true,
      header: t.table.itemName,
      render: (row) =>
        row.kind === 'line' ? (
          <OneLine text={orEmpty(row.line.itemName)} />
        ) : (
          <LotDetailCell lot={row.lot} canOpenWorkRecord={canOpenWorkRecord} />
        ),
    },
    itemSpecColumn((row) => (row.kind === 'line' ? { itemCode: row.line.itemCode } : null)),
    {
      key: 'orderedQty',
      sortable: true,
      header: t.table.orderedQty,
      width: '80px',
      align: 'center',
      render: (row) => (row.kind === 'line' ? formatQty(row.line.orderedQty) : ''),
    },
    {
      key: 'receivedQty',
      sortable: true,
      header: t.table.receivedQty,
      width: '80px',
      align: 'center',
      render: (row) =>
        row.kind === 'lot' ? formatQty(lotRowQtyOf(row.lot)) : formatQty(row.line.receivedQty),
    },
    {
      key: 'remainingQty',
      sortable: true,
      header: t.table.remainingQty,
      width: '80px',
      align: 'center',
      render: (row) => (row.kind === 'line' ? formatQty(row.line.remainingQty) : ''),
    },
    ...(lineExcesses.size > 0 && onOpenExcess !== undefined
      ? [
          {
            key: 'excess',
            header: te.lineColumn,
            align: 'center',
            width: '152px',
            render: (row: LineTableRow) =>
              row.kind === 'line' ? (
                <ExcessCell
                  row={row.line}
                  excesses={lineExcessesOf(lineExcesses, row.line.purchaseOrderLineId)}
                  onOpen={onOpenExcess}
                />
              ) : null,
          } satisfies Column<LineTableRow>,
        ]
      : []),
    {
      key: 'uomCode',
      sortable: true,
      header: t.table.uom,
      width: '72px',
      align: 'center',
      render: (row) => (row.kind === 'line' ? orEmpty(row.line.uomCode) : row.lot.uomCode),
    },
    ...(showCustomsClearance
      ? [
          {
            key: 'erpCustomsClearanceNo',
            sortable: true,
            header: t.table.customsClearance,
            width: '152px',
            align: 'center',
            render: (row: LineTableRow) =>
              row.kind === 'line' ? (
                <OneLine
                  text={orEmpty(
                    formatCustomsClearance(
                      row.line.erpCustomsClearanceNo,
                      row.line.erpCustomsClearanceSeq,
                    ),
                  )}
                />
              ) : (
                ''
              ),
          } satisfies Column<LineTableRow>,
        ]
      : []),
    {
      key: 'erpStorageLocationCode',
      sortable: true,
      header: t.table.storageLocation,
      width: '240px',
      render: (row) =>
        row.kind === 'line' ? (
          <OneLine text={storageLocationNameOf(row.line.erpStorageLocationCode)} />
        ) : (
          <LotPlaceCell lot={row.lot} />
        ),
    },
  ];
  const tableBoxRef = useRef<HTMLDivElement>(null);

  useMergedLotCells(tableBoxRef, MERGED_LOT_CELLS);

  if (order === null) {
    return (
      <EmptyState size="sm" title={t.empty.noOrderTitle} description={t.empty.noOrderDescription} />
    );
  }

  return (
    <>
      <div className="bom-parent-box inbound-head">
        <dl className="bom-parent-grid" aria-label={t.detail.purchaseOrderNo}>
          <div>
            <dt>{t.detail.purchaseOrderNo}</dt>
            <dd>{order.purchaseOrderNo}</dd>
          </div>
          <div>
            <dt>{t.detail.orderDate}</dt>
            <dd>{formatDate(order.orderDate)}</dd>
          </div>
          <div>
            <dt>{t.detail.expectedReceiptDate}</dt>
            <dd>
              {order.expectedReceiptDate == null
                ? t.values.noDueDate
                : formatDate(order.expectedReceiptDate)}
            </dd>
          </div>
          <div>
            <dt>{t.detail.supplierCode}</dt>
            <dd>{orEmpty(order.supplierCode)}</dd>
          </div>
          <div>
            <dt>{t.detail.supplierName}</dt>
            <dd>{orEmpty(order.supplierName)}</dd>
          </div>
          <div>
            <dt>{t.table.receiptLines}</dt>
            <dd>{receiptLinesOf(order)}</dd>
          </div>
          <OrderProgress order={order} />
        </dl>
      </div>

      {isLoading ? (
        <div role="status" aria-label={t.loading.lines}>
          <SkeletonText lines={3} />
        </div>
      ) : (
        <>
          {notice}
          {linesAction !== null && <div className="inbound-lines-actions">{linesAction}</div>}
          {progressFailed && (
            <p className="field-note" role="status">
              {t.lot.loadFailed}
            </p>
          )}
          <ListTable
            label={t.panes.lines}
            className="po-board-lines"
            storageKey="omf-mes:inbound-schedule:columns:lines:v4"
            minWidth="48rem"
            boxRef={tableBoxRef}
            columns={columns}
            rows={tableRows}
            getRowId={lineTableRowId}
            sort={sort}
            onSortChange={setSort}
            empty={<EmptyState size="sm" title={t.empty.noLinesTitle} />}
          />
        </>
      )}
    </>
  );
};
