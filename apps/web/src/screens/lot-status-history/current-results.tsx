import {
  AlertBanner,
  Button,
  Chip,
  type Column,
  EmptyState,
  Icon,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect } from 'react';

import { toLotStatusSort, toTableSort } from './current-sort';
import {
  ALL_LOT_TYPES,
  type InboundLotRef,
  type LotFilters,
  type LotStatusSort,
  LOT_PAGE_SIZES,
  type LotPageSize,
  WIP_LOT_TYPE,
} from './filters';
import type { FilterOption } from './lot-filter-bar';
import { codeName, lotStatusTone, useLotHoldReasonOptions } from './options';
import { RefreshStatus } from './refresh-status';
import { useUomCodeOf, withUom } from './uoms';
import { useLotStatusList, useLotStatusSummary } from './queries';
import { useItemNameSources } from './reference-options';
import { lotStatusRowKey, type LotStatusRow } from './types';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { PageNav } from '../../patterns/page-nav';
import { PaneListHead, type PaneCollapse } from '../../patterns/po-board';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';
import { LotNo } from '../lot-trace/trace-table';

import './layout.css';

const t = messages.lotStatusHistory;
const EMPTY = '—';

const formatDateTime = (value: string | null): string => {
  if (value === null) return EMPTY;
  return formatPlantDateTime(value) ?? value;
};

const knownLabel = (options: readonly FilterOption[], value: string): string | undefined =>
  options.find((option) => option.value === value)?.label;

const statusLabel = (options: readonly FilterOption[], value: string): string =>
  knownLabel(options, value) ?? t.values.unlisted(value);

const quantity = (value: number | null): string =>
  value === null ? EMPTY : new Intl.NumberFormat('ko-KR').format(value);

const OneLine = ({ text }: { text: string }) => (
  <span className="lot-status-one-line" title={text}>
    {text}
  </span>
);

interface CurrentResultsProps {
  collapse: PaneCollapse;
  onTotalChange: (total: number | undefined) => void;
  filters: LotFilters;
  page: number;
  statusOptions: readonly FilterOption[];
  lotTypeOptions: readonly FilterOption[];
  onSortChange: (sort: LotStatusSort) => void;
  onPageChange: (page: number) => void;
  pageSize: LotPageSize;
  onPageSizeChange: (size: LotPageSize) => void;
  onSelectLot: (lotId: number) => void;
  selectedLotId: number | null;
  onFilterInboundLot?: (ref: InboundLotRef) => void;
}

