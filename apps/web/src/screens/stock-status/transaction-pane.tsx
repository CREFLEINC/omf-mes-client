import {
  Button,
  Chip,
  type Column,
  EmptyState,
  SkeletonText,
  type SortState,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { formatTransactionAt } from './as-of';
import { resolveBusinessPeriod, type BusinessPeriod } from './business-period';
import { LIST_PAGE_SIZES, type ListPageSize } from './filters';
import { LoadErrorBanner } from './load-error-banner';
import { PageNav } from './page-nav';
import type { PageView } from './pagination';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { toTransactionRowKey, type TransactionRef, type TransactionView } from './types';

const t = messages.stockStatus;

const WIDTH = {
  businessDate: '120px',
  transactionNo: '220px',
  transactionType: '140px',
  sourceDocumentType: '160px',
  status: '120px',
  occurredAt: '168px',
} as const;

const orEmptyMark = (value: string | null): ReactNode => value ?? t.values.empty;

const codeChip = (code: string, names: Readonly<Record<string, string>>): ReactNode => (
  <Chip variant="status" size="sm">
    {names[code] ?? code}
  </Chip>
);

export interface TransactionColumnDeps {
  selected: TransactionRef | null;
  onToggleSelect: (row: TransactionView) => void;
}

export const buildTransactionColumns = ({
  selected,
  onToggleSelect,
}: TransactionColumnDeps): Column<TransactionView>[] => [
  {
    key: 'businessDate',
    header: t.history.table.businessDate,
    width: WIDTH.businessDate,
    align: 'center',
    sortable: true,
    render: (row) => row.businessDate,
  },
  {
    key: 'transactionNo',
    header: t.history.table.transactionNo,
    width: WIDTH.transactionNo,
    render: (row) => {
      const isSelected =
        selected !== null &&
        selected.transactionId === row.inventoryTransactionId &&
        selected.businessDate === row.businessDate;

      return (
        <div className="stock-status-cell-inline">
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
            {row.transactionNo}
          </button>
          {row.isReversal && (
            <Chip variant="status" status="warning" size="sm">
              {t.history.reversal}
            </Chip>
          )}
        </div>
      );
    },
  },
  {
    key: 'transactionTypeCode',
    header: t.history.table.transactionType,
    width: WIDTH.transactionType,
    align: 'center',
    render: (row) => codeChip(row.transactionTypeCode, t.history.codeNames.transactionType),
  },
  {
    key: 'sourceDocumentTypeCode',
    header: t.history.table.sourceDocumentType,
    width: WIDTH.sourceDocumentType,
    align: 'center',
    render: (row) => codeChip(row.sourceDocumentTypeCode, t.history.codeNames.sourceDocumentType),
  },
  {
    key: 'statusCode',
    header: t.history.table.status,
    width: WIDTH.status,
    align: 'center',
    render: (row) => codeChip(row.statusCode, t.history.codeNames.status),
  },
  {
    key: 'occurredAt',
    header: t.history.table.occurredAt,
    width: WIDTH.occurredAt,
    align: 'center',
    sortable: true,
    render: (row) => orEmptyMark(formatTransactionAt(row.occurredAt)),
  },
];

export interface TransactionPaneProps extends TransactionColumnDeps {
  appliedPeriod: BusinessPeriod;
  rows: TransactionView[];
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
              getRowId={toTransactionRowKey}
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
