import {
  AlertBanner,
  Button,
  Checkbox,
  Chip,
  type Column,
  DatePicker,
  EmptyState,
  SearchInput,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { runRequest } from '../../patterns/request';
import { Select } from '../../patterns/select';
import { lookupDisplayLabelWithInactive } from '../../patterns/lookup-display';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { PageNav } from '../../patterns/page-nav';
import {
  DEFAULT_LOT_PAGE_SIZE,
  LOT_PAGE_SIZES,
  type LotPageSize,
} from '../lot-status-history/filters';
import {
  itemCodeAndName,
  useItemNameSources,
  useLocationNameSources,
  useWarehouseReferenceOptions,
  type ReferenceOptionsResult,
} from '../lot-status-history/reference-options';
import {
  lotStatusTone,
  useLotStatusOptions,
  useLotTypeOptions,
} from '../lot-status-history/options';
import { ItemFilterField } from '../lot-status-history/item-filter-field';
import { useUomCodeOf, withUom } from '../lot-status-history/uoms';
import { useWorkOrderCloseUomLookup } from '../work-order-close/candidate-references';
import {
  EMPTY_SUSPICIOUS_MATERIAL_FILTERS,
  reconcileSuspiciousMaterialSelection,
  toSelectedLotSnapshot,
  toSuspiciousMaterialQuery,
  validateSuspiciousMaterialPeriod,
  type SelectedLotSnapshot,
  type SuspiciousMaterialFilters,
} from './candidate-model';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';

type Lot = components['schemas']['LotQualityStatus'];
const t = messages.suspiciousMaterialHold.candidate;
const tHistory = messages.lotStatusHistory;

const SPLIT_KEY = 'omf-mes:suspicious-material-hold:split';
const SPLIT_ORIENTATION_KEY = 'omf-mes:suspicious-material-hold:split-orientation';

interface Props {
  isLocked: boolean;
  selection: SelectedLotSnapshot[];
  onSelectionChange: (selection: SelectedLotSnapshot[]) => void;
  onAvailabilityChange?: (ready: boolean) => void;
  detail: ReactNode;
}

const referenceLabel = (
  query: { data?: ReferenceOptionsResult; isPending: boolean; isError: boolean } | undefined,
  id: number | undefined,
  fallback: string,
): string => {
  if (id === undefined || query === undefined || query.isPending || query.isError) return fallback;
  return query.data?.entries.find((entry) => entry.value === String(id))?.label ?? fallback;
};

const EMPTY = '—';
const SELECT_COLUMN_WIDTH = 56;
const quantity = (value: number): string => new Intl.NumberFormat('ko-KR').format(value);

const OneLine = ({ text }: { text: string }) => (
  <span className="lot-status-one-line" title={text}>
    {text}
  </span>
);

const sameSelection = (left: SelectedLotSnapshot[], right: SelectedLotSnapshot[]): boolean =>
  JSON.stringify(left) === JSON.stringify(right);
const formatDateTime = (value: string | undefined): string => {
  if (value === undefined) return t.values.transitionNone;
  return formatPlantDateTime(value) ?? value;
};

export const SuspiciousMaterialCandidatePane = ({
  isLocked,
  selection,
  onSelectionChange,
  onAvailabilityChange,
  detail,
}: Props) => {
  const { client } = useApiClient();
  const [draft, setDraft] = useState(EMPTY_SUSPICIOUS_MATERIAL_FILTERS);
  const [filters, setFilters] = useState(EMPTY_SUSPICIOUS_MATERIAL_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<LotPageSize>(DEFAULT_LOT_PAGE_SIZE);
  const candidates = useQuery({
    queryKey: ['suspicious-material-hold', 'candidates', filters, page, pageSize],
    placeholderData: keepPreviousData,
    enabled: !isLocked,
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/lot-statuses', {
          params: { query: toSuspiciousMaterialQuery(filters, page, pageSize) },
        }),
      ),
  });
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit(SPLIT_KEY, 0.6);
  const layout = useSplitOrientation(SPLIT_ORIENTATION_KEY);
  const warehouseFieldId = useId();
  const periodFromId = useId();
  const periodToId = useId();
  const periodReasonId = useId();
  const periodError = validateSuspiciousMaterialPeriod(draft);
  const periodReason =
    periodError === 'invalid'
      ? messages.lotStatusTransition.candidate.filters.periodInvalid
      : periodError === 'reversed'
        ? messages.lotStatusTransition.candidate.filters.periodReversed
        : null;
  const more = useFilterMore();
  const warehouses = useWarehouseReferenceOptions();
  const inCurrentPlant = useCurrentPlantFilter();
  const rows = candidates.data?.items ?? [];
  const itemNames = useItemNameSources(rows.map((row) => row.itemId));
  const locationsByWarehouse = useLocationNameSources(
    rows.flatMap((row) => (row.warehouseId === undefined ? [] : [row.warehouseId])),
  );
  const locationsOf = (warehouseId: number | undefined) =>
    warehouseId === undefined ? undefined : locationsByWarehouse.get(warehouseId);
  const statuses = useLotStatusOptions();
  const lotTypes = useLotTypeOptions();
  const uoms = useWorkOrderCloseUomLookup();
  const uomCodeOf = useUomCodeOf();
  const ready = candidates.data !== undefined && !candidates.isFetching && !candidates.isError;

  useEffect(() => onAvailabilityChange?.(ready), [onAvailabilityChange, ready]);

  useEffect(() => {
    if (candidates.isError) {
      if (selection.length > 0) onSelectionChange([]);
      return;
    }
    if (!ready || candidates.data === undefined) return;
    const next = reconcileSuspiciousMaterialSelection(selection, {
      kind: 'SUCCESS',
      items: candidates.data.items,
    }).map((value) => {
      const previous = selection.find(({ lotId }) => lotId === value.lotId);
      return {
        ...value,
        locationLabel:
          previous !== undefined &&
          previous.warehouseId === value.warehouseId &&
          previous.locationId === value.locationId
            ? previous.locationLabel
            : null,
        uomLabel:
          previous !== undefined && previous.uomId === value.uomId ? previous.uomLabel : null,
      };
    });
    if (!sameSelection(selection, next)) onSelectionChange(next);
  }, [candidates.data, candidates.isError, onSelectionChange, ready, selection]);

  const move = (
    nextFilters: SuspiciousMaterialFilters,
    nextPage: number,
    nextSize: LotPageSize = pageSize,
  ): void => {
    if (isLocked) return;
    onSelectionChange([]);
    setPage(nextPage);
    setPageSize(nextSize);
    setFilters(nextFilters);
  };
  const apply = (): void => {
    if (periodError !== null) return;
    move({ ...draft }, 1);
  };
  const reset = (): void => {
    if (isLocked) return;
    setDraft(EMPTY_SUSPICIOUS_MATERIAL_FILTERS);
    move(EMPTY_SUSPICIOUS_MATERIAL_FILTERS, 1);
  };
  const isChanged = hasChangedFilters(EMPTY_SUSPICIOUS_MATERIAL_FILTERS, draft, filters);
  const removeChip = (key: 'itemId' | 'warehouseId'): void => {
    if (isLocked) return;
    setDraft((current) => ({ ...current, [key]: '' }));
    move({ ...filters, [key]: '' }, 1);
  };
  const toSnapshot = (row: Lot): SelectedLotSnapshot | null => {
    const snapshot = toSelectedLotSnapshot(row);
    if (snapshot === null) return null;
    const warehouse = referenceLabel(warehouses, row.warehouseId, '');
    const location = referenceLabel(locationsOf(row.warehouseId), row.locationId, '');
    const unit =
      row.uomId === undefined || uoms.isLoading || uoms.isError || uoms.truncated
        ? ''
        : (uoms.entries.find(({ uomId }) => uomId === row.uomId)?.label ?? '');
    return {
      ...snapshot,
      locationLabel: warehouse === '' || location === '' ? null : `${warehouse} / ${location}`,
      uomLabel: unit === '' ? null : unit,
    };
  };
  const toggle = (row: Lot): void => {
    if (isLocked) return;
    if (selection.some((value) => value.lotId === row.lotId))
      onSelectionChange(selection.filter((value) => value.lotId !== row.lotId));
    else {
      const snapshot = toSnapshot(row);
      if (snapshot !== null) onSelectionChange([...selection, snapshot]);
    }
  };
  const selectableRows = rows.filter((row) => toSelectedLotSnapshot(row) !== null);
  const pickedOnPage = selectableRows.filter((row) =>
    selection.some((value) => value.lotId === row.lotId),
  ).length;
  const allPicked = selectableRows.length > 0 && pickedOnPage === selectableRows.length;
  const toggleAll = (): void => {
    if (isLocked) return;
    if (allPicked) {
      const pageIds = new Set(selectableRows.map((row) => row.lotId));
      onSelectionChange(selection.filter((value) => !pageIds.has(value.lotId)));
      return;
    }
    const added = selectableRows
      .filter((row) => !selection.some((value) => value.lotId === row.lotId))
      .flatMap((row) => {
        const snapshot = toSnapshot(row);
        return snapshot === null ? [] : [snapshot];
      });
    onSelectionChange([...selection, ...added]);
  };
  const statusLabel = (code: string): string =>
    statuses.data?.isTruncated === false
      ? (statuses.data.items.find((item) => item.code === code)?.label ?? t.values.statusUnknown)
      : t.values.statusUnknown;
  const itemParts = (itemId: number): { code: string; name: string } =>
    itemCodeAndName(
      itemNames.get(itemId) ?? { entries: [], isError: false, isLoading: true },
      itemId,
    );
  const lotTypeLabel = (code: string): string =>
    lotTypes.data?.items.find((item) => item.code === code)?.label ??
    messages.lotStatusHistory.values.unlisted(code);
  const locationLabel = (row: Lot): string => {
    if (row.warehouseId === undefined) return EMPTY;
    const warehouse = referenceLabel(warehouses, row.warehouseId, t.values.warehouseUnknown);
    if (row.locationId === undefined) return warehouse;
    return `${warehouse} / ${referenceLabel(locationsOf(row.warehouseId), row.locationId, t.values.locationUnknown)}`;
  };
  const selectColumn: Column<Lot> = {
    key: 'select',
    header: (
      <Checkbox
        aria-label={t.actions.selectAll}
        checked={allPicked}
        indeterminate={pickedOnPage > 0 && !allPicked}
        disabled={isLocked || !ready || selectableRows.length === 0}
        onChange={toggleAll}
      />
    ),
    align: 'center',
    width: `${String(SELECT_COLUMN_WIDTH)}px`,
    render: (row) => (
      <Checkbox
        aria-label={t.actions.select(row.lotNo)}
        checked={selection.some((value) => value.lotId === row.lotId)}
        disabled={isLocked || !ready || toSelectedLotSnapshot(row) === null}
        onChange={() => toggle(row)}
      />
    ),
  };
  const columns: Column<Lot>[] = [
    {
      key: 'lot',
      header: t.fields.lotNo,
      width: '260px',
      render: (row) => {
        const text = row.fullyHeld ? t.values.fullyHeld(row.lotNo) : row.lotNo;

        return (
          <span className="lot-no-with-type">
            {row.lotTypeCode !== undefined && (
              <Chip variant="status" status="info" size="sm">
                {lotTypeLabel(row.lotTypeCode)}
              </Chip>
            )}
            <OneLine text={text} />
          </span>
        );
      },
    },
    {
      key: 'itemCode',
      header: t.fields.itemCode,
      width: '140px',
      render: (row) => <OneLine text={itemParts(row.itemId).code} />,
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      width: '200px',
      render: (row) => <OneLine text={itemParts(row.itemId).name} />,
    },
    {
      key: 'location',
      header: t.fields.location,
      width: '280px',
      render: (row) => <OneLine text={locationLabel(row)} />,
    },
    {
      key: 'quantity',
      header: t.fields.quantity,
      align: 'end',
      width: '120px',
      render: (row) => (
        <OneLine
          text={
            row.onHandQty === undefined
              ? EMPTY
              : withUom(quantity(row.onHandQty), uomCodeOf(row.uomId ?? null))
          }
        />
      ),
    },
    {
      key: 'status',
      header: t.fields.status,
      align: 'center',
      width: '88px',
      render: (row) => (
        <Chip variant="status" status={lotStatusTone(row.lotStatusCode)} size="sm">
          {statusLabel(row.lotStatusCode)}
        </Chip>
      ),
    },
    {
      key: 'latestTransition',
      header: t.fields.latestTransition,
      align: 'center',
      width: '160px',
      render: (row) =>
        row.latestTransitionAt === undefined ? (
          <OneLine text={t.values.transitionNone} />
        ) : (
          <time dateTime={row.latestTransitionAt}>{formatDateTime(row.latestTransitionAt)}</time>
        ),
    },
  ];
  const ordered = useColumnOrder('omf-mes:lot-status:columns:suspicious:order', columns);
  const resizable = useColumnWidths('omf-mes:lot-status:columns:suspicious', ordered, {
    fitContent: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true, reserve: SELECT_COLUMN_WIDTH });
  const options = (data: ReferenceOptionsResult | undefined) =>
    data?.entries.map(({ value, label }) => ({ value, label })) ?? [];
  const chipOf = (
    key: 'itemId' | 'warehouseId',
    label: string,
    value: string,
  ): HiddenFilterChip<'itemId' | 'warehouseId'> => ({
    key,
    label: `${label}: ${value}`,
    removeLabel: messages.common.filterMore.remove(label),
  });
  const filterItemId = filters.itemId === '' ? undefined : Number(filters.itemId);
  const filterItemNames = useItemNameSources(filterItemId === undefined ? [] : [filterItemId]);
  const hiddenChips = [
    ...(filterItemId === undefined
      ? []
      : [
          chipOf(
            'itemId',
            t.fields.item,
            lookupDisplayLabelWithInactive(
              filterItemNames.get(filterItemId) ?? { entries: [], isError: false, isLoading: true },
              filterItemId,
            ),
          ),
        ]),
    ...(filters.warehouseId === ''
      ? []
      : [
          chipOf(
            'warehouseId',
            t.fields.warehouse,
            referenceLabel(
              warehouses,
              Number(filters.warehouseId),
              warehouses.isPending
                ? messages.common.reference.loading
                : messages.common.reference.unknown,
            ),
          ),
        ]),
  ];
  const meta = candidates.data?.page;
  const currentPage = meta !== undefined && meta.page > 0 ? meta.page : page;
  const shownPageSize: LotPageSize = LOT_PAGE_SIZES.find((size) => size === meta?.size) ?? pageSize;

  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: messages.common.inspectionHub.listCollapse,
    expandLabel: messages.common.inspectionHub.listExpand,
    detail: split.detail,
    layout: layout.control,
    count: meta?.total,
  };
  return (
    <div className="suspicious-material-hold-flow">
      <section
        ref={aboveRef}
        className="pane lot-status-search"
        aria-label={tHistory.lotFilter.pane}
      >
        <div className="filter-bar lot-status-filter lot-status-transition-filter">
          <div className="field-cell">
            <label className="field-label" htmlFor={periodFromId}>
              {t.fields.periodFrom}
            </label>
            <DatePicker
              id={periodFromId}
              className="lot-status-date-field suspicious-material-hold-date-field"
              placeholder={t.fields.periodFromPlaceholder}
              disabled={isLocked}
              invalid={draft.from === '' && draft.to !== ''}
              value={draft.from === '' ? null : draft.from}
              onChange={(from) => setDraft((current) => ({ ...current, from }))}
            />
          </div>
          <div className="field-cell">
            <label className="field-label" htmlFor={periodToId}>
              {t.fields.periodTo}
            </label>
            <DatePicker
              id={periodToId}
              className="lot-status-date-field suspicious-material-hold-date-field"
              placeholder={t.fields.periodToPlaceholder}
              disabled={isLocked}
              invalid={(draft.to === '' && draft.from !== '') || periodReason !== null}
              value={draft.to === '' ? null : draft.to}
              onChange={(to) => setDraft((current) => ({ ...current, to }))}
              aria-describedby={periodReason === null ? undefined : periodReasonId}
            />
            {periodReason !== null && (
              <span id={periodReasonId} className="field-error" role="alert">
                {periodReason}
              </span>
            )}
          </div>
          <SearchInput
            containerClassName="lot-status-filter-lot-no"
            label={t.fields.lotScan}
            placeholder={tHistory.lotFilter.lotNoScanPlaceholder}
            value={draft.q}
            disabled={isLocked}
            onChange={(event) => setDraft((value) => ({ ...value, q: event.target.value }))}
            onSearch={apply}
            clearLabel={messages.common.clear}
          />
          <div className="field-cell field-cell-unlabeled suspicious-material-hold-exclude-held">
            <Checkbox
              checked={draft.excludeFullyHeld}
              disabled={isLocked}
              onChange={(event) => {
                const excludeFullyHeld = event.target.checked;
                setDraft((current) => ({ ...current, excludeFullyHeld }));
                move({ ...filters, excludeFullyHeld }, 1);
              }}
            >
              {t.fields.excludeFullyHeld}
            </Checkbox>
          </div>
          <div className="filter-actions field-cell-unlabeled lot-status-filter-actions">
            <Button
              variant="filled"
              disabled={isLocked || periodError !== null}
              aria-describedby={periodReason === null ? undefined : periodReasonId}
              onClick={apply}
            >
              {t.actions.search}
            </Button>
            {isChanged && (
              <Button variant="outlined" disabled={isLocked} onClick={reset}>
                {t.actions.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
        </div>
        <div id={more.id} hidden={!more.isOpen}>
          <div className="filter-bar lot-status-filter lot-status-transition-filter">
            <ItemFilterField
              label={t.fields.itemSearch}
              value={draft.itemId}
              disabled={isLocked}
              onChange={(itemId) => setDraft((current) => ({ ...current, itemId }))}
            />
            <div className="field-cell lot-status-filter-place">
              <label className="field-label" htmlFor={warehouseFieldId}>
                {t.fields.warehouseSearch}
              </label>
              <Select
                id={warehouseFieldId}
                value={draft.warehouseId}
                options={[
                  { value: '', label: t.values.all },
                  ...(warehouses.data?.entries ?? [])
                    .filter((entry) => inCurrentPlant(entry.plantId))
                    .map(({ value, label }) => ({ value, label })),
                ]}
                disabled={isLocked}
                searchable
                onChange={(warehouseId) => setDraft((current) => ({ ...current, warehouseId }))}
              />
            </div>
          </div>
        </div>
        <HiddenFilterChips open={more.isOpen} chips={hiddenChips} onRemove={removeChip} />
      </section>
      <div
        ref={splitRef}
        className={`po-board-split inspection-split lot-status-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <section className="pane lot-status-pane suspicious-material-hold-pane" aria-label={t.pane}>
          <PaneListHead title={t.pane} collapse={listCollapse} />
          {candidates.isError ? (
            <AlertBanner
              variant="error"
              title={t.failed}
              action={<Button onClick={() => void candidates.refetch()}>{t.actions.retry}</Button>}
            />
          ) : candidates.isPending ? (
            <div role="status" aria-label={t.loading}>
              <SkeletonText lines={3} />
            </div>
          ) : (
            <>
              <div
                ref={fit.ref}
                className="wide-table lot-status-table suspicious-material-hold-table inspection-queue-table cells-start"
                style={resizable.style}
                aria-busy={candidates.isFetching}
                onClick={(event) => {
                  const target = event.target as Element;
                  if (target.closest('button, input, label, a') !== null) return;
                  const row = target.closest('tbody tr');
                  if (row === null || row.parentElement === null) return;
                  const picked =
                    candidates.data.items[Array.from(row.parentElement.children).indexOf(row)];
                  if (picked !== undefined && ready && toSelectedLotSnapshot(picked) !== null)
                    toggle(picked);
                }}
              >
                <Table
                  density="compact"
                  caption={t.pane}
                  columns={[selectColumn, ...fit.columns]}
                  rows={candidates.data.items}
                  getRowId={(row) => String(row.lotId)}
                  sort={null}
                  empty={
                    <EmptyState
                      size="sm"
                      live
                      icon={<PaneEmptyIcon name="assignment" />}
                      title={t.empty}
                      description={t.emptyHint}
                    />
                  }
                />
              </div>
              {meta !== undefined && (
                <PageNav
                  sizes={LOT_PAGE_SIZES}
                  meta={{ page: currentPage, size: shownPageSize, total: meta.total }}
                  onChangePage={(next) => move(filters, next)}
                  onChangeSize={(size) => move(filters, 1, size)}
                  controlSize="sm"
                  buttonSize="md"
                  disabled={isLocked}
                />
              )}
            </>
          )}
        </section>
        <PaneSplitter
          label={messages.common.inspectionHub.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={listCollapse}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={messages.common.inspectionHub.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}
        <div className="suspicious-material-hold-detail">{detail}</div>
      </div>
    </div>
  );
};