export const CurrentResults = ({
  filters,
  page,
  statusOptions,
  lotTypeOptions,
  onSortChange,
  onPageChange,
  pageSize: requestedPageSize,
  onPageSizeChange,
  onSelectLot,
  selectedLotId,
  onFilterInboundLot,
  collapse,
  onTotalChange,
}: CurrentResultsProps) => {
  const query: LotFilters =
    filters.lotType === '' ? { ...filters, lotType: ALL_LOT_TYPES } : filters;
  const list = useLotStatusList(query, page, requestedPageSize);
  const summary = useLotStatusSummary(query);
  const reasons = useLotHoldReasonOptions();
  const uomCodeOf = useUomCodeOf();
  const itemNames = useItemNameSources(list.data?.rows.map((row) => row.itemId) ?? []);

  const itemCodeText = (itemId: number): string => {
    const source = itemNames.get(itemId);
    const item = source?.entries[0];

    if (item !== undefined) return item.code ?? item.label;
    if (source === undefined || source.isLoading) return t.current.itemLabel.loading;
    return source.isError ? t.current.itemLabel.failed : t.current.itemLabel.unknown;
  };
  const itemNameText = (itemId: number): string => {
    const item = itemNames.get(itemId)?.entries[0];

    if (item === undefined) return t.values.empty;
    const name = item.name ?? item.label;
    return item.isActive ? name : t.values.inactive(name);
  };
  const columns: Column<LotStatusRow>[] = [
    {
      key: 'lotNo',
      header: t.current.columns.lot,
      width: '260px',
      sortable: true,
      render: (row) => (
        <span className="lot-no-with-type">
          {row.lotTypeCode !== null && (
            <Chip variant="status" status="info" size="sm">
              {lotTypeOptions.find((option) => option.value === row.lotTypeCode)?.label ??
                t.values.unlisted(row.lotTypeCode)}
            </Chip>
          )}
          <span
            className="lot-status-one-line"
            title={row.lotNo}
            data-row-pick
            aria-current={row.lotId === selectedLotId ? 'true' : undefined}
          >
            {row.lotNo.includes('|') ? <LotNo lotNo={row.lotNo} /> : row.lotNo}
          </span>
        </span>
      ),
    },
    {
      key: 'itemCode',
      header: t.current.columns.itemCode,
      width: '140px',
      sortable: true,
      render: (row) => <OneLine text={itemCodeText(row.itemId)} />,
    },
    {
      key: 'itemName',
      header: t.current.columns.itemName,
      width: '200px',
      render: (row) => <OneLine text={itemNameText(row.itemId)} />,
    },
    {
      key: 'lotStatusCode',
      header: t.current.columns.status,
      align: 'center',
      width: '88px',
      render: (row) => (
        <Chip variant="status" status={lotStatusTone(row.lotStatusCode)} size="sm">
          {statusLabel(statusOptions, row.lotStatusCode)}
        </Chip>
      ),
    },
    {
      key: 'onHandQty',
      header: t.current.columns.onHand,
      align: 'end',
      width: '120px',
      render: (row) => {
        const qty = row.lotTypeCode === WIP_LOT_TYPE ? row.wipRemainingQty : row.onHandQty;
        return (
          <OneLine text={qty === null ? EMPTY : withUom(quantity(qty), uomCodeOf(row.uomId))} />
        );
      },
    },
    {
      key: 'heldQty',
      header: t.current.columns.held,
      align: 'end',
      width: '104px',
      render: (row) => (
        <OneLine
          text={row.heldQty === null ? EMPTY : withUom(quantity(row.heldQty), uomCodeOf(row.uomId))}
        />
      ),
    },
    {
      key: 'latestReasonCode',
      header: t.current.columns.reason,
      width: '160px',
      render: (row) => (
        <OneLine
          text={
            row.latestReasonCode === null
              ? EMPTY
              : codeName(reasons.data?.items, row.latestReasonCode)
          }
        />
      ),
    },
    {
      key: 'inboundLot',
      header: t.current.columns.inboundLot,
      width: '168px',
      render: (row) => {
        const { inboundLotId, inboundLotNo } = row;
        if (inboundLotId === null || inboundLotNo === null) return '';
        if (onFilterInboundLot === undefined) return <OneLine text={inboundLotNo} />;
        return (
          <Button
            variant="text"
            size="sm"
            aria-label={t.current.filterInboundLot(inboundLotNo)}
            onClick={(event) => {
              event.stopPropagation();
              onFilterInboundLot({ inboundLotId, inboundLotNo });
            }}
          >
            {inboundLotNo}
          </Button>
        );
      },
    },
    {
      key: 'latestTransitionAt',
      header: t.current.columns.latestTransition,
      align: 'center',
      width: '160px',
      sortable: true,
      render: (row) => <OneLine text={formatDateTime(row.latestTransitionAt)} />,
    },
  ];
  const ordered = useColumnOrder('omf-mes:lot-status:columns:current:order', columns);
  const resizable = useColumnWidths('omf-mes:lot-status:columns:current', ordered, {
    fitContent: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  const retry = (query: typeof list | typeof summary, label: string) => (
    <Button
      variant="outlined"
      size="sm"
      aria-label={t.actions.retryLabel(label)}
      onClick={() => void query.refetch()}
    >
      {t.actions.retry}
    </Button>
  );
  const rows = [...(list.data?.rows ?? [])];
  const meta = list.data?.page;
  const currentPage = meta !== undefined && meta.page > 0 ? meta.page : page;
  const pageSize = meta !== undefined && meta.size > 0 ? meta.size : requestedPageSize;
  const totalPages = Math.ceil((meta?.total ?? 0) / pageSize);
  const shownPageSize: LotPageSize =
    LOT_PAGE_SIZES.find((size) => size === pageSize) ?? requestedPageSize;
  const listTotal = meta?.total;
  useEffect(() => {
    onTotalChange(listTotal);
  }, [listTotal, onTotalChange]);
  const isBeyondLast = meta !== undefined && meta.total > 0 && currentPage > totalPages;

  return (
    <section className="pane lot-status-pane" aria-labelledby="lot-current-results-title">
      <PaneListHead
        className="lot-status-pane-head"
        title={t.current.list.title}
        titleId="lot-current-results-title"
        collapse={{ ...collapse, count: listTotal }}
      >
        {summary.data?.outOfScopeCount != null && summary.data.outOfScopeCount > 0 && (
          <p className="iqc-inspection-action-note lot-status-scope-note" data-tone="info">
            <Icon name="info" size={14} aria-hidden />
            {t.current.summary.outOfScope(summary.data.outOfScopeCount)}
          </p>
        )}
      </PaneListHead>
      {list.isPending && (
        <div role="status" aria-label={t.current.list.loading}>
          <SkeletonText lines={3} />
        </div>
      )}
      {list.isFetching && list.data !== undefined && (
        <p className="field-note" role="status" aria-label={t.current.list.refreshing}>
          {t.current.list.refreshingText}
        </p>
      )}
      {list.isError && (
        <AlertBanner
          variant="error"
          title={t.current.list.failed}
          action={retry(list, t.current.list.title)}
        />
      )}
      {list.data !== undefined && (
        <>
          <div
            ref={fit.ref}
            className="wide-table lot-status-table lot-status-list-table inspection-queue-table cells-start"
            style={resizable.style}
            aria-busy={list.isFetching}
            onClick={(event) => {
              const row = (event.target as Element).closest('tbody tr');
              if (row === null || row.parentElement === null) return;
              const picked = rows[Array.from(row.parentElement.children).indexOf(row)];
              if (picked !== undefined) onSelectLot(picked.lotId);
            }}
          >
            <Table
              density="compact"
              caption={t.current.pane}
              columns={fit.columns}
              rows={rows}
              getRowId={lotStatusRowKey}
              sort={toTableSort(filters.sort)}
              onSortChange={(sort) => onSortChange(toLotStatusSort(sort))}
              empty={
                <EmptyState
                  size="sm"
                  live
                  icon={<PaneEmptyIcon name="assignment" />}
                  title={
                    meta !== undefined && meta.total > 0
                      ? t.current.list.emptyPage
                      : t.current.list.empty
                  }
                  description={
                    meta !== undefined && meta.total > 0 ? undefined : t.current.list.emptyHint
                  }
                  action={
                    isBeyondLast ? (
                      <Button variant="outlined" onClick={() => onPageChange(1)}>
                        {t.current.list.firstPage}
                      </Button>
                    ) : undefined
                  }
                />
              }
            />
          </div>
        </>
      )}
      <div className="lot-status-refresh-foot">
        <RefreshStatus
          updatedAt={Math.max(list.dataUpdatedAt, summary.dataUpdatedAt)}
          isRefreshing={list.isFetching || summary.isFetching}
          onRefresh={() => {
            void list.refetch();
            void summary.refetch();
          }}
        />
      </div>
      {meta !== undefined && (
        <PageNav
          sizes={LOT_PAGE_SIZES}
          meta={{ page: currentPage, size: shownPageSize, total: meta.total }}
          onChangePage={onPageChange}
          onChangeSize={onPageSizeChange}
          controlSize="sm"
          buttonSize="md"
        />
      )}
    </section>
  );
};
