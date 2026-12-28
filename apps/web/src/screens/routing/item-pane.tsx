import { Button, Checkbox, Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { TAB_PAGE_SIZES, type TabPageSize } from '../../patterns/client-page';
import { useApiClient } from '../../patterns/api-context';
import { CutHint } from '../../patterns/cut-hint';
import { hasChangedFilters } from '../../patterns/filter-more';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { type MasterDataPlant, plantIdQuery } from '../../patterns/master-data-plant';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { runRequest } from '../../patterns/request';
import { PagedSelect, Select } from '../../patterns/select';
import {
  type ItemRevisionSummary,
  type ItemStatusChip,
  itemBomQuery,
  toStatusFilters,
} from './queries';
import type { Item, ItemFilters } from './types';
import { resolveRoutingStatus } from './routing-status';

const t = messages.routing;

export const DEFAULT_ITEM_FILTERS: ItemFilters = {
  q: '',
  onlyWithoutRouting: false,
  latestStatus: 'CONFIRMED',
  includeNoBom: false,
};

const SEARCH_PAGE_SIZE = 20;

const STATUS_OPTIONS: { value: ItemStatusChip; label: string }[] = [
  { value: '', label: t.filters.all },
  { value: 'NONE', label: t.values.unregistered },
  { value: 'DRAFT', label: t.values.draft },
  { value: 'CONFIRMED', label: t.values.confirmed },
  { value: 'OBSOLETE', label: t.values.obsolete },
];

const statusChipOf = (filters: ItemFilters): ItemStatusChip =>
  filters.onlyWithoutRouting ? 'NONE' : filters.latestStatus;

const isStatusChip = (value: string): value is ItemStatusChip =>
  STATUS_OPTIONS.some((option) => option.value === value);

export interface ItemFilterBarProps {
  appliedFilters: ItemFilters;
  onApplyFilters: (next: ItemFilters) => void;
  plant?: Pick<MasterDataPlant, 'plantId' | 'isChecking'>;
}

const UNRESTRICTED: Pick<MasterDataPlant, 'plantId' | 'isChecking'> = {
  plantId: '',
  isChecking: false,
};

export interface ItemPaneProps {
  items: Item[];
  isLoading: boolean;
  appliedFilters: ItemFilters;
  onApplyFilters: (next: ItemFilters) => void;
  selectedItemId: number | null;
  onSelect: (itemId: number) => void;
  revisionSummaryOf: (itemId: number) => ItemRevisionSummary | undefined;
  pageMeta: PageNavMeta;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: TabPageSize) => void;
  loadError: ReactNode;
  head?: ReactNode;
}

const hasAnyFilter = (filters: ItemFilters): boolean =>
  filters.q !== '' ||
  filters.onlyWithoutRouting ||
  filters.latestStatus !== '' ||
  filters.includeNoBom;

const isStartFilters = (filters: ItemFilters): boolean =>
  filters.q === DEFAULT_ITEM_FILTERS.q &&
  filters.onlyWithoutRouting === DEFAULT_ITEM_FILTERS.onlyWithoutRouting &&
  filters.latestStatus === DEFAULT_ITEM_FILTERS.latestStatus &&
  filters.includeNoBom === DEFAULT_ITEM_FILTERS.includeNoBom;

export const ItemFilterBar = ({
  appliedFilters,
  onApplyFilters,
  plant = UNRESTRICTED,
}: ItemFilterBarProps) => {
  const { client } = useApiClient();
  const searchId = useId();
  const statusId = useId();
  const [draft, setDraft] = useState<ItemFilters>(appliedFilters);
  const {
    q: appliedQ,
    onlyWithoutRouting: appliedOnlyWithoutRouting,
    latestStatus: appliedLatestStatus,
    includeNoBom: appliedIncludeNoBom,
  } = appliedFilters;

  useEffect(() => {
    setDraft({
      q: appliedQ,
      onlyWithoutRouting: appliedOnlyWithoutRouting,
      latestStatus: appliedLatestStatus,
      includeNoBom: appliedIncludeNoBom,
    });
  }, [appliedQ, appliedOnlyWithoutRouting, appliedLatestStatus, appliedIncludeNoBom]);

  const isChanged = hasChangedFilters(DEFAULT_ITEM_FILTERS, draft, appliedFilters);

  return (
    <div className="filter-bar">
      <div className="field-cell search-select-cell">
        <label className="field-label" htmlFor={searchId}>
          {t.filters.searchLabel}
        </label>
        <PagedSelect
          fitValue
          id={searchId}
          queryKey={[
            'routing-items',
            'item-select',
            appliedFilters.onlyWithoutRouting,
            appliedFilters.latestStatus,
            appliedFilters.includeNoBom,
            plant.plantId,
          ]}
          fetchPage={async (q, page) => {
            const data = await runRequest(() =>
              client.GET('/mdm/items', {
                params: {
                  query: {
                    ...(q === '' ? {} : { q }),
                    ...(appliedFilters.onlyWithoutRouting ? { hasRouting: false } : {}),
                    ...(appliedFilters.latestStatus === ''
                      ? {}
                      : { latestRoutingStatus: appliedFilters.latestStatus }),
                    ...itemBomQuery(appliedFilters),
                    ...plantIdQuery(plant.plantId),
                    page,
                    size: SEARCH_PAGE_SIZE,
                  },
                },
              }),
            );
            return {
              options: data.items.map((item) => ({
                value: item.itemCode,
                label: `${item.itemCode} · ${item.itemName}`,
              })),
              total: data.page.total,
            };
          }}
          selectedOption={draft.q === '' ? null : { value: draft.q, label: draft.q }}
          leadingOptions={[{ value: '', label: t.filters.all }]}
          value={draft.q}
          placeholder={t.filters.all}
          onChange={(value) => setDraft((prev) => ({ ...prev, q: value }))}
          onSearchEnter={(typed) => {
            const next = { ...draft, q: typed };
            setDraft(next);
            onApplyFilters(next);
          }}
        />
      </div>

      <div className="field-cell">
        <label className="field-label" htmlFor={statusId}>
          {t.fields.progressStatus}
        </label>
        <Select
          id={statusId}
          value={statusChipOf(draft)}
          options={STATUS_OPTIONS}
          onChange={(value) => {
            if (!isStatusChip(value)) return;
            setDraft((prev) => ({ ...prev, ...toStatusFilters(value) }));
          }}
        />
      </div>

      <div className="field-cell field-cell-unlabeled">
        <Checkbox
          checked={draft.includeNoBom}
          onChange={(event) => {
            const includeNoBom = event.target.checked;
            setDraft((prev) => ({ ...prev, includeNoBom }));
          }}
        >
          {t.filters.includeNoBom}
        </Checkbox>
      </div>

      <div className="filter-actions field-cell-unlabeled">
        <Button onClick={() => onApplyFilters(draft)}>{messages.common.search}</Button>
        {isChanged && (
          <Button
            variant="outlined"
            onClick={() => {
              setDraft(DEFAULT_ITEM_FILTERS);
              onApplyFilters(DEFAULT_ITEM_FILTERS);
            }}
          >
            {messages.common.reset}
          </Button>
        )}
      </div>
    </div>
  );
};

