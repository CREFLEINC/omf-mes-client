import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  SkeletonText,
  type SortState,
  Table,
} from '@crefle/web-ui';
import type { StockDirectionCode } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { formatTransactionAt } from './as-of';
import { resolveBusinessPeriod, type BusinessPeriod } from './business-period';
import { LIST_PAGE_SIZES, type ListPageSize } from './filters';
import { CutCell, LotNoCell } from './cut-cells';
import { LoadErrorBanner } from './load-error-banner';
import { PageNav } from './page-nav';
import type { PageView } from './pagination';
import { locationPathOf, warehouseNamePathOf, warehousePathOf } from './place-label';
import { CutHint } from '../../patterns/cut-hint';
import { formatQty } from '../../patterns/package-qty';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import {
  toHistoryLineKey,
  type BalanceView,
  type HistoryLineView,
  type TransactionRef,
} from './types';

const t = messages.stockStatus;

const WIDTH = {
  occurredAt: '128px',
  transactionType: '104px',
  qty: '80px',
  warehouse: '120px',
  lot: '88px',
  location: '176px',
  uom: '64px',
  transactionNo: '160px',
  sourceDocumentType: '152px',
  businessDate: '104px',
  status: '88px',
} as const;

const WAREHOUSE_CAP = 144;
const LOCATION_CAP = 240;

const QTY_CLASS: Record<StockDirectionCode, string | undefined> = {
  IN: 'stock-status-qty-in',
  OUT: 'stock-status-qty-out',
  MOVE: undefined,
};
const QTY_SIGN: Record<StockDirectionCode, string> = { IN: '+', OUT: '−', MOVE: '' };

const typeLabelOf = (row: HistoryLineView): string => {
  const name =
    t.history.codeNames.transactionType[row.transactionTypeCode] ?? row.transactionTypeCode;

  return row.isReversal ? t.history.reversalOf(name) : name;
};

export interface TransactionColumnDeps {
  selected: TransactionRef | null;
  onToggleSelect: (row: HistoryLineView) => void;
}

export const buildTransactionColumns = ({
  selected,
  onToggleSelect,
}: TransactionColumnDeps): Column<HistoryLineView>[] => [
  {
    key: 'occurredAt',
    header: t.history.table.occurredAt,
    width: WIDTH.occurredAt,
    sortable: true,
    render: (row) => {
      const isSelected =
        selected !== null &&
        selected.transactionId === row.inventoryTransactionId &&
        selected.businessDate === row.businessDate;

      return (
        <button
          type="button"
          className={`link-cell ${ROW_PICK_CLASS}`}
          aria-current={isSelected ? 'true' : undefined}
          aria-label={
            isSelected
              ? t.history.hideLinesRow(row.transactionNo)
              : t.history.showLinesRow(row.transactionNo)
          }
          onClick={() => {
            onToggleSelect(row);
          }}
        >
          {formatTransactionAt(row.occurredAt) ?? t.values.empty}
        </button>
      );
    },
  },
  {
    key: 'transactionTypeCode',
    header: t.history.table.transactionType,
    width: WIDTH.transactionType,
    render: (row) => (
      <span className={row.isReversal ? 'stock-status-history-reversal' : undefined}>
        {typeLabelOf(row)}
      </span>
    ),
  },
  {
    key: 'qty',
    header: t.history.table.qty,
    width: WIDTH.qty,
    align: 'end',
    render: (row) => (
      <span className={QTY_CLASS[row.directionCode]}>
        {`${QTY_SIGN[row.directionCode]}${formatQty(row.qty)}`}
      </span>
    ),
  },
  {
    key: 'warehouse',
    header: t.history.table.warehouse,
    width: WIDTH.warehouse,
    render: (row) => (
      <CutHint className="cut-hint-text" text={warehouseNamePathOf(row)} always>
        <span data-width-cap={WAREHOUSE_CAP}>{warehousePathOf(row)}</span>
      </CutHint>
    ),
  },
  {
    key: 'lotNo',
    header: t.history.table.lot,
    width: WIDTH.lot,
    render: (row) => (row.lotNo === null ? t.values.empty : <LotNoCell lotNo={row.lotNo} />),
  },
  {
    key: 'location',
    header: t.history.table.location,
    width: WIDTH.location,
    render: (row) => <CutCell text={locationPathOf(row)} maxWidth={LOCATION_CAP} />,
  },
  {
    key: 'uomCode',
    header: t.history.table.uom,
    width: WIDTH.uom,
    render: (row) => row.uomCode,
  },
  {
    key: 'transactionNo',
    header: t.history.table.transactionNo,
    width: WIDTH.transactionNo,
    render: (row) => row.transactionNo,
  },
  {
    key: 'sourceDocumentTypeCode',
    header: t.history.table.sourceDocumentType,
    width: WIDTH.sourceDocumentType,
    render: (row) =>
      t.history.codeNames.sourceDocumentType[row.sourceDocumentTypeCode] ??
      row.sourceDocumentTypeCode,
  },
  {
    key: 'businessDate',
    header: t.history.table.businessDate,
    width: WIDTH.businessDate,
    render: (row) => row.businessDate,
  },
  {
    key: 'statusCode',
    header: t.history.table.status,
    width: WIDTH.status,
    render: (row) => t.history.codeNames.status[row.statusCode] ?? row.statusCode,
  },
];

