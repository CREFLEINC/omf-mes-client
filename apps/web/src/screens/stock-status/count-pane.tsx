import {
  Button,
  Chip,
  type Column,
  EmptyState,
  SkeletonText,
  type SortState,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { hasChangedFilters } from '../../patterns/filter-more';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { SelectableTable } from '../../patterns/selectable-table';
import { codeNameOf, useStocktakingCodeLists } from '../stocktaking/code-options';
import { CountInfoSection, statusToneOf } from './count-info-section';
import { useInventoryCountDetail } from '../stocktaking/queries';
import type { CountView } from '../stocktaking/types';
import {
  useCountStatusNames,
  useWarehouseCounts,
  DEFAULT_COUNT_SORT,
  type CountSortKey,
} from './count-queries';
import { DetailBlock, InfoTable } from './detail-block';
import { LoadErrorBanner } from './load-error-banner';
import { PageNav } from './page-nav';
import { toPageView } from './pagination';
import { LIST_PAGE_SIZES, type ListPageSize } from './filters';

const t = messages.stocktaking;
const ts = t.inStatus;

interface CountListFilters {
  from: string;
  to: string;
  inProgressOnly: boolean;
}

const EMPTY_LIST_FILTERS: CountListFilters = { from: '', to: '', inProgressOnly: false };

const EMPTY_DATE_FILTERS = { from: '', to: '' };
const toDateFilters = ({ from, to }: CountListFilters) => ({ from, to });

const nextCountSort = (next: SortState | null): CountSortKey =>
  next !== null && next.key === 'plannedDate' && next.direction === 'descending'
    ? 'plannedDate,desc'
    : 'plannedDate,asc';

export interface CountPaneProps {
  warehouseId: number;
  warehouseLabel: string;
}

export const CountPane = ({ warehouseId, warehouseLabel }: CountPaneProps) => {
  const statusNames = useCountStatusNames();
  const codeLists = useStocktakingCodeLists();

  const [draftFilters, setDraftFilters] = useState<CountListFilters>(EMPTY_LIST_FILTERS);
  const [listFilters, setListFilters] = useState<CountListFilters>(EMPTY_LIST_FILTERS);
  const [listPage, setListPage] = useState(1);
  const [listSize, setListSize] = useState<ListPageSize>(10);
  const [listSort, setListSort] = useState<CountSortKey>(DEFAULT_COUNT_SORT);
  const list = useWarehouseCounts({
    warehouseId,
    ...(listFilters.from === '' ? {} : { plannedDateFrom: listFilters.from }),
    ...(listFilters.to === '' ? {} : { plannedDateTo: listFilters.to }),
    ...(listFilters.inProgressOnly ? { inProgressOnly: true as const } : {}),
    sort: listSort,
    page: listPage,
    size: listSize,
  });
  const listRows = list.data?.items ?? [];
  const listPageView = toPageView(
    list.data?.page ?? { page: listPage, size: listSize, total: 0 },
    listRows.length,
  );

  const statusBadge = (statusCode: string): ReactNode => (
    <Chip variant="status" size="sm" status={statusToneOf(statusCode)}>
      {statusNames.get(statusCode) ?? statusCode}
    </Chip>
  );
  const blindBadge = (
    <Chip variant="status" size="sm" status="idle">
      {ts.blindBadge}
    </Chip>
  );

  const listColumns: Column<CountView>[] = [
    { key: 'inventoryCountNo', header: t.table.inventoryCountNo, width: '168px' },
    {
      key: 'countTypeCode',
      header: t.table.countType,
      width: '112px',
      align: 'center',
      render: (row) => codeNameOf(codeLists.names.countType, row.countTypeCode),
    },
    {
      key: 'plannedDate',
      header: t.table.plannedDate,
      width: '120px',
      align: 'center',
      sortable: true,
    },
    {
      key: 'blindCount',
      header: ts.blindColumn,
      width: '112px',
      align: 'center',
      render: (row) => (row.blindCount ? blindBadge : null),
    },
    {
      key: 'statusCode',
      header: t.table.status,
      width: '112px',
      align: 'center',
      render: (row) => statusBadge(row.statusCode),
    },
  ];
  const orderedList = useColumnOrder('omf-mes:stock-status:columns:counts:order', listColumns);
  const resizableList = useColumnWidths('omf-mes:stock-status:columns:counts', orderedList, {
    freeGrow: true,
  });
  const fitList = useFitColumns(resizableList.columns, { scrollX: true });

  const [countId, setCountId] = useState<number | null>(null);
  const detailQuery = useInventoryCountDetail(countId);
  const detail = detailQuery.data;
  const isClosed = detail?.summary.closeBlockedReasonCode === 'ALREADY_CLOSED';

  const inProgressTotal = useWarehouseCounts({
    warehouseId,
    ...(listFilters.from === '' ? {} : { plannedDateFrom: listFilters.from }),
    ...(listFilters.to === '' ? {} : { plannedDateTo: listFilters.to }),
    inProgressOnly: true,
    size: 1,
  }).data?.page.total;
  const listTitle = `${ts.listTitle}${list.data === undefined ? '' : ` ${messages.common.paneList.count(list.data.page.total)}`}`;

  const isPeriodMissing = draftFilters.from === '' || draftFilters.to === '';

  const listBlock = (
    <section className="stock-status-detail-block" aria-label={listTitle}>
      <section
        className="stock-status-count-filter filter-field-surface"
        aria-label={ts.listFilterLabel}
      >
        <div className="filter-bar">
          <DateRangeFields
            clearable
            startLabel={ts.plannedFromLabel}
            endLabel={ts.plannedToLabel}
            placeholder={messages.common.selectDate}
            className="stock-status-count-date"
            from={draftFilters.from}
            to={draftFilters.to}
            onChange={(from, to) => {
              setDraftFilters((prev) => ({ ...prev, from, to }));
            }}
          />
          <div className="field-cell field-cell-unlabeled filter-actions-end">
            <div className="filter-actions">
              <Button
                disabled={isPeriodMissing}
                onClick={() => {
                  setListFilters(draftFilters);
                  setListPage(1);
                }}
              >
                {messages.common.search}
              </Button>
              {hasChangedFilters(
                EMPTY_DATE_FILTERS,
                toDateFilters(draftFilters),
                toDateFilters(listFilters),
              ) && (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setDraftFilters((prev) => ({ ...prev, ...EMPTY_DATE_FILTERS }));
                    setListFilters((prev) => ({ ...prev, ...EMPTY_DATE_FILTERS }));
                    setListPage(1);
                  }}
                >
                  {messages.common.reset}
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="stock-status-detail-head">
        <div className="stock-status-count-list-title">
          <h3 className="stock-status-detail-title">{ts.listTitle}</h3>
          {list.data !== undefined && (
            <span className="po-board-list-count">
              {messages.common.paneList.count(list.data.page.total)}
            </span>
          )}
        </div>
        <div className="inspection-hub-counts" role="group" aria-label={ts.listTitle}>
          <Chip
            variant="filter"
            size="sm"
            selected={listFilters.inProgressOnly}
            aria-pressed={listFilters.inProgressOnly}
            aria-label={
              listFilters.inProgressOnly
                ? messages.stockStatus.filters.qualityChipOff(ts.inProgressChip)
                : messages.stockStatus.filters.qualityChipOn(ts.inProgressChip)
            }
            onSelectedChange={(next) => {
              setDraftFilters((prev) => ({ ...prev, inProgressOnly: next }));
              setListFilters((prev) => ({ ...prev, inProgressOnly: next }));
              setListPage(1);
            }}
          >
            {inProgressTotal === undefined
              ? ts.inProgressChip
              : messages.stockStatus.filters.qualityChipCount(ts.inProgressChip, inProgressTotal)}
          </Chip>
        </div>
      </div>

      {list.isError ? (
        <LoadErrorBanner
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : list.isPending ? (
        <div role="status" aria-label={t.loading.counts}>
          <SkeletonText lines={2} />
        </div>
      ) : (
        <>
          <div
            ref={fitList.ref}
            className="wide-table stock-status-count-table"
            style={resizableList.style}
          >
            <SelectableTable
              columns={fitList.columns}
              rows={listRows}
              getRowId={(row) => String(row.inventoryCountId)}
              activeId={countId === null ? null : String(countId)}
              rowLabel={(row) =>
                row.inventoryCountId === countId
                  ? messages.stockStatus.actions.deselectRow(row.inventoryCountNo)
                  : t.actions.selectRow(row.inventoryCountNo)
              }
              sort={{
                key: 'plannedDate',
                direction: listSort === 'plannedDate,asc' ? 'ascending' : 'descending',
              }}
              onSortChange={(next) => {
                setListSort(nextCountSort(next));
                setListPage(1);
              }}
              onActivate={(row) => {
                setCountId((current) =>
                  current === row.inventoryCountId ? null : row.inventoryCountId,
                );
              }}
              empty={
                <EmptyState
                  size="sm"
                  title={listPageView.isBeyondLast ? t.empty.beyondLastTitle : ts.noCountsTitle}
                  description={listPageView.isBeyondLast ? undefined : ts.noCountsDescription}
                />
              }
            />
          </div>
          <PageNav
            view={listPageView}
            onChange={setListPage}
            sizes={LIST_PAGE_SIZES}
            onChangeSize={(size) => {
              setListSize(size);
              setListPage(1);
            }}
          />
        </>
      )}
    </section>
  );

  const countHead = (): ReactNode =>
    detail === undefined ? null : (
      <CountInfoSection
        detail={detail}
        isActive={!isClosed}
        isClosed={isClosed}
        warehouseLabel={warehouseLabel}
        isStacked
      />
    );

  const detailBlock = (): ReactNode => {
    if (countId === null) return null;

    if (detailQuery.isError) {
      return (
        <DetailBlock title={ts.detailTitle} hideTitle>
          <LoadErrorBanner
            error={detailQuery.error}
            onRetry={() => {
              void detailQuery.refetch();
            }}
          />
        </DetailBlock>
      );
    }

    if (detail === undefined) {
      return (
        <div role="status" aria-label={t.loading.detail}>
          <SkeletonText lines={2} />
        </div>
      );
    }

    const { summary } = detail;

    return (
      <DetailBlock title={ts.detailTitle} hideTitle>
        <InfoTable
          inline
          label={t.detail.summaryLabel}
          items={[
            {
              key: 'planned',
              label: t.detail.planned,
              value: t.detail.countValue(summary.plannedCount),
            },
            {
              key: 'counted',
              label: t.detail.counted,
              value: t.detail.countValue(summary.countedCount),
            },
            {
              key: 'uncounted',
              label: t.detail.uncounted,
              value: t.detail.countValue(summary.uncountedCount),
            },
            {
              key: 'variance',
              label: t.detail.variance,
              value: t.detail.countValue(summary.varianceCount),
            },
          ]}
        />
      </DetailBlock>
    );
  };

  return (
    <>
      {listBlock}
      {countId !== null && (
        <div className="stock-status-detail-block is-divided stock-status-count-subtabs">
          {countHead()}
          {detailBlock()}
        </div>
      )}
    </>
  );
};