export const ItemPane = ({
  items,
  isLoading,
  appliedFilters,
  onApplyFilters,
  selectedItemId,
  onSelect,
  revisionSummaryOf,
  pageMeta,
  onChangePage,
  onChangePageSize,
  loadError,
  head,
}: ItemPaneProps) => {
  const columns: Column<Item>[] = [
    {
      key: 'itemCode',
      header: t.fields.itemCode,
      width: '136px',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.itemCode}>
          {row.itemCode}
        </CutHint>
      ),
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.itemName}>
          {row.itemName}
        </CutHint>
      ),
    },
    itemSpecColumn((row) => ({ itemSpec: row.erpSpec })),
    {
      key: 'latestRevision',
      header: t.fields.latestRevision,
      width: '104px',
      align: 'center',
      render: (row) => {
        const summary = revisionSummaryOf(row.itemId);
        if (summary === undefined) return '';
        const revision = summary.latestRevision;
        return revision === null ? t.values.empty : t.values.revision(revision.routingVersion);
      },
    },
    {
      key: 'progressStatus',
      header: t.fields.progressStatus,
      width: '88px',
      align: 'center',
      render: (row) => {
        const summary = revisionSummaryOf(row.itemId);
        if (summary === undefined) return '';
        const revision = summary.latestRevision;
        if (revision === null) {
          return (
            <Chip variant="status" size="sm" status="warning">
              {t.values.unregistered}
            </Chip>
          );
        }
        const status = resolveRoutingStatus(revision.statusCode);
        return (
          <Chip variant="status" size="sm" status={status.tone}>
            {status.label}
          </Chip>
        );
      },
    },
    {
      key: 'revisionCount',
      header: t.fields.revisionCount,
      align: 'center',
      width: '96px',
      render: (row) => {
        const summary = revisionSummaryOf(row.itemId);
        return summary === undefined ? '' : String(summary.revisionCount);
      },
    },
    {
      key: 'defaultRevision',
      header: t.fields.defaultRevision,
      width: '104px',
      align: 'center',
      render: (row) => {
        const summary = revisionSummaryOf(row.itemId);
        if (summary === undefined) return '';
        const revision = summary.defaultRevision;
        return revision === null ? t.values.empty : t.values.revision(revision.routingVersion);
      },
    },
  ];

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.itemNoMatchTitle}
      description={t.empty.itemNoMatchDescription}
      {...(isStartFilters(appliedFilters)
        ? {}
        : {
            action: (
              <Button variant="outlined" onClick={() => onApplyFilters(DEFAULT_ITEM_FILTERS)}>
                {messages.common.reset}
              </Button>
            ),
          })}
    />
  ) : (
    <EmptyState
      size="sm"
      live
      title={t.empty.itemNoneTitle}
      description={t.empty.itemNoneDescription}
    />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.items}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <ListTable
        label={t.panes.itemList}
        storageKey="omf-mes:routing:item-columns"
        className="routing-item-list"
        fitContent
        columns={columns}
        rows={items}
        getRowId={(row) => String(row.itemId)}
        pick={{
          currentId: selectedItemId === null ? null : String(selectedItemId),
          onPick: (row) => onSelect(row.itemId),
        }}
        empty={emptySlot}
      />
    );
  };

  return (
    <section
      className="pane inspection-standard-list-pane routing-item-pane"
      aria-label={t.panes.itemList}
    >
      {head}
      {listSlot()}

      {(loadError === null || loadError === undefined) && !isLoading && (
        <PageNav
          meta={pageMeta}
          buttonSize="md"
          sizes={TAB_PAGE_SIZES}
          onChangePage={onChangePage}
          onChangeSize={onChangePageSize}
        />
      )}
    </section>
  );
};
