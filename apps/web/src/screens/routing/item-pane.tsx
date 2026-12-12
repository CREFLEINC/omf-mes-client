import { Button, Chip, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { TAB_PAGE_SIZES, type TabPageSize } from '../../patterns/client-page';
import { useApiClient } from '../../patterns/api-context';
import { hasChangedFilters } from '../../patterns/filter-more';
import { type MasterDataPlant, plantIdQuery } from '../../patterns/master-data-plant';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { runRequest } from '../../patterns/request';
import { PagedSelect } from '../../patterns/select';
import { type ItemRevisionSummary } from './queries';
import type { Item, ItemFilters } from './types';
import { resolveRoutingStatus } from './routing-status';

const t = messages.routing;

export const DEFAULT_ITEM_FILTERS: ItemFilters = {
  q: '',
  onlyWithoutRouting: false,
  latestStatus: '',
};

const SEARCH_PAGE_SIZE = 20;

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
  filters.q !== '' || filters.onlyWithoutRouting || filters.latestStatus !== '';

export const ItemFilterBar = ({
  appliedFilters,
  onApplyFilters,
  plant = UNRESTRICTED,
}: ItemFilterBarProps) => {
  const { client } = useApiClient();
  const searchId = useId();
  const [draft, setDraft] = useState<ItemFilters>(appliedFilters);
  const {
    q: appliedQ,
    onlyWithoutRouting: appliedOnlyWithoutRouting,
    latestStatus: appliedLatestStatus,
  } = appliedFilters;

  useEffect(() => {
    setDraft({
      q: appliedQ,
      onlyWithoutRouting: appliedOnlyWithoutRouting,
      latestStatus: appliedLatestStatus,
    });
  }, [appliedQ, appliedOnlyWithoutRouting, appliedLatestStatus]);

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
        <button
          type="button"
          className="inspection-standard-plan-open routing-item-open"
          aria-current={row.itemId === selectedItemId ? 'true' : undefined}
          title={row.itemCode}
          onClick={() => onSelect(row.itemId)}
        >
          {row.itemCode}
        </button>
      ),
    },
    { key: 'itemName', header: t.fields.itemName },
    {
      key: 'latestRevision',
      header: t.fields.latestRevision,
      width: '104px',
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
      align: 'center',
      width: '88px',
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
      align: 'end',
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
      render: (row) => {
        const summary = revisionSummaryOf(row.itemId);
        if (summary === undefined) return '';
        const revision = summary.defaultRevision;
        return revision === null ? t.values.empty : t.values.revision(revision.routingVersion);
      },
    },
  ];

  const ordered = useColumnOrder('omf-mes:routing:item-columns:order', columns);
  const resizable = useColumnWidths('omf-mes:routing:item-columns', ordered, { fitContent: true });
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.itemNoMatchTitle}
      description={t.empty.itemNoMatchDescription}
      action={
        <Button variant="outlined" onClick={() => onApplyFilters(DEFAULT_ITEM_FILTERS)}>
          {messages.common.reset}
        </Button>
      }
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
      <div
        ref={fit.ref}
        className="inspection-queue-table inspection-standard-plan-rows inspection-standard-table-box wide-table"
        style={resizable.style}
        onClick={(event) => {
          const target = event.target as Element;
          if (target.closest('button, a, input, select, textarea') !== null) return;
          target
            .closest('tbody tr')
            ?.querySelector<HTMLButtonElement>('.routing-item-open')
            ?.click();
        }}
      >
        <Table
          density="compact"
          columns={fit.columns}
          rows={items}
          getRowId={(row) => String(row.itemId)}
          empty={emptySlot}
        />
      </div>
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
