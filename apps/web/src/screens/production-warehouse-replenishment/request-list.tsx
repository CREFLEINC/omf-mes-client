import { Button, Checkbox, Chip, type Column, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { CheckFilter, RadioFilter } from '../../patterns/check-filter';
import { CutHint } from '../../patterns/cut-hint';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { FilterField } from '../../patterns/filter-field';
import { hasChangedFilters } from '../../patterns/filter-more';
import { InfoTip } from '../../patterns/info-tip';
import { ItemSelect } from '../../patterns/item-select';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { PageNav } from '../../patterns/page-nav';
import { Select } from '../../patterns/select';
import type { ReplenishmentOriginCode, ReplenishmentSettings } from './api-types';
import { EMPTY_REQUEST_FILTERS, type RequestFilters } from './filters';
import { replenishmentKeys, useRequestList } from './queries';
import {
  FILTER_STATUSES,
  plantMinute,
  productionWarehouseText,
  STATUS_TONE,
  statusLabel,
  warehouseText,
  type ReplenishmentRequestView,
} from './types';

const t = messages.productionWarehouseReplenishment;
const tp = t.progress;

const ORIGINS: readonly ReplenishmentOriginCode[] = ['DIRECT', 'AUTO'];

export const OriginChip = ({ origin }: { origin: string | null }) =>
  origin === null ? null : (
    <Chip size="sm" status="idle">
      {(t.origin as Record<string, string>)[origin] ?? origin}
    </Chip>
  );

export const StatusChips = ({ request }: { request: ReplenishmentRequestView }) => (
  <span className="replenishment-chips">
    <Chip size="sm" status={STATUS_TONE[request.status]}>
      {statusLabel(request)}
    </Chip>
    {request.isUrgent && (
      <Chip size="sm" status="warning">
        {messages.common.urgent}
      </Chip>
    )}
    {request.releaseFailed && (
      <Chip size="sm" status="error">
        {t.releaseFailed}
      </Chip>
    )}
  </span>
);

export const receiptText = (request: ReplenishmentRequestView): string =>
  request.receipt === null || request.receipt.issuedCount === 0
    ? t.common.none
    : tp.receipt(request.receipt.receivedCount, request.receipt.issuedCount);

export interface RequestFilterBarProps {
  productionWarehouses: ReplenishmentSettings['warehouses'];
  filters: RequestFilters;
  onSearch: (filters: RequestFilters) => void;
}

export const RequestFilterBar = ({
  productionWarehouses,
  filters,
  onSearch,
}: RequestFilterBarProps) => {
  const [draft, setDraft] = useState<RequestFilters>(filters);
  const [source, setSource] = useState(filters);
  if (JSON.stringify(source) !== JSON.stringify(filters)) {
    setSource(filters);
    setDraft(filters);
  }
  const queryClient = useQueryClient();
  const search = (next: RequestFilters): void => {
    void queryClient.invalidateQueries({ queryKey: replenishmentKeys.all });
    onSearch(next);
  };
  const isChanged = hasChangedFilters(EMPTY_REQUEST_FILTERS, draft, filters);

  return (
    <div className="replenishment-request-filter">
      <div className="filter-bar replenishment-filter-row">
        <FilterField label={tp.filters.productionWarehouse} className="filter-field-place">
          {(id) => (
            <Select
              id={id}
              value={draft.warehouse}
              options={[
                { value: '', label: t.common.all },
                ...productionWarehouses.map((row) => ({
                  value: String(row.warehouseId),
                  label: warehouseText(row.warehouseCode, row.warehouseName),
                })),
              ]}
              onChange={(value) => setDraft({ ...draft, warehouse: value })}
            />
          )}
        </FilterField>
        <FilterField label={tp.filters.item} className="filter-field-lg">
          {(id) => (
            <ItemSelect
              id={id}
              aria-label={tp.filters.item}
              placeholder={t.common.all}
              includeInactive
              value={draft.item === '' ? null : draft.item}
              onChange={(value) => setDraft({ ...draft, item: value })}
            />
          )}
        </FilterField>
        <DateRangeFields
          clearable
          className="filter-field-sm"
          placeholder={t.common.datePlaceholder}
          startLabel={tp.filters.periodFrom}
          endLabel={tp.filters.periodTo}
          from={draft.from}
          to={draft.to}
          onChange={(from, to) => setDraft({ ...draft, from, to })}
        />
        <div className="field-cell field-cell-unlabeled">
          <div className="filter-actions">
            <Button onClick={() => search(draft)}>{t.common.search}</Button>
            {isChanged && (
              <Button
                variant="outlined"
                onClick={() => {
                  setDraft(EMPTY_REQUEST_FILTERS);
                  search(EMPTY_REQUEST_FILTERS);
                }}
              >
                {t.common.reset}
              </Button>
            )}
          </div>
        </div>
      </div>
      <div className="check-filter-row">
        <RadioFilter
          label={tp.filters.origin}
          allLabel={t.common.all}
          options={ORIGINS.map((origin) => ({ value: origin, label: t.origin[origin] }))}
          value={filters.origin}
          onChange={(origin) => search({ ...filters, origin })}
        />
        <CheckFilter
          label={tp.filters.status}
          allLabel={t.common.all}
          options={FILTER_STATUSES.map((status) => ({ value: status, label: t.status[status] }))}
          selected={filters.statuses}
          onChange={(statuses) => search({ ...filters, statuses })}
        />
        <div className="check-filter replenishment-unreceived-check">
          <Checkbox
            checked={filters.unreceived}
            onChange={(event) => search({ ...filters, unreceived: event.target.checked })}
          >
            {tp.filters.unreceived}
          </Checkbox>
          <InfoTip text={`${t.arrival.pdaNote}\n${t.arrival.footNote}`} />
        </div>
      </div>
    </div>
  );
};

export interface RequestListProps {
  plantId: number;
  productionWarehouses: ReplenishmentSettings['warehouses'];
  filters: RequestFilters;
  page: number;
  onPage: (page: number) => void;
  pageSize: number;
  pageSizes: readonly number[];
  onPageSize: (size: number) => void;
  selectedId: number | null;
  onPick: (id: number) => void;
  onUnpick: () => void;
}

export const RequestList = ({
  plantId,
  productionWarehouses,
  filters,
  page,
  onPage,
  pageSize,
  pageSizes,
  onPageSize,
  selectedId,
  onPick,
  onUnpick,
}: RequestListProps) => {
  const list = useRequestList(plantId, filters, page, true, pageSize);

  if (list.isError) {
    return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
  }
  if (list.data === undefined) return <Skeleton variant="rect" height="16rem" />;

  const columns: Column<ReplenishmentRequestView>[] = [
    {
      key: 'no',
      header: tp.columns.requestNo,
      width: '150px',
      align: 'center',
      render: (row) => row.no,
    },
    {
      key: 'origin',
      header: tp.columns.origin,
      width: '72px',
      align: 'center',
      render: (row) => <OriginChip origin={row.origin} />,
    },
    {
      key: 'warehouse',
      header: tp.columns.productionWarehouse,
      render: (row) => {
        const text = productionWarehouseText(
          productionWarehouses,
          row.productionWarehouseId,
          row.productionWarehouseName,
        );
        return (
          <CutHint className="cut-hint-text" text={text}>
            {text}
          </CutHint>
        );
      },
    },
    {
      key: 'productionLine',
      header: tp.columns.productionLine,
      width: '112px',
      align: 'center',
      render: (row) => {
        const text = row.lineCodes.join(', ');
        return (
          <CutHint className="cut-hint-text" text={text}>
            {text}
          </CutHint>
        );
      },
    },
    {
      key: 'lines',
      header: tp.columns.lineCount,
      width: '80px',
      align: 'center',
      render: (row) => tp.itemCount(row.lineCount),
    },
    {
      key: 'receipt',
      header: tp.columns.receipt,
      width: '64px',
      align: 'center',
      render: (row) => receiptText(row),
    },
    {
      key: 'status',
      header: tp.columns.status,
      width: '140px',
      align: 'center',
      render: (row) => <StatusChips request={row} />,
    },
    {
      key: 'requestedAt',
      header: tp.columns.requestedAt,
      width: '104px',
      align: 'center',
      render: (row) => plantMinute(row.requestedAt),
    },
  ];

  const total = list.data.page.total;
  return (
    <>
      <ListTable
        label={tp.listLabel}
        className="replenishment-request-board"
        storageKey="omf-mes:replenishment:columns:requests"
        columns={columns}
        rows={list.data.items}
        getRowId={(row) => String(row.id)}
        empty={<ListEmpty title={filters.unreceived ? tp.emptyUnreceived : tp.empty} />}
        pick={{
          columnKey: 'no',
          label: (row) => tp.pickLabel(row.no),
          currentId: selectedId === null ? null : String(selectedId),
          onPick: (row) => onPick(row.id),
          onUnpick,
        }}
      />
      {list.data.items.length === 0 ? null : (
        <PageNav
          meta={{ page, size: pageSize, total }}
          sizes={pageSizes}
          buttonSize="md"
          onChangePage={onPage}
          onChangeSize={onPageSize}
        />
      )}
    </>
  );
};

export const useRequestCount = (
  plantId: number | null,
  filters: RequestFilters,
  page: number,
  pageSize: number,
): number | undefined => {
  const list = useRequestList(plantId, filters, page, true, pageSize);
  return list.isError ? undefined : list.data?.page.total;
};
