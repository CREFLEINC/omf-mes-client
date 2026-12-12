import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  Icon,
  SearchInput,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { useFitColumns } from '../../patterns/column-fit';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { UsageName } from '../../patterns/usage-chip';
import { hasAnyPartnerFilter, LIST_PAGE_SIZES, type ListPageSize } from './filters';
import type { PageView } from './pagination';
import type { Partner, PartnerFilters } from './types';

const t = messages.commonCode;

export const EMPTY_PARTNER_FILTERS: PartnerFilters = { q: '', includeInactive: false };

export interface PartnerListPaneProps {
  partners: Partner[];
  isLoading: boolean;
  appliedFilters: PartnerFilters;
  onApplyFilters: (next: PartnerFilters) => void;
  pageView: PageView;
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: ListPageSize) => void;
  selectedPartnerId: number | null;
  onSelect: (partnerId: number) => void;
  loadError: ReactNode;
  layout?: (parts: { filter: ReactNode; list: ReactNode }) => ReactNode;
}

export const PartnerListPane = ({
  partners,
  isLoading,
  appliedFilters,
  onApplyFilters,
  pageView,
  pageMeta,
  onChangePage,
  onChangePageSize,
  selectedPartnerId,
  onSelect,
  loadError,
  layout,
}: PartnerListPaneProps) => {
  const [draft, setDraft] = useState<PartnerFilters>(appliedFilters);
  const searchRef = useFitPlaceholderWidth(t.filters.partnerSearchPlaceholder);
  const { q: appliedQ, includeInactive: appliedIncludeInactive } = appliedFilters;

  useEffect(() => {
    setDraft({ q: appliedQ, includeInactive: appliedIncludeInactive });
  }, [appliedQ, appliedIncludeInactive]);

  const baseColumns: Column<Partner>[] = [
    {
      key: 'partnerCode',
      header: t.partner.fields.partnerCode,
      width: '160px',
      render: (row) => (
        <button
          type="button"
          className="users-roles-row-pick"
          aria-current={row.partnerId === selectedPartnerId ? 'true' : undefined}
          onClick={() => onSelect(row.partnerId)}
        >
          {row.partnerCode}
        </button>
      ),
    },
    {
      key: 'partnerName',
      header: t.partner.fields.partnerName,
      render: (row) => <UsageName isActive={row.isActive}>{row.partnerName}</UsageName>,
    },
  ];
  const ordered = useColumnOrder('omf-mes:common-code:columns:partners:order', baseColumns);
  const resizable = useColumnWidths('omf-mes:common-code:columns:partners', ordered);
  const fit = useFitColumns(resizable.columns);

  const emptySlot = ((): ReactNode => {
    if (pageView.isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="last_page" size={20} />
            </span>
          }
          title={t.empty.beyondLastTitle}
          description={t.empty.beyondLastDescription}
          action={
            <Button variant="outlined" onClick={() => onChangePage(1)}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    if (hasAnyPartnerFilter(appliedFilters)) {
      return (
        <EmptyState
          size="sm"
          live
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="search_off" size={20} />
            </span>
          }
          title={t.partner.empty.noMatchTitle}
          description={t.partner.empty.noMatchDescription}
          action={
            <Button variant="outlined" onClick={() => onApplyFilters(EMPTY_PARTNER_FILTERS)}>
              {messages.common.reset}
            </Button>
          }
        />
      );
    }

    return (
      <EmptyState
        size="sm"
        live
        icon={
          <span className="inspection-standard-empty-icon">
            <Icon name="handshake" size={20} />
          </span>
        }
        title={t.partner.empty.noneTitle}
        description={t.partner.empty.noneDescription}
      />
    );
  })();

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.partners}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div
        ref={fit.ref}
        className="users-roles-list inspection-queue-table"
        style={resizable.style}
        onClick={(event) => {
          const target = event.target;
          if (!(target instanceof Element)) return;
          if (target.closest('button, a, input, select, textarea') !== null) return;
          target
            .closest('tbody tr')
            ?.querySelector<HTMLButtonElement>('.users-roles-row-pick')
            ?.click();
        }}
      >
        <Table
          density="compact"
          columns={fit.columns}
          rows={partners}
          getRowId={(row) => String(row.partnerId)}
          empty={emptySlot}
        />
      </div>
    );
  };

  const isChanged = hasChangedFilters(EMPTY_PARTNER_FILTERS, draft, appliedFilters);

  const filter = (
    <>
      <div className="filter-bar common-code-filter">
        <SearchInput
          containerClassName={FIT_PLACEHOLDER_CLASS}
          label={t.filters.partnerSearchLabel}
          placeholder={t.filters.partnerSearchPlaceholder}
          ref={searchRef}
          value={draft.q}
          onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
          onSearch={(value) => onApplyFilters({ ...draft, q: value })}
          clearLabel={messages.common.clear}
        />

        <div className="field-cell field-cell-unlabeled">
          <Checkbox
            checked={appliedFilters.includeInactive}
            onChange={(event) =>
              onApplyFilters({ ...appliedFilters, includeInactive: event.target.checked })
            }
          >
            {messages.common.includeInactive}
          </Checkbox>
        </div>

        <div className="filter-actions field-cell-unlabeled">
          <Button onClick={() => onApplyFilters(draft)}>{messages.common.search}</Button>
          {isChanged && (
            <Button
              variant="outlined"
              onClick={() => {
                setDraft(EMPTY_PARTNER_FILTERS);
                onApplyFilters(EMPTY_PARTNER_FILTERS);
              }}
            >
              {messages.common.reset}
            </Button>
          )}
        </div>
      </div>
    </>
  );

  const list = (
    <>
      <div className="users-roles-list-body">{listSlot()}</div>
      {pageMeta !== null && (loadError === null || loadError === undefined) && (
        <PageNav<ListPageSize>
          meta={pageMeta}
          sizes={LIST_PAGE_SIZES}
          buttonSize="md"
          onChangePage={onChangePage}
          onChangeSize={onChangePageSize}
        />
      )}
    </>
  );

  if (layout !== undefined) return layout({ filter, list });

  return (
    <section className="pane" aria-label={t.panes.partner}>
      {filter}
      {list}
    </section>
  );
};
