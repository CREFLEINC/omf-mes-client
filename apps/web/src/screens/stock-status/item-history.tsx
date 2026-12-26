import { SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { defaultBusinessPeriod, resolveBusinessPeriod } from './business-period';
import { PAGE_SIZE, type ListPageSize } from './filters';
import { LoadErrorBanner } from './load-error-banner';
import { useItemNames, useLotOptions, type LookupResult, type ReferenceSource } from './lookups';
import { useLocationNames } from './material-stock-queries';
import { toPageView } from './pagination';
import { useTransactionDetail, useTransactionList } from './queries';
import { DEFAULT_HISTORY_SORT, nextHistorySortKey, toSortState } from './sort';
import { TransactionLineTable } from './transaction-line-table';
import { TransactionPane } from './transaction-pane';
import type { BalanceView, TransactionRef } from './types';

const t = messages.stockStatus;

export interface ItemHistoryProps {
  itemId: number;
  warehouseId: number | null;
  lotId?: number | null;
  locationId?: number | null;
  knownLots: readonly BalanceView[];
  items: LookupResult;
  warehouses: LookupResult;
  uoms: LookupResult;
}

export const ItemHistory = ({
  itemId,
  warehouseId,
  lotId = null,
  locationId = null,
  knownLots,
  items,
  warehouses,
  uoms,
}: ItemHistoryProps) => {
  const [period, setPeriod] = useState(() => defaultBusinessPeriod(new Date()));
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<ListPageSize>(PAGE_SIZE);
  const [sort, setSort] = useState(DEFAULT_HISTORY_SORT);
  const [selected, setSelected] = useState<TransactionRef | null>(null);

  const resolved = resolveBusinessPeriod(period);
  const history = useTransactionList(
    resolved.kind === 'blocked'
      ? null
      : {
          ...resolved.query,
          itemId,
          ...(warehouseId === null ? {} : { warehouseId }),
          ...(lotId === null ? {} : { lotId }),
          ...(locationId === null ? {} : { locationId }),
          sort,
          page,
          size,
        },
  );
  const rows = history.data?.items ?? [];
  const detail = useTransactionDetail(selected);
  const lines = useMemo(
    () =>
      (detail.data?.lines ?? []).filter(
        (line) => line.itemId === itemId && (lotId === null || line.lotId === lotId),
      ),
    [detail.data, itemId, lotId],
  );
  const itemNames = useItemNames([itemId]);
  const lots = useLotOptions(itemId, selected !== null);
  const locations = useLocationNames(
    lines.flatMap((line) =>
      [line.fromWarehouseId, line.toWarehouseId].filter((id): id is number => id !== null),
    ),
  );
  const lotNames: ReferenceSource = {
    entries: [
      ...lots.entries,
      ...knownLots.flatMap((row) =>
        row.lotId === null || row.lotNo === null
          ? []
          : [{ value: String(row.lotId), label: row.lotNo, isActive: true }],
      ),
    ],
    isError: lots.isError,
    isLoading: lots.isLoading,
  };

  const restart = (): void => {
    setPage(1);
    setSelected(null);
  };

  return (
    <section className="pane" aria-label={t.panes.history}>
      <TransactionPane
        appliedPeriod={period}
        rows={rows}
        isLoading={history.isPending && resolved.kind === 'ready'}
        hasQuery={resolved.kind === 'ready'}
        pageView={toPageView(history.data?.page ?? { page, size: 0, total: 0 }, rows.length)}
        isError={history.isError}
        error={history.error}
        onRetry={() => {
          void history.refetch();
        }}
        selected={selected}
        onSearch={(next) => {
          setPeriod(next);
          restart();
        }}
        onToggleSelect={(row) => {
          setSelected((current) =>
            current?.transactionId === row.inventoryTransactionId &&
            current.businessDate === row.businessDate
              ? null
              : { businessDate: row.businessDate, transactionId: row.inventoryTransactionId },
          );
        }}
        onChangePage={(next) => {
          setPage(next);
          setSelected(null);
        }}
        onChangePageSize={(next) => {
          setSize(next);
          restart();
        }}
        sort={toSortState(sort)}
        onSortChange={(next) => {
          setSort((current) => nextHistorySortKey(current, next));
          restart();
        }}
      />
      {selected !== null &&
        (detail.isError ? (
          <LoadErrorBanner
            error={detail.error}
            onRetry={() => {
              void detail.refetch();
            }}
          />
        ) : detail.data === undefined ? (
          <div role="status" aria-label={t.loading.transactionLines}>
            <SkeletonText lines={3} />
          </div>
        ) : (
          <TransactionLineTable
            lines={lines}
            scopeWarehouseId={null}
            itemLookup={items}
            itemNames={itemNames}
            lotLookup={lotNames}
            warehouseLookup={warehouses}
            locationLookup={locations}
            uomLookup={uoms}
            onRetryReferences={() => {
              for (const lookup of [items, lots, warehouses, uoms]) lookup.refetch();
            }}
          />
        ))}
    </section>
  );
};
