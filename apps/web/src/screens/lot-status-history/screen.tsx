import { Breadcrumb, EmptyState, PageHeader } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { usePageHub } from '../../patterns/page-hub';
import { PaneSplitter, useFitToViewport, usePaneSplit } from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import {
  ALL_LOT_TYPES,
  EMPTY_LOT_FILTERS,
  readLotFilters,
  readLotPage,
  readLotPageSize,
  type LotPageSize,
  readSelectedLotId,
  toAppliedLotSearchParams,
  toInboundLotParam,
  withLotPageSize,
  withSelectedLot,
  type LotFilters,
  type LotStatusSort,
} from './filters';
import { CurrentResults } from './current-results';
import { LotDetailPane } from './lot-detail-pane';
import { LotFilterBar, type FilterOption } from './lot-filter-bar';
import { useLotStatusOptions, useLotTypeOptions, type LotCodeOption } from './options';
import { useWarehouseReferenceOptions, type ReferenceOption } from './reference-options';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';
import { isWarehouseChoice } from '../../patterns/warehouse-choice';

const t = messages.lotStatusHistory;
const hubText = messages.common.inspectionHub;

const LOT_STATUS_ORIENTATION_KEY = 'omf-mes:lot-status:split-orientation';

const inactiveLabel = (label: string, isActive: boolean): string =>
  isActive ? label : t.values.inactive(label);

const toCodeOptions = (items: readonly LotCodeOption[] | undefined): FilterOption[] =>
  items?.map((item) => ({
    value: item.code,
    label: inactiveLabel(item.label, item.isActive),
  })) ?? [];

const toReferenceOptions = (items: readonly ReferenceOption[] | undefined): FilterOption[] =>
  items?.map((item) => ({
    value: item.value,
    label: inactiveLabel(item.label, item.isActive),
  })) ?? [];

interface LotBoardProps {
  filters: LotFilters;
  page: number;
  selectedLotId: number | null;
  onSearch: (filters: LotFilters) => void;
  onReset: () => void;
  onSortChange: (sort: LotStatusSort) => void;
  onPageChange: (page: number) => void;
  pageSize: LotPageSize;
  onPageSizeChange: (size: LotPageSize) => void;
  onSelectLot: (lotId: number | null) => void;
}

const LotBoard = ({
  filters,
  page,
  selectedLotId,
  onSearch,
  onReset,
  onSortChange,
  onPageChange,
  pageSize,
  onPageSizeChange,
  onSelectLot,
}: LotBoardProps) => {
  const lotTypes = useLotTypeOptions();
  const lotStatuses = useLotStatusOptions();
  const warehouses = useWarehouseReferenceOptions();
  const inCurrentPlant = useCurrentPlantFilter();

  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:lot-status:split');
  const [listTotal, setListTotal] = useState<number | undefined>(undefined);
  const layout = useSplitOrientation(LOT_STATUS_ORIENTATION_KEY);

  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: hubText.listCollapse,
    expandLabel: hubText.listExpand,
    detail: split.detail,
    layout: layout.control,
    count: listTotal,
  };
  return (
    <div className="lot-status-workspace">
      <section ref={aboveRef} className="pane lot-status-search" aria-label={t.lotFilter.pane}>
        <LotFilterBar
          appliedFilters={filters}
          lotTypeOptions={toCodeOptions(lotTypes.data?.items)}
          statusOptions={toCodeOptions(lotStatuses.data?.items)}
          warehouseOptions={toReferenceOptions(
            warehouses.data?.entries.filter(
              (entry) =>
                inCurrentPlant(entry.plantId) && isWarehouseChoice(entry, filters.warehouse),
            ),
          )}
          onSearch={onSearch}
          onReset={onReset}
        />
      </section>
      <div
        ref={splitRef}
        className={`po-board-split inspection-split lot-status-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <CurrentResults
          onTotalChange={setListTotal}
          collapse={listCollapse}
          filters={filters}
          page={page}
          statusOptions={toCodeOptions(lotStatuses.data?.items)}
          lotTypeOptions={toCodeOptions(lotTypes.data?.items)}
          onSortChange={onSortChange}
          onPageChange={onPageChange}
          pageSize={pageSize}
          onPageSizeChange={onPageSizeChange}
          onSelectLot={onSelectLot}
          selectedLotId={selectedLotId}
          onFilterInboundLot={(ref) =>
            onSearch({
              ...filters,
              inboundLot: toInboundLotParam(ref),
              lotType: filters.lotType === '' ? ALL_LOT_TYPES : filters.lotType,
            })
          }
        />
        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={listCollapse}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={hubText.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}
        <section
          className="pane lot-status-pane lot-status-detail-dialog"
          aria-label={t.detail.title}
        >
          {selectedLotId === null ? (
            <>
              <EmptyState
                size="sm"
                icon={<PaneEmptyIcon name="layers" />}
                title={t.detail.pick}
                description={t.detail.pickHint}
              />
            </>
          ) : (
            <LotDetailPane
              key={selectedLotId}
              lotId={selectedLotId}
              lotTypeOptions={toCodeOptions(lotTypes.data?.items)}
              statusOptions={toCodeOptions(lotStatuses.data?.items)}
            />
          )}
        </section>
      </div>
    </div>
  );
};

export const LotStatusHistoryScreen = () => {
  const hub = usePageHub();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readLotFilters(searchParams), [searchParams]);
  const page = readLotPage(searchParams);
  const pageSize = readLotPageSize(searchParams);
  const selectedLotId = readSelectedLotId(searchParams);

  const apply = (next: LotFilters): void => {
    setSearchParams((current) => toAppliedLotSearchParams(current, next, 1));
  };
  const changePage = (nextPage: number): void => {
    setSearchParams((current) => toAppliedLotSearchParams(current, filters, nextPage));
  };
  const changeSort = (sort: LotStatusSort): void => {
    setSearchParams((current) => toAppliedLotSearchParams(current, { ...filters, sort }, 1));
  };

  return (
    <>
      {hub === null && (
        <PageHeader
          title={t.title}
          breadcrumb={
            <Breadcrumb
              items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}
      <LotBoard
        filters={filters}
        page={page}
        selectedLotId={selectedLotId}
        onSearch={apply}
        onReset={() => apply(EMPTY_LOT_FILTERS)}
        onSortChange={changeSort}
        onPageChange={changePage}
        pageSize={pageSize}
        onPageSizeChange={(size) => setSearchParams((current) => withLotPageSize(current, size))}
        onSelectLot={(lotId) =>
          setSearchParams((current) =>
            withSelectedLot(current, lotId === selectedLotId ? null : lotId),
          )
        }
      />
    </>
  );
};