export interface TransactionPaneProps extends TransactionColumnDeps {
  appliedPeriod: BusinessPeriod;
  target?: BalanceView;
  rows: HistoryLineView[];
  includesLotSplit: boolean;
  onChangeLotSplit: (includes: boolean) => void;
  isLoading: boolean;
  hasQuery: boolean;
  pageView: PageView;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  onSearch: (period: BusinessPeriod) => void;
  onChangePage: (page: number) => void;
  onChangePageSize?: (size: ListPageSize) => void;
  sort?: SortState | null;
  onSortChange?: (next: SortState | null) => void;
}

export const TransactionPane = ({
  appliedPeriod,
  rows,
  isLoading,
  hasQuery,
  pageView,
  isError,
  error,
  selected,
  onRetry,
  onSearch,
  onToggleSelect,
  onChangePage,
  onChangePageSize,
  sort,
  onSortChange,
  includesLotSplit,
  onChangeLotSplit,
  target,
}: TransactionPaneProps) => {
  const reasonId = useId();

  const [period, setPeriod] = useState<BusinessPeriod>(appliedPeriod);

  const { from: appliedFrom, to: appliedTo } = appliedPeriod;

  useEffect(() => {
    setPeriod({ from: appliedFrom, to: appliedTo });
  }, [appliedFrom, appliedTo]);

  const resolved = resolveBusinessPeriod(period);
  const searchReason = resolved.kind === 'blocked' ? resolved.reason : null;

  const search = (): void => {
    if (searchReason !== null) return;

    onSearch(period);
  };

  const emptySlot = (): ReactNode => {
    if (!hasQuery) {
      return <EmptyState size="sm" title={t.history.empty.notQueriedTitle} />;
    }

    if (pageView.isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.history.empty.beyondLastTitle}
          action={
            <Button
              variant="outlined"
              onClick={() => {
                onChangePage(1);
              }}
            >
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    return <EmptyState size="sm" live title={t.history.empty.noResultTitle} />;
  };

  return (
    <>
      {target !== undefined && (
        <div className="material-stock-item stock-status-history-target">
          {target.lotNo !== null && <strong>{target.lotNo}</strong>}
          <strong>{target.itemCode}</strong>
          <span>{target.itemName}</span>
        </div>
      )}
      <div className="stock-status-history-search filter-field-surface">
        <div className="filter-bar">
          <DateRangeFields
            startLabel={t.history.periodFrom}
            endLabel={t.history.periodTo}
            placeholder={messages.common.selectDate}
            from={period.from}
            to={period.to}
            onChange={(from, to) => {
              setPeriod((prev) => ({ ...prev, from, to }));
            }}
          />

          <div className="field-cell field-cell-unlabeled filter-actions-end">
            <div className="filter-actions">
              <Button
                disabled={searchReason !== null}
                aria-describedby={searchReason === null ? undefined : reasonId}
                onClick={search}
              >
                {messages.common.search}
              </Button>
              <Checkbox
                checked={includesLotSplit}
                onChange={(event) => {
                  onChangeLotSplit(event.target.checked);
                }}
              >
                {t.history.includeLotSplit}
              </Checkbox>
            </div>
            {searchReason !== null && (
              <span id={reasonId} className="field-note">
                {searchReason}
              </span>
            )}
          </div>
        </div>
      </div>

      {isError ? (
        <LoadErrorBanner error={error} onRetry={onRetry} />
      ) : isLoading ? (
        <div role="status" aria-label={t.loading.history}>
          <SkeletonText lines={3} />
        </div>
      ) : (
        <>
          <div className="wide-table stock-status-history-table" {...rowPickHandlers}>
            <Table
              density="compact"
              caption={t.panes.history}
              columns={buildTransactionColumns({ selected, onToggleSelect })}
              rows={rows}
              getRowId={toHistoryLineKey}
              {...(onSortChange === undefined
                ? {}
                : { sort: hasQuery ? (sort ?? null) : null, onSortChange })}
              empty={emptySlot()}
            />
          </div>

          {hasQuery && (
            <PageNav
              view={pageView}
              onChange={onChangePage}
              sizes={LIST_PAGE_SIZES}
              onChangeSize={onChangePageSize}
            />
          )}
        </>
      )}
    </>
  );
};
