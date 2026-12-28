import {
  AlertBanner,
  Button,
  Chip,
  EmptyState,
  Icon,
  IconButton,
  SkeletonText,
  Tabs,
  useToast,
  type TabItem,
} from '@crefle/web-ui';
import type { MaterialStock } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { useDeselectConfirm } from '../../patterns/deselect-confirm';
import { selectableLookupOptions } from '../../patterns/lookup-display';
import { useCurrentPlantFilter, useMasterDataPlant } from '../../patterns/master-data-plant';
import {
  STOCK_SCOPE_ITEM_TYPES,
  StockScopeContext,
  type StockScope,
} from '../../patterns/stock-scope';
import { DisposalBatchDialog } from '../product-disposal-request/batch-dialog';
import { stockAdjustKeys } from '../stock-adjust/queries';
import { DiscardConfirmDialog } from '../stocktaking/discard-confirm-dialog';
import { hasAnyLineDraftValue } from '../stocktaking/line-draft';
import { usePageHub } from '../../patterns/page-hub';
import { PopoverButton } from '../../patterns/popover-button';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { Segmented } from '../../patterns/segmented';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { isWarehouseChoice } from '../../patterns/warehouse-choice';
import { AdjustDialog, type AdjustDoneNotice, type AdjustTarget } from './adjust-dialog';
import { AdjustHistoryPane, type AdjustHistoryScope } from './adjust-history-pane';
import type { AdjustBalanceQuery } from './adjust-queries';
import { RejectedResubmitDialog } from './rejected-resubmit-dialog';
import { BalanceFilterBar } from './balance-filter-bar';
import { BalanceSummary } from './balance-summary';
import { BalanceTable, balanceRowKey, locationLabelOf, warehouseLabelOf } from './balance-table';
import { useStockCodeList, useStockCodeNames } from './code-names';
import {
  countCellStatus,
  linesOfLocationRow,
  type CountCellStatus,
  type CountLine,
  type CountLineFilter,
} from './count-lines';
import { CountOpenDialog } from './count-open-dialog';
import { CountHistoryDialog } from './count-history-dialog';
import { DisposalPostAction } from './disposal-post-action';
import { DisposalResubmitAction } from './disposal-resubmit-action';
import { CountInfoSection, showsCountAdjust } from './count-info-section';
import { CountRowInput, type CountTarget } from './count-row-input';
import {
  countFilterKey,
  useAdjustableVariance,
  useCountLineSets,
  useInProgressWarehouseIds,
} from './count-queries';
import { PickEmpty } from './detail-block';
import { DisposalTab, type DisposalTabTarget } from './disposal-tab';
import {
  defaultBusinessPeriod,
  toDateInput,
  resolveBusinessPeriod,
  type BusinessPeriod,
} from './business-period';
import {
  PLACEHOLDER_INVENTORY_STATUS_CODES,
  PLACEHOLDER_OWNERSHIP_TYPE_CODES,
  PLACEHOLDER_QUALITY_STATUS_CODES,
  toCodeOptions,
} from './code-options';
import {
  EMPTY_FILTERS,
  hasBalanceOnlyFilter,
  LIST_PAGE_SIZES,
  PAGE_SIZE,
  readFilters,
  readHistoryPage,
  readHistoryPageSize,
  readHistoryPeriod,
  readPage,
  readPageSize,
  readSelectedLotId,
  readSelectedTransaction,
  resolveFilters,
  readSortParam,
  readViewParam,
  SELECTION_KEYS,
  toBalanceFilterQuery,
  toSearchParams,
  toTransactionParam,
  type BalanceFilters,
} from './filters';
import { LoadErrorBanner } from './load-error-banner';
import {
  describeReference,
  toReference,
  useItemNames,
  useItemOptions,
  useLocationOptions,
  useLotOptions,
  useSelectedLot,
  usePartnerOptions,
  useUomOptions,
  useWarehouseOptions,
  type LookupResult,
  type ReferenceSource,
} from './lookups';
import { ItemHistory } from './item-history';
import { LotDetailPane } from './lot-detail-pane';
import { LotPlaces } from './lot-places';
import {
  balanceToDetailStock,
  materialStockToBalance,
  soleWarehouseId,
  toMaterialStockQuery,
} from './material-stock';
import { MaterialStockDetail } from './material-stock-detail';
import { useMaterialBalances, useMaterialStocks } from './material-stock-queries';
import { MaterialStockSummary } from './material-stock-summary';
import { MaterialStockTable } from './material-stock-table';
import { LotDispositionActions, lotPendingKeys } from './lot-disposition-actions';
import { RowDetailPane } from './row-detail-pane';
import { rowsBeforePage } from './row-no-column';
import { PageNav } from './page-nav';
import { toPageView } from './pagination';
import {
  balanceKeys,
  lotKeys,
  useBalanceList,
  useLotDetail,
  useTransactionDetail,
  useTransactionList,
  type BalanceListQuery,
  type TransactionListQuery,
} from './queries';
import {
  DEFAULT_HISTORY_SORT,
  defaultMaterialSortKey,
  defaultSortKey,
  nextHistorySortKey,
  nextMaterialSortKey,
  nextSortKey,
  readHistorySortKey,
  readMaterialSortKey,
  readSortKey,
  toSortQuery,
  toSortState,
  type HistorySortKey,
  type MaterialSortKey,
  type SortKey,
} from './sort';
import { TransactionLineTable } from './transaction-line-table';
import { TransactionPane } from './transaction-pane';
import type { BalanceView, HistoryLineView, LookupEntry, SelectOption } from './types';
import { readViewAxis, toGroupByQuery, VIEW_AXES, type ViewAxis } from './view-axis';
import { useStockCount } from './use-stock-count';

const t = messages.stockStatus;
const tc = messages.stocktaking.inStatus;

const countCellBadge = (
  status: 'success' | 'info' | 'idle' | 'warning',
  label: string,
): ReactNode => (
  <Chip variant="status" status={status} size="sm">
    {label}
  </Chip>
);

const countCellText = (status: CountCellStatus): ReactNode => {
  switch (status.kind) {
    case 'none':
      return tc.cell.none;
    case 'editing':
      return countCellBadge('warning', tc.cell.editing);
    case 'done':
      return countCellBadge('success', tc.cell.done);
    case 'uncounted':
      return countCellBadge('idle', tc.cell.uncounted);
    case 'partial':
      return countCellBadge('info', tc.cell.partial(status.counted, status.total));
  }
};

type DetailTab = 'info' | 'history' | 'adjust' | 'disposal';

const EMPTY_ROWS: BalanceView[] = [];
const EMPTY_MATERIALS: MaterialStock[] = [];
const NOT_PICKED = '';
const EMPTY_TRANSACTIONS: HistoryLineView[] = [];

const toSelectOptions = (
  lookup: LookupResult,
  keep: (entry: LookupEntry) => boolean = () => true,
): SelectOption[] =>
  lookup.entries.filter(keep).map((entry) => ({
    value: entry.value,
    label: entry.isActive ? entry.label : `${entry.label}${t.values.inactiveSuffix}`,
  }));

const toLookupId = (value: string): number | null => (value === '' ? null : Number(value));

export interface StockStatusScreenProps {
  scope?: StockScope;
  canDisposal?: boolean;
  canDirectRegistration?: boolean;
}

const DISPOSAL_POPUP_KEY = 'disposal';

export const StockStatusScreen = (props: StockStatusScreenProps) => (
  <StockScopeContext.Provider value={props.scope ?? null}>
    <StockStatusBody {...props} />
  </StockScopeContext.Provider>
);

const StockStatusBody = ({
  scope,
  canDisposal: isDisposalAllowed = false,
  canDirectRegistration: isDirectRegistrationAllowed = false,
}: StockStatusScreenProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const canDirectRegistration = scope !== undefined && isDirectRegistrationAllowed;
  const [isRejectedOpen, setIsRejectedOpen] = useState(false);
  const hub = usePageHub();
  const codeNames = useStockCodeNames();
  const codeList = useStockCodeList();
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:stock-status:split');
  const layout = useSplitOrientation('omf-mes:stock-status:split-orientation');
  const isStacked = layout.orientation === 'column';
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: messages.common.inspectionHub.listCollapse,
    expandLabel: messages.common.inspectionHub.listExpand,
    detail: split.detail,
    layout: layout.control,
  };

  const filters = useMemo<BalanceFilters>(
    () => resolveFilters(readFilters(searchParams)),
    [searchParams],
  );

  const warehouseId = toLookupId(filters.warehouse);
  const itemId = toLookupId(filters.item);

  const view = readViewAxis(readViewParam(searchParams));
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);

  const currentPlant = useMasterDataPlant();
  const currentPlantId = toLookupId(currentPlant.plantId);
  const isMaterial = scope === 'material' && currentPlantId !== null;
  const canCount = scope !== undefined;
  const inProgressWarehouses = useInProgressWarehouseIds(canCount);
  const blindWarehouses = inProgressWarehouses.data?.blind;
  const isWarehouseBlind = (rowWarehouseId: number | null): boolean =>
    canCount &&
    (blindWarehouses === undefined ||
      (rowWarehouseId === null ? blindWarehouses.size > 0 : blindWarehouses.has(rowWarehouseId)));
  const warehouses = useWarehouseOptions();
  const plantWarehouseIds = warehouses.entries.flatMap((entry) =>
    entry.plantId === currentPlantId ? [Number(entry.value)] : [],
  );
  const isScopeBlind =
    warehouseId !== null
      ? isWarehouseBlind(warehouseId)
      : canCount &&
        (blindWarehouses === undefined ||
          warehouses.isLoading ||
          plantWarehouseIds.some((id) => blindWarehouses.has(id)));
  const isScopePending =
    (currentPlant.isChecking && (scope === 'material' || warehouseId === null)) ||
    (isMaterial && (inProgressWarehouses.isPending || warehouses.isLoading));
  const hasFinishedItem = isMaterial && filters.finishedItem !== '';
  const isMaterialList = isMaterial && view === 'item' && !hasBalanceOnlyFilter(filters);
  const materialSortKey =
    readMaterialSortKey(readSortParam(searchParams), hasFinishedItem) ??
    defaultMaterialSortKey(hasFinishedItem, isScopeBlind);
  const sortKey = readSortKey(readSortParam(searchParams), view);
  const appliedSort = isMaterialList ? materialSortKey : sortKey;
  const filterQuery = toBalanceFilterQuery(filters);
  const scopeQuery =
    warehouseId !== null
      ? { warehouseId }
      : filterQuery.inboundLotNo !== undefined
        ? { inboundLotNo: filterQuery.inboundLotNo }
        : filters.plantWide && currentPlantId !== null
          ? { plantId: currentPlantId }
          : null;
  const materialStockQuery =
    isMaterial && scopeQuery !== null && !isScopePending
      ? toMaterialStockQuery({ plantId: currentPlantId, warehouseId }, filters, materialSortKey)
      : null;
  const listQuery: BalanceListQuery | null =
    scopeQuery === null || isScopePending || isMaterialList
      ? null
      : {
          ...toGroupByQuery(view),
          ...filterQuery,
          ...toSortQuery(sortKey),
          ...scopeQuery,
          ...(page > 1 ? { page } : {}),
          size: pageSize,
          ...(scope === undefined || hasFinishedItem
            ? {}
            : {
                itemTypeCode:
                  filters.itemType === '' ? [...STOCK_SCOPE_ITEM_TYPES[scope]] : [filters.itemType],
              }),
          ...(isMaterial
            ? {
                plantId: currentPlantId,
                ...(hasFinishedItem ? { finishedItemId: Number(filters.finishedItem) } : {}),
                ...(filters.keyword === '' ? {} : { q: filters.keyword }),
              }
            : {}),
        };
  const hasQuery = listQuery !== null || (isMaterialList && materialStockQuery !== null);

  const selectedLotId =
    view === 'lot' && listQuery !== null ? readSelectedLotId(searchParams) : null;

  const balanceList = useBalanceList(listQuery);
  const materialList = useMaterialStocks(
    isMaterialList && materialStockQuery !== null
      ? { ...materialStockQuery, page, size: pageSize }
      : null,
  );
  const list = isMaterialList ? materialList : balanceList;
  const materialRows = materialList.data?.items ?? EMPTY_MATERIALS;
  const rows = useMemo(
    () =>
      isMaterialList
        ? materialRows.map((stock) => materialStockToBalance(stock, warehouseId))
        : (balanceList.data?.items ?? EMPTY_ROWS),
    [isMaterialList, materialRows, balanceList.data, warehouseId],
  );

  const [pickedRowKey, setPickedRowKey] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>(() =>
    searchParams.has(SELECTION_KEYS.historyFrom) || searchParams.has(SELECTION_KEYS.transaction)
      ? 'history'
      : 'info',
  );

  const queryClient = useQueryClient();
  const canDisposal = scope !== undefined && isDisposalAllowed;
  const [isBatchOpen, setIsBatchOpen] = useState(false);
  useEffect(() => {
    if (searchParams.get(DISPOSAL_POPUP_KEY) !== 'open') return;
    if (canDisposal) setIsBatchOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete(DISPOSAL_POPUP_KEY);
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, canDisposal]);
  const refreshAfterDisposal = (): void => {
    void queryClient.invalidateQueries({ queryKey: balanceKeys.all });
    void queryClient.invalidateQueries({ queryKey: lotPendingKeys.all });
    void queryClient.invalidateQueries({ queryKey: lotKeys.detail(selectedLotId) });
  };
  const hasItemDetail = scope !== undefined && currentPlantId !== null && view === 'item';
  const explicitRow = rows.find((row) => balanceRowKey(row) === pickedRowKey) ?? null;
  const pickedRow =
    view === 'lot'
      ? null
      : (explicitRow ?? (hasItemDetail && pickedRowKey !== NOT_PICKED ? (rows[0] ?? null) : null));
  const isItemDetail = hasItemDetail && pickedRow !== null;
  const materialScope = useMemo(
    () => (currentPlantId === null ? null : { plantId: currentPlantId, warehouseId }),
    [currentPlantId, warehouseId],
  );
  const materialBalances = useMaterialBalances(
    materialScope,
    isItemDetail ? pickedRow.itemId : null,
  );
  const pickedWarehouseId =
    pickedRow === null
      ? null
      : (pickedRow.warehouseId ??
        warehouseId ??
        (isItemDetail ? soleWarehouseId(materialBalances.data ?? EMPTY_ROWS) : null));
  const pickedTarget =
    pickedRow === null || pickedWarehouseId === null
      ? null
      : { warehouseId: pickedWarehouseId, itemId: pickedRow.itemId };
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const selectedRow = rows.find((row) => row.lotId === selectedLotId) ?? null;
  const lotWarehouseId = warehouseId ?? selectedRow?.warehouseId ?? null;

  const lotDetail = useLotDetail(selectedLotId);

  const count = useStockCount({
    enabled: canCount,
    warehouseId,
  });
  const [isOpenDialogVisible, setOpenDialogVisible] = useState(false);
  const [isHistoryDialogVisible, setHistoryDialogVisible] = useState(false);
  const isAnyBlind = canCount && (blindWarehouses === undefined || blindWarehouses.size > 0);
  const detailWarehouseId =
    view === 'lot' ? (selectedRow?.warehouseId ?? null) : (pickedTarget?.warehouseId ?? null);
  const hideQuantities =
    (isItemDetail ? isScopeBlind : isWarehouseBlind(detailWarehouseId)) ||
    (canCount && detailWarehouseId === warehouseId && count.column.isBlind);
  const toast = useToast();

  const discardConfirm = useDeselectConfirm((props) => <DiscardConfirmDialog {...props} />);
  const guardDrafts = (action: () => void): void => {
    discardConfirm.request(hasAnyLineDraftValue(count.drafts), () => {
      count.clearDrafts();
      action();
    });
  };

  const canAdjust = scope !== undefined;
  const [adjustTarget, setAdjustTarget] = useState<AdjustTarget | null>(null);
  const [adjustNotice, setAdjustNotice] = useState<AdjustDoneNotice | null>(null);
  const [adjustFocus, setAdjustFocus] = useState<{
    inventoryAdjustmentId: number;
    inventoryAdjustmentNo: string;
  } | null>(null);

  const historyPeriod = readHistoryPeriod(searchParams);
  const historyPage = readHistoryPage(searchParams);
  const historyPageSize = readHistoryPageSize(searchParams);
  const historySort = readHistorySortKey(searchParams.get(SELECTION_KEYS.historySort));
  const resolvedPeriod = resolveBusinessPeriod(historyPeriod);

  const [includesLotSplit, setIncludesLotSplit] = useState(true);

  const historyScope =
    selectedLotId !== null && lotWarehouseId !== null
      ? { lotId: selectedLotId, warehouseId: lotWarehouseId }
      : null;

  const historyQuery: TransactionListQuery | null =
    historyScope === null || resolvedPeriod.kind === 'blocked'
      ? null
      : {
          ...resolvedPeriod.query,
          lotId: historyScope.lotId,
          ...(warehouseId !== null
            ? { warehouseId }
            : currentPlantId === null
              ? {}
              : { plantId: currentPlantId }),
          ...(includesLotSplit ? {} : { excludeLotRestructure: true as const }),
          ...(historyPage > 1 ? { page: historyPage } : {}),
          size: historyPageSize,
          ...(historySort === DEFAULT_HISTORY_SORT ? {} : { sort: historySort }),
        };

  const history = useTransactionList(historyQuery);
  const historyRows = history.data?.items ?? EMPTY_TRANSACTIONS;
  const historyPageView = toPageView(
    history.data?.page ?? { page: historyPage, size: 0, total: 0 },
    historyRows.length,
  );

  const selectedTransaction = historyQuery === null ? null : readSelectedTransaction(searchParams);
  const transactionDetail = useTransactionDetail(selectedTransaction);

  const inCurrentPlant = useCurrentPlantFilter();
  const locations = useLocationOptions(warehouseId);
  const locationNameOf = (locationId: number): string =>
    describeReference(toReference(locations, locationId));
  const [draftWarehouse, setDraftWarehouse] = useState(filters.warehouse);
  useEffect(() => {
    setDraftWarehouse(filters.warehouse);
  }, [filters.warehouse]);
  const draftWarehouseId = toLookupId(draftWarehouse);
  const draftLocations = useLocationOptions(draftWarehouseId);
  const items = useItemOptions();
  const shownItemIds = useMemo(
    () => [
      ...(transactionDetail.data?.lines ?? []).map((line) => line.itemId),
      ...(itemId === null ? [] : [itemId]),
    ],
    [transactionDetail.data, itemId],
  );
  const itemNames = useItemNames(shownItemIds);
  const isLotNameShown = view === 'lot' || filters.lot !== '';
  const lots = useLotOptions(itemId, isLotNameShown);
  const selectedLot = useSelectedLot(lots, toLookupId(filters.lot));
  const lineLots: ReferenceSource = {
    entries: [
      ...lots.entries,
      ...rows.flatMap((row) =>
        row.lotId === null || row.lotNo === null
          ? []
          : [{ value: String(row.lotId), label: row.lotNo, isActive: true }],
      ),
    ],
    isError: lots.isError,
    isLoading: lots.isLoading,
  };
  const uoms = useUomOptions();
  const partners = usePartnerOptions();
  const detailStock = !isItemDetail
    ? null
    : isMaterialList
      ? (materialRows.find((stock) => stock.itemId === pickedRow.itemId) ?? null)
      : balanceToDetailStock(pickedRow, describeReference(toReference(uoms, pickedRow.uomId)));

  const apply = (
    nextView: ViewAxis,
    nextFilters: BalanceFilters,
    nextSort: SortKey | MaterialSortKey | null,
    nextPage = 1,
    nextSize = pageSize,
  ): void => {
    const next = toSearchParams(nextView, nextFilters, nextSort, nextPage, nextSize);

    guardDrafts(() => {
      setSearchParams(next);
    });
  };

  const changeView = (nextValue: string): void => {
    const nextView = readViewAxis(nextValue);

    if (nextView === view) return;

    setPickedRowKey(null);
    apply(
      nextView,
      filters,
      isMaterial && nextView === 'item' && !hasBalanceOnlyFilter(filters)
        ? null
        : defaultSortKey(nextView),
    );
  };

  const changeSort = (next: Parameters<typeof nextSortKey>[1]): void => {
    apply(view, filters, nextSortKey(sortKey, next, view));
  };

  const isListBlind = isScopeBlind || rows.some((row) => isWarehouseBlind(row.warehouseId));
  const changeShowsEmpty = (showsEmpty: boolean): void => {
    setPickedRowKey(null);
    apply(view, { ...filters, includeZero: showsEmpty }, sortKey);
  };

  const reopenDetail = (): boolean => {
    if (!split.detailCollapsed) return false;
    split.toggleDetailCollapsed();
    return true;
  };

  const toggleSelectLot = (lotId: number): void => {
    if (reopenDetail() && lotId === selectedLotId) return;

    const next = toSearchParams(view, filters, appliedSort, page, pageSize);

    if (lotId !== selectedLotId) {
      next.set(SELECTION_KEYS.lot, String(lotId));

      const period = defaultBusinessPeriod(new Date());

      next.set(SELECTION_KEYS.historyFrom, period.from);
      next.set(SELECTION_KEYS.historyTo, period.to);
    }

    guardDrafts(() => {
      setPickedRowKey(null);
      setSearchParams(next);
    });
  };

  const pickRow = (row: BalanceView | null): void => {
    if (reopenDetail() && row === null) return;

    guardDrafts(() => {
      setPickedRowKey(row === null ? NOT_PICKED : balanceRowKey(row));
    });
  };

  const applyHistory = (
    period: BusinessPeriod,
    nextPage = 1,
    nextSize = historyPageSize,
    nextSort: HistorySortKey = historySort,
  ): void => {
    if (selectedLotId === null) return;

    const next = toSearchParams(view, filters, appliedSort, page, pageSize);

    next.set(SELECTION_KEYS.lot, String(selectedLotId));
    next.set(SELECTION_KEYS.historyFrom, period.from);
    next.set(SELECTION_KEYS.historyTo, period.to);

    if (nextPage > 1) next.set(SELECTION_KEYS.historyPage, String(nextPage));
    if (nextSize !== PAGE_SIZE) next.set(SELECTION_KEYS.historySize, String(nextSize));
    if (nextSort !== DEFAULT_HISTORY_SORT) next.set(SELECTION_KEYS.historySort, nextSort);

    setSearchParams(next);
  };

  const toggleSelectTransaction = (row: HistoryLineView): void => {
    if (selectedLotId === null) return;

    const ref = { businessDate: row.businessDate, transactionId: row.inventoryTransactionId };
    const isSelected =
      selectedTransaction !== null &&
      selectedTransaction.businessDate === ref.businessDate &&
      selectedTransaction.transactionId === ref.transactionId;

    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);

      if (isSelected) next.delete(SELECTION_KEYS.transaction);
      else next.set(SELECTION_KEYS.transaction, toTransactionParam(ref));

      return next;
    });
  };

  useEffect(() => {
    if (selectedLotId === null) return;
    if (balanceList.data === undefined) return;
    if (balanceList.data.items.some((row) => row.lotId === selectedLotId)) return;

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);

        for (const key of Object.values(SELECTION_KEYS)) next.delete(key);

        return next;
      },
      { replace: true },
    );
  }, [selectedLotId, balanceList.data, setSearchParams]);

  const filterReferences = [warehouses, locations, draftLocations, items, lots];
  const listReferences = [uoms, partners];
  const lineReferences = [items, lots, warehouses, locations, uoms];

  const retryFilterReferences = (): void => {
    for (const reference of filterReferences) reference.refetch();
  };

  const retryListReferences = (): void => {
    for (const reference of listReferences) reference.refetch();
  };

  const retryLineReferences = (): void => {
    for (const reference of lineReferences) reference.refetch();
  };

  const showCountColumn = canCount && count.column.isActive;
  const countLineFilters: CountLineFilter[] = !showCountColumn
    ? []
    : view === 'location'
      ? [...new Set(rows.flatMap((row) => (row.locationId === null ? [] : [row.locationId])))].map(
          (locationId) => ({ locationId }),
        )
      : [...new Set(rows.map((row) => row.itemId))].map((rowItemId) => ({ itemId: rowItemId }));
  const countLineSets = useCountLineSets(
    showCountColumn ? count.column.countId : null,
    countLineFilters,
  );
  const locationLinesOf = (row: BalanceView): CountLine[] | undefined =>
    row.locationId === null
      ? []
      : countLineSets.get(countFilterKey({ locationId: row.locationId }));
  const movedItemIds =
    showCountColumn && view === 'location'
      ? new Set(
          rows
            .filter((row) => {
              const lines = locationLinesOf(row);

              return (
                row.lotId !== null &&
                lines !== undefined &&
                linesOfLocationRow(row, lines, undefined) === undefined
              );
            })
            .map((row) => row.itemId),
        )
      : new Set<number>();
  const movedLineSets = useCountLineSets(
    showCountColumn ? count.column.countId : null,
    [...movedItemIds].map((itemId) => ({ itemId })),
  );
  const countLinesOf = (row: BalanceView): CountLine[] | undefined => {
    const itemKey = countFilterKey({ itemId: row.itemId });

    if (view === 'location')
      return linesOfLocationRow(row, locationLinesOf(row), movedLineSets.get(itemKey));

    return countLineSets
      .get(itemKey)
      ?.filter((line) => (view === 'lot' ? line.lotId === row.lotId : true));
  };
  const countCell = (row: BalanceView): ReactNode => {
    const rowLines = countLinesOf(row);

    if (rowLines === undefined) return null;

    return (
      <div className="stock-status-count-cell">
        {countCellText(countCellStatus(rowLines, count.drafts))}
      </div>
    );
  };

  const balancePane = list.isError ? null : (
    <>
      {isMaterialList && materialStockQuery !== null ? (
        <MaterialStockTable
          rows={materialRows}
          rowsBefore={rowsBeforePage(pageView)}
          hasFinishedItem={hasFinishedItem}
          isLoading={materialList.isPending}
          isBeyondLast={pageView.isBeyondLast}
          isBlind={isScopeBlind}
          sortKey={materialSortKey}
          pickedItemId={pickedRow?.itemId ?? null}
          onSortChange={(next) => {
            apply(view, filters, nextMaterialSortKey(next, hasFinishedItem));
          }}
          onFirstPage={() => {
            apply(view, filters, appliedSort);
          }}
          onPick={(nextItemId) => {
            pickRow(rows.find((row) => row.itemId === nextItemId) ?? null);
          }}
          {...(showCountColumn
            ? {
                countCell: (rowItemId: number) => {
                  const row = rows.find((each) => each.itemId === rowItemId);
                  return row === undefined ? null : countCell(row);
                },
              }
            : {})}
        />
      ) : (
        <BalanceTable
          view={view}
          rows={rows}
          rowsBefore={rowsBeforePage(pageView)}
          locationLookup={locations}
          warehouseLookup={warehouses}
          codeNames={codeNames}
          isLoading={(list.isPending && listQuery !== null) || isScopePending}
          hasQuery={listQuery !== null}
          isBeyondLast={pageView.isBeyondLast}
          sortKey={sortKey}
          selectedLotId={selectedLotId}
          onSortChange={changeSort}
          onFirstPage={() => {
            apply(view, filters, sortKey);
          }}
          onToggleSelect={toggleSelectLot}
          {...(scope === undefined
            ? {}
            : {
                pickedRowKey: pickedRow === null ? null : balanceRowKey(pickedRow),
                onPickRow: (row: BalanceView) => {
                  pickRow(
                    pickedRow !== null && balanceRowKey(row) === balanceRowKey(pickedRow)
                      ? null
                      : row,
                  );
                },
              })}
          {...(showCountColumn ? { countCell } : {})}
          {...(canCount
            ? {
                isRowBlind: (row: BalanceView) => isWarehouseBlind(row.warehouseId),
                hasBlindRow: rows.some((row) => isWarehouseBlind(row.warehouseId)),
              }
            : {})}
          uomLookup={uoms}
          partnerLookup={partners}
          onRetryReferences={retryListReferences}
        />
      )}
      {hasQuery && !list.isPending && (
        <PageNav
          view={pageView}
          onChange={(nextPage) => {
            apply(view, filters, appliedSort, nextPage);
          }}
          sizes={LIST_PAGE_SIZES}
          onChangeSize={(nextSize) => {
            apply(view, filters, appliedSort, 1, nextSize);
          }}
        />
      )}
    </>
  );

  const adjustFilterQuery: AdjustBalanceQuery = {
    ...(filterQuery.itemId === undefined ? {} : { itemId: filterQuery.itemId }),
    ...(filterQuery.lotId === undefined ? {} : { lotId: filterQuery.lotId }),
    ...(filterQuery.locationId === undefined ? {} : { locationId: filterQuery.locationId }),
    ...(filterQuery.qualityStatusCode === undefined
      ? {}
      : { qualityStatusCode: filterQuery.qualityStatusCode }),
    ...(filterQuery.inventoryStatusCode === undefined
      ? {}
      : { inventoryStatusCode: filterQuery.inventoryStatusCode }),
    ...(filterQuery.ownershipTypeCode === undefined
      ? {}
      : { ownershipTypeCode: filterQuery.ownershipTypeCode }),
    ...(filterQuery.includeZero === undefined ? {} : { includeZero: filterQuery.includeZero }),
  };

  const adjustTargetOf = (): AdjustTarget | null => {
    if (view === 'lot') {
      if (selectedLotId === null || selectedRow === null) return null;

      return {
        kind: 'lot',
        warehouseId: lotWarehouseId,
        lotId: selectedLotId,
        label: selectedRow.lotNo ?? t.values.unknown,
      };
    }
    if (pickedRow === null) return null;
    if (isItemDetail) {
      return {
        kind: 'item',
        warehouseId,
        itemId: pickedRow.itemId,
        label: pickedRow.itemCode ?? t.values.unknown,
      };
    }
    if (pickedTarget === null) return null;
    if (view === 'location' && pickedRow.locationId !== null) {
      return {
        kind: 'location',
        warehouseId: pickedTarget.warehouseId,
        locationId: pickedRow.locationId,
        label: locationLabelOf(pickedRow, locations),
        pin: { itemId: pickedRow.itemId, lotId: pickedRow.lotId },
      };
    }

    return {
      kind: 'item',
      warehouseId,
      itemId: pickedRow.itemId,
      label: pickedRow.itemCode ?? t.values.unknown,
    };
  };

  const adjustHistoryScope: AdjustHistoryScope | null =
    view === 'lot'
      ? selectedLotId === null
        ? null
        : {
            lotId: selectedLotId,
            ...(lotWarehouseId === null ? {} : { warehouseId: lotWarehouseId }),
          }
      : pickedRow === null
        ? null
        : view === 'location' && pickedRow.locationId !== null
          ? { locationId: pickedRow.locationId }
          : { itemId: pickedRow.itemId, ...(warehouseId === null ? {} : { warehouseId }) };
  const adjustHistoryKey = adjustHistoryScope === null ? '' : JSON.stringify(adjustHistoryScope);

  useEffect(() => {
    setAdjustFocus(null);
  }, [adjustHistoryKey]);

  const adjustButton = (hidden: boolean): ReactNode =>
    !hidden && canAdjust && canDisposal && !hideQuantities && adjustTargetOf() !== null ? (
      <Button
        size="sm"
        variant="outlined"
        leadingIcon={<Icon name="edit" size={18} aria-hidden="true" />}
        onClick={() => {
          setAdjustNotice(null);
          setAdjustTarget(adjustTargetOf());
        }}
      >
        {t.adjust.open}
      </Button>
    ) : null;

  const adjustHistorySection =
    adjustHistoryScope === null || scope === undefined ? null : (
      <AdjustHistoryPane
        key={adjustHistoryKey}
        scope={adjustHistoryScope}
        itemTypeCode={[...STOCK_SCOPE_ITEM_TYPES[scope]]}
        focus={adjustFocus}
        hideQuantities={hideQuantities}
        onClearFocus={() => {
          setAdjustFocus(null);
        }}
      />
    );

  const viewSwitch = (
    <div className="stock-status-view-switch">
      <Segmented
        label={t.views.label}
        options={VIEW_AXES.map((axis) => ({ value: axis, label: t.views[axis] }))}
        value={view}
        onChange={changeView}
      />
    </div>
  );

  const rowWarehouseId =
    view === 'lot' ? (selectedRow?.warehouseId ?? null) : (pickedTarget?.warehouseId ?? null);
  const rowCountId =
    canCount &&
    count.column.isActive &&
    count.column.countId !== null &&
    rowWarehouseId !== null &&
    rowWarehouseId === warehouseId
      ? count.column.countId
      : null;
  const isCountSummaryAdjust =
    rowCountId !== null &&
    canDisposal &&
    count.column.detail !== undefined &&
    showsCountAdjust(count.column.detail, count.column.isActive);
  const countAdjustable = useAdjustableVariance(count.column.detail, isCountSummaryAdjust);
  const isCountAdjustShown = isCountSummaryAdjust && countAdjustable !== false;
  const rowActions = (
    dispositionTarget: { lotId: number } | { warehouseId: number; itemId: number } | null,
  ): ReactNode =>
    scope === undefined ? undefined : (
      <div className="stock-status-detail-actions">
        {adjustButton(isCountAdjustShown)}
        {canDisposal && !hideQuantities && disposalTarget !== null && (
          <DisposalPostAction
            target={disposalTarget}
            scope={scope}
            onChanged={refreshAfterDisposal}
          />
        )}
        {dispositionTarget !== null && (
          <LotDispositionActions
            target={dispositionTarget}
            scope={scope}
            hideEmptyNote={isItemDetail}
            {...(canDisposal && !hideQuantities ? {} : { only: 'reinstate' as const })}
          />
        )}
        {canDisposal && !hideQuantities && disposalTarget !== null && (
          <DisposalResubmitAction
            target={disposalTarget}
            scope={scope}
            onChanged={refreshAfterDisposal}
          />
        )}
      </div>
    );
  const canCountWrite = canDisposal;
  const rowCountInput = (): ReactNode => (
    <>
      {rowCountId !== null && count.column.detail !== undefined && (
        <div className="stock-status-detail-block is-divided">
          <CountInfoSection
            detail={count.column.detail}
            isActive={count.column.isActive}
            isClosed={count.column.isClosed}
            warehouseLabel={warehouseLabel}
            isStacked={isStacked}
            {...(count.inProgress.length > 1
              ? {
                  countChoice: {
                    options: count.inProgress.map((choice) => ({
                      value: String(choice.inventoryCountId),
                      label: choice.inventoryCountNo,
                    })),
                    onChange: (inventoryCountId: number) => {
                      guardDrafts(() => {
                        count.chooseCount(inventoryCountId);
                      });
                    },
                  },
                }
              : {})}
            actions={
              canCountWrite
                ? {
                    guard: guardDrafts,
                    onAdjust: ({
                      inventoryCountId,
                      warehouseId: countWarehouseId,
                      countNo,
                      isBlind,
                    }) => {
                      setAdjustTarget({
                        kind: 'count',
                        warehouseId: countWarehouseId,
                        inventoryCountId,
                        label: countNo,
                        isBlind,
                      });
                    },
                    onClosed: (inventoryCountId) => {
                      count.markClosed(inventoryCountId);
                      count.clearDrafts();
                    },
                    onReload: count.column.refetch,
                  }
                : undefined
            }
          />
        </div>
      )}
      {rowCountInputSection()}
    </>
  );
  const rowCountInputSection = (): ReactNode =>
    rowCountId !== null && countTarget !== null ? (
      <CountRowInput
        key={`${String(rowCountId)}:${JSON.stringify(countTarget)}`}
        inventoryCountId={rowCountId}
        isBlind={count.column.isBlind}
        target={countTarget}
        targetTitle={countTargetTitle()}
        locationLookup={locations}
        knownLotNames={knownLotNames}
        state={count}
        isReadOnly={!canCountWrite}
      />
    ) : null;

  const detailPane = (): ReactNode => {
    if (isItemDetail && materialScope !== null && scope !== undefined) {
      return (
        <MaterialStockDetail
          key={balanceRowKey(pickedRow)}
          itemId={pickedRow.itemId}
          itemCode={pickedRow.itemCode ?? t.values.empty}
          itemName={pickedRow.itemName ?? t.values.empty}
          scope={scope}
          stockScope={materialScope}
          stock={detailStock}
          hasFinishedItem={hasFinishedItem}
          balances={materialBalances}
          soleWarehouseId={pickedTarget?.warehouseId ?? null}
          warehouses={warehouses}
          today={toDateInput(new Date(list.dataUpdatedAt))}
          hideQuantities={hideQuantities}
          actions={rowActions(pickedTarget)}
          countInput={rowCountInput()}
        />
      );
    }
    if (view !== 'lot') {
      if (pickedRow === null || pickedTarget === null || scope === undefined) {
        return (
          <PickEmpty
            title={t.rowDetail.noSelectionTitle}
            description={t.rowDetail.noSelectionDescription}
          />
        );
      }
      return (
        <RowDetailPane
          key={balanceRowKey(pickedRow)}
          row={pickedRow}
          warehouseId={pickedTarget.warehouseId}
          scope={scope}
          itemCode={pickedRow.itemCode ?? t.values.empty}
          itemName={pickedRow.itemName ?? t.values.empty}
          locationName={
            pickedRow.locationId === null ? null : locationLabelOf(pickedRow, locations)
          }
          warehouseName={warehouseLabelOf(pickedRow, warehouses)}
          uomLookup={uoms}
          codeNames={codeNames}
          hideQuantities={hideQuantities}
          actions={rowActions({ warehouseId: pickedTarget.warehouseId, itemId: pickedRow.itemId })}
          countInput={rowCountInput()}
        />
      );
    }

    if (selectedLotId === null) {
      return (
        <PickEmpty title={t.empty.noSelectionTitle} description={t.empty.noSelectionDescription} />
      );
    }

    if (lotDetail.isError) {
      return (
        <LoadErrorBanner
          error={lotDetail.error}
          onRetry={() => {
            void lotDetail.refetch();
          }}
        />
      );
    }

    if (selectedRow === null || lotDetail.data === undefined) {
      return (
        <div role="status" aria-label={t.loading.lotDetail}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <LotDetailPane
        row={selectedRow}
        detail={lotDetail.data}
        codeNames={codeNames}
        places={
          scope !== undefined && currentPlantId !== null ? (
            <LotPlaces plantId={currentPlantId} lotId={selectedLotId} warehouses={warehouses} />
          ) : undefined
        }
        today={new Date(list.dataUpdatedAt)}
        uomLookup={uoms}
        partnerLookup={partners}
        onRetryReferences={retryListReferences}
        hideQuantities={hideQuantities}
        actions={rowActions({ lotId: selectedLotId })}
        countInput={rowCountInput()}
      />
    );
  };

  const transactionLinePane = (scopeWarehouseId: number): ReactNode => {
    if (selectedTransaction === null) {
      return (
        <PickEmpty
          title={t.history.empty.noSelectionTitle}
          description={t.history.empty.noSelectionDescription}
        />
      );
    }

    if (transactionDetail.isError) {
      return (
        <LoadErrorBanner
          error={transactionDetail.error}
          onRetry={() => {
            void transactionDetail.refetch();
          }}
        />
      );
    }

    if (transactionDetail.data === undefined) {
      return (
        <div role="status" aria-label={t.loading.transactionLines}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <TransactionLineTable
        lines={transactionDetail.data.lines}
        scopeWarehouseId={scopeWarehouseId}
        itemLookup={items}
        itemNames={itemNames}
        lotLookup={lineLots}
        warehouseLookup={warehouses}
        locationLookup={locations}
        uomLookup={uoms}
        onRetryReferences={retryLineReferences}
      />
    );
  };

  const refreshSlot = (
    <>
      <IconButton
        icon="refresh"
        aria-label={t.actions.refresh}
        title={t.actions.refresh}
        className="stock-status-refresh-button is-plain"
        disabled={!hasQuery}
        onClick={() => {
          void list.refetch();
          if (isItemDetail) void queryClient.invalidateQueries({ queryKey: balanceKeys.all });

          if (selectedLotId !== null) void lotDetail.refetch();
          if (historyQuery !== null) void history.refetch();
          if (selectedTransaction !== null) void transactionDetail.refetch();
          if (canCount) void queryClient.invalidateQueries({ queryKey: ['inventory-counts'] });
        }}
      />
    </>
  );

  const hasLotDetail = (view === 'lot' || scope !== undefined) && !list.isError;

  const historySection =
    historyScope === null || list.isError ? null : (
      <section className="pane" aria-label={t.panes.history}>
        <TransactionPane
          appliedPeriod={historyPeriod}
          target={selectedRow ?? undefined}
          rows={historyRows}
          includesLotSplit={includesLotSplit}
          onChangeLotSplit={(includes) => {
            setIncludesLotSplit(includes);
            applyHistory(historyPeriod);
          }}
          isLoading={history.isPending && historyQuery !== null}
          hasQuery={historyQuery !== null}
          pageView={historyPageView}
          isError={history.isError}
          error={history.error}
          onRetry={() => {
            void history.refetch();
          }}
          selected={selectedTransaction}
          onSearch={(nextPeriod) => {
            applyHistory(nextPeriod);
          }}
          onToggleSelect={toggleSelectTransaction}
          onChangePage={(nextPage) => {
            applyHistory(historyPeriod, nextPage);
          }}
          onChangePageSize={(nextSize) => {
            applyHistory(historyPeriod, 1, nextSize);
          }}
          sort={toSortState(historySort)}
          onSortChange={(next) => {
            applyHistory(historyPeriod, 1, historyPageSize, nextHistorySortKey(historySort, next));
          }}
        />

        {!history.isError &&
          historyRows.length > 0 &&
          transactionLinePane(historyScope.warehouseId)}
      </section>
    );

  const countTarget: CountTarget | null =
    view === 'lot'
      ? selectedRow === null
        ? null
        : { kind: 'lot', itemId: selectedRow.itemId, lotId: selectedRow.lotId }
      : pickedRow === null
        ? null
        : view === 'item'
          ? { kind: 'item', itemId: pickedRow.itemId }
          : pickedRow.locationId === null
            ? null
            : {
                kind: 'location',
                locationId: pickedRow.locationId,
                focus: { itemId: pickedRow.itemId, lotId: pickedRow.lotId },
              };
  const countTargetTitle = (): string | null => {
    if (countTarget === null) return null;

    switch (countTarget.kind) {
      case 'location':
        return countTarget.focus !== null && pickedRow?.locationCode != null
          ? pickedRow.locationCode
          : describeReference(toReference(locations, countTarget.locationId));
      case 'item':
        return pickedRow?.itemCode ?? null;
      case 'lot':
        return selectedRow?.lotNo ?? null;
    }
  };
  const knownLotNames = new Map(
    rows.flatMap((row) =>
      row.lotId === null || row.lotNo == null ? [] : [[row.lotId, row.lotNo] as const],
    ),
  );
  const warehouseLabel =
    warehouseId === null ? '' : describeReference(toReference(warehouses, warehouseId));
  const plantWarehouseOptions = toSelectOptions(
    warehouses,
    (entry) => inCurrentPlant(entry.plantId) && isWarehouseChoice(entry, filters.warehouse),
  );
  const openWarehouseOptions = plantWarehouseOptions.filter(
    (option) => !(inProgressWarehouses.data?.all.has(Number(option.value)) ?? false),
  );

  const changeDetailTab = (next: string): void => {
    setDetailTab(next === 'history' || next === 'adjust' || next === 'disposal' ? next : 'info');
  };

  const disposalTarget: DisposalTabTarget | null =
    !canDisposal || scope === undefined
      ? null
      : view === 'lot'
        ? selectedLotId === null
          ? null
          : { kind: 'lot', lotId: selectedLotId }
        : pickedTarget === null
          ? null
          : {
              kind: 'row',
              warehouseId: pickedTarget.warehouseId,
              itemId: pickedTarget.itemId,
              isLocationView: view === 'location',
            };
  const disposalTabItem: TabItem | null =
    disposalTarget === null || scope === undefined
      ? null
      : {
          value: 'disposal',
          label: t.detailTabs.disposal,
          content:
            detailTab === 'disposal' ? (
              <DisposalTab
                key={
                  disposalTarget.kind === 'lot'
                    ? `lot:${String(disposalTarget.lotId)}`
                    : `row:${String(disposalTarget.warehouseId)}:${String(disposalTarget.itemId)}`
                }
                target={disposalTarget}
                scope={scope}
                locationNameOf={locationNameOf}
                onChanged={refreshAfterDisposal}
              />
            ) : null,
        };
  const showDetailTabs = view === 'lot' ? selectedLotId !== null : pickedRow !== null;
  const extraTabItems: TabItem[] = [
    ...(scope !== undefined &&
    pickedRow !== null &&
    (isItemDetail || view === 'location') &&
    !hideQuantities
      ? [
          {
            value: 'history',
            label: t.detailTabs.history,
            content:
              detailTab === 'history' ? (
                <ItemHistory
                  key={`${balanceRowKey(pickedRow)}:${String(warehouseId)}`}
                  target={pickedRow}
                  itemId={pickedRow.itemId}
                  plantId={currentPlantId}
                  warehouseId={warehouseId}
                  lotId={pickedRow.lotId}
                  locationId={pickedRow.locationId}
                  knownLots={isItemDetail ? (materialBalances.data ?? EMPTY_ROWS) : [pickedRow]}
                  items={items}
                  warehouses={warehouses}
                  uoms={uoms}
                />
              ) : null,
          },
        ]
      : []),
    ...(view === 'lot' && !hideQuantities
      ? [
          {
            value: 'history',
            label: t.detailTabs.history,
            content: detailTab === 'history' ? (historySection ?? detailPane()) : null,
          },
        ]
      : []),
    ...(canAdjust
      ? [
          {
            value: 'adjust',
            label: t.detailTabs.adjustHistory,
            content: detailTab === 'adjust' ? adjustHistorySection : null,
          },
        ]
      : []),
    ...(disposalTabItem !== null && !hideQuantities ? [disposalTabItem] : []),
  ];
  const detailTabValue = extraTabItems.some((item) => item.value === detailTab)
    ? detailTab
    : 'info';
  const detailTabItems: TabItem[] = [
    {
      value: 'info',
      label: view === 'lot' ? t.detailTabs.info : t.detailTabs.stockInfo,
      content: detailTabValue === 'info' ? detailPane() : null,
    },
    ...extraTabItems,
  ];

  return (
    <>
      {list.isError && (
        <LoadErrorBanner
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      )}
      {canCount && inProgressWarehouses.isError && (
        <LoadErrorBanner
          error={inProgressWarehouses.error}
          onRetry={() => {
            void inProgressWarehouses.refetch();
          }}
        />
      )}

      {adjustNotice !== null && (
        <div className="banner-slot">
          <AlertBanner
            variant={adjustNotice.tone}
            dismissLabel={messages.common.close}
            onDismiss={() => {
              setAdjustNotice(null);
            }}
            action={
              showDetailTabs ? (
                <Button
                  size="sm"
                  variant="outlined"
                  onClick={() => {
                    setAdjustFocus({
                      inventoryAdjustmentId: adjustNotice.inventoryAdjustmentId,
                      inventoryAdjustmentNo: adjustNotice.inventoryAdjustmentNo,
                    });
                    changeDetailTab('adjust');
                    setAdjustNotice(null);
                  }}
                >
                  {t.adjust.done.openHistory}
                </Button>
              ) : undefined
            }
          >
            {adjustNotice.message}
          </AlertBanner>
        </div>
      )}
      {adjustTarget !== null && scope !== undefined && (
        <AdjustDialog
          target={adjustTarget}
          filterQuery={adjustFilterQuery}
          scope={scope}
          onClose={() => {
            setAdjustTarget(null);
          }}
          onDone={(notice) => {
            setAdjustTarget(null);
            void queryClient.invalidateQueries({ queryKey: ['inventory-counts'] });
            void queryClient.invalidateQueries({ queryKey: stockAdjustKeys.varianceLinesAll });
            if (notice.tone === 'success') {
              setAdjustNotice(null);
              toast.show({ variant: 'success', description: notice.message });
              return;
            }
            setAdjustNotice(notice);
          }}
        />
      )}

      <section
        ref={aboveRef}
        className="pane stock-status-search filter-field-surface"
        aria-label={t.panes.search}
      >
        <BalanceFilterBar
          appliedFilters={filters}
          warehouseOptions={plantWarehouseOptions}
          selectedLot={selectedLot}
          locationOptions={selectableLookupOptions(
            draftLocations,
            draftWarehouse === filters.warehouse ? filters.location : '',
          )}
          qualityStatusOptions={toCodeOptions(
            PLACEHOLDER_QUALITY_STATUS_CODES,
            rows,
            (row) => row.qualityStatusCode,
            filters.qualityStatus,
          )}
          inventoryStatusOptions={toCodeOptions(
            PLACEHOLDER_INVENTORY_STATUS_CODES,
            rows,
            (row) => row.inventoryStatusCode,
            filters.inventoryStatus,
          )}
          ownershipOptions={toCodeOptions(
            PLACEHOLDER_OWNERSHIP_TYPE_CODES,
            rows,
            (row) => row.ownershipTypeCode,
            filters.ownership,
          )}
          chipNames={{
            warehouse: describeReference(toReference(warehouses, warehouseId)),
            item: describeReference(
              toReference(itemId === null ? items : (itemNames.get(itemId) ?? items), itemId),
            ),
            lot: describeReference(
              toReference(
                selectedLot === null
                  ? lots
                  : { entries: [selectedLot], isError: false, isLoading: false },
                toLookupId(filters.lot),
              ),
            ),
            location: describeReference(toReference(locations, toLookupId(filters.location))),
            qualityStatus: codeNames.quality(filters.qualityStatus),
            inventoryStatus: codeNames.inventory(filters.inventoryStatus),
            ownership: codeNames.ownership(filters.ownership),
          }}
          codeNames={codeNames}
          onWarehouseChange={setDraftWarehouse}
          refreshSlot={refreshSlot}
          finishedItemPlantId={isMaterial ? String(currentPlantId) : null}
          alwaysShowsZero={isMaterialList}
          hasStockChips={scope === 'product'}
          referencesFailed={filterReferences.some((reference) => reference.isError)}
          onRetryReferences={retryFilterReferences}
          onSearch={(nextFilters) => {
            const isSameFinishedItem = nextFilters.finishedItem === filters.finishedItem;

            setPickedRowKey(null);
            apply(
              view,
              isSameFinishedItem ? nextFilters : { ...nextFilters, stockStatus: '' },
              isSameFinishedItem ? appliedSort : null,
            );
          }}
          onRemoveFilter={(key) => {
            apply(
              view,
              { ...filters, [key]: typeof filters[key] === 'boolean' ? false : '' },
              appliedSort,
            );
          }}
          onReset={() => {
            setPickedRowKey(null);
            apply(view, EMPTY_FILTERS, null, 1, pageSize);
          }}
          trailingAction={
            scope !== undefined ? (
              <PopoverButton
                className="stock-work-menu"
                trigger={
                  <>
                    <Icon name="inventory_2" size={18} />
                    {t.actions.stockWork}
                    <Icon name="expand_more" size={18} className="stock-work-menu-chevron" />
                  </>
                }
              >
                {(close) => (
                  <>
                    {canCount && canCountWrite && (
                      <button
                        type="button"
                        className="stock-work-menu-item"
                        onClick={() => {
                          close();
                          guardDrafts(() => {
                            setOpenDialogVisible(true);
                          });
                        }}
                      >
                        <Icon name="assignment_turned_in" size={20} aria-hidden="true" />
                        {messages.stocktaking.actions.open}
                      </button>
                    )}
                    <button
                      type="button"
                      className="stock-work-menu-item"
                      onClick={() => {
                        close();
                        setIsRejectedOpen(true);
                      }}
                    >
                      <Icon name="replay" size={20} />
                      {messages.stockDirectRegistration.actions.resubmitRejected}
                    </button>
                    {canDisposal && (
                      <button
                        type="button"
                        className="stock-work-menu-item is-danger"
                        disabled={isAnyBlind}
                        title={isAnyBlind ? t.actions.batchDisposalBlind : undefined}
                        onClick={() => {
                          close();
                          setIsBatchOpen(true);
                        }}
                      >
                        <Icon name="delete" size={20} />
                        {t.actions.batchDisposal}
                      </button>
                    )}
                  </>
                )}
              </PopoverButton>
            ) : undefined
          }
        />
      </section>

      <div
        ref={splitRef}
        className={
          hasLotDetail
            ? `po-board-split inspection-split list-detail-split stock-status-split${isStacked ? ' is-stacked' : ''}`
            : 'stock-status-split'
        }
        style={hasLotDetail ? { ...split.style, ...layout.style } : undefined}
        data-left-collapsed={hasLotDetail && split.collapsed ? 'true' : undefined}
      >
        <section
          className={hasLotDetail ? 'pane list-detail-list' : 'pane'}
          aria-label={t.panes.list}
        >
          {hasLotDetail && (
            <PaneListHead
              title={t.panes.list}
              collapse={{ ...listCollapse, count: list.data?.page.total }}
            >
              {isMaterialList && materialStockQuery !== null && (
                <MaterialStockSummary
                  data={materialList.data}
                  query={materialStockQuery}
                  hasFinishedItem={hasFinishedItem}
                  isBlind={isScopeBlind}
                  status={filters.stockStatus}
                  onStatusChange={(stockStatus) => {
                    setPickedRowKey(null);
                    apply(view, { ...filters, stockStatus }, materialSortKey);
                  }}
                />
              )}
              {scope !== undefined && listQuery !== null && !isListBlind && (
                <BalanceSummary
                  scope={scope}
                  view={view}
                  query={listQuery}
                  total={list.data?.page.total ?? 0}
                  names={{ uoms, warehouses, codeNames }}
                  showsEmpty={filters.includeZero}
                  {...(scope === 'product' ? { onShowsEmptyChange: changeShowsEmpty } : {})}
                />
              )}
              {canCount && warehouseId !== null && (
                <Button
                  size="sm"
                  variant="outlined"
                  leadingIcon={<Icon name="history" size={18} aria-hidden="true" />}
                  onClick={() => {
                    setHistoryDialogVisible(true);
                  }}
                >
                  {tc.tab}
                </Button>
              )}
              {viewSwitch}
            </PaneListHead>
          )}
          {!hasLotDetail && (
            <div className="po-board-list-head">
              <h2 className="pane-title">{t.panes.list}</h2>
              {list.data !== undefined && (
                <span className="po-board-list-count">
                  {messages.common.paneList.count(list.data.page.total)}
                </span>
              )}
              {viewSwitch}
            </div>
          )}
          {balancePane}
        </section>
        {hasLotDetail && (
          <PaneSplitter
            label={messages.common.inspectionHub.splitter}
            ratio={split.ratio}
            onChange={split.commit}
            onReset={split.reset}
            collapse={{ ...listCollapse, count: list.data?.page.total }}
          />
        )}
        {hasLotDetail && isStacked && (
          <PaneHeightSplitter
            label={messages.common.inspectionHub.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}

        {hasLotDetail && (
          <div
            className="list-detail-detail is-bare"
            role="region"
            aria-label={`${t.panes.detail} · ${t.panes.history}`}
          >
            {!showDetailTabs ? (
              <section className="pane" aria-label={t.panes.detail}>
                {detailPane()}
              </section>
            ) : (
              <section className="pane stock-status-detail-tabs" aria-label={t.panes.detail}>
                <Tabs
                  aria-label={detailTabItems.map((item) => String(item.label)).join(' · ')}
                  items={detailTabItems}
                  value={detailTabValue}
                  onChange={changeDetailTab}
                />
              </section>
            )}
          </div>
        )}
      </div>

      {!hasLotDetail && historySection}

      {isOpenDialogVisible && !inProgressWarehouses.isPending && (
        <CountOpenDialog
          warehouseOptions={openWarehouseOptions}
          defaultWarehouse={((): string => {
            const preferred = draftWarehouse !== '' ? draftWarehouse : filters.warehouse;

            return openWarehouseOptions.some((option) => option.value === preferred)
              ? preferred
              : '';
          })()}
          onOpened={(_inventoryCountId, inventoryCountNo, openedWarehouseId) => {
            const nextWarehouse = String(openedWarehouseId);
            const next = toSearchParams(
              view,
              {
                ...filters,
                warehouse: nextWarehouse,
                location: nextWarehouse === filters.warehouse ? filters.location : '',
              },
              appliedSort,
              1,
              pageSize,
            );

            setOpenDialogVisible(false);
            count.clearDrafts();
            setSearchParams(next);
            void queryClient.invalidateQueries({ queryKey: ['inventory-counts'] });
            toast.show({ variant: 'success', description: tc.openedToast(inventoryCountNo) });
          }}
          onClose={() => {
            setOpenDialogVisible(false);
          }}
        />
      )}
      {discardConfirm.dialog}
      {isHistoryDialogVisible && canCount && warehouseId !== null && (
        <CountHistoryDialog
          warehouseId={warehouseId}
          warehouseLabel={warehouseLabel}
          onClose={() => {
            setHistoryDialogVisible(false);
          }}
        />
      )}
      {isBatchOpen && canDisposal && !isAnyBlind && scope !== undefined && (
        <DisposalBatchDialog
          scope={scope}
          onClose={() => {
            setIsBatchOpen(false);
          }}
          onChanged={refreshAfterDisposal}
        />
      )}

      {isRejectedOpen && scope !== undefined && (
        <RejectedResubmitDialog
          scope={scope}
          canDirectRegistration={canDirectRegistration}
          canDisposal={canDisposal && !isAnyBlind}
          onClose={() => {
            setIsRejectedOpen(false);
          }}
          onChanged={refreshAfterDisposal}
        />
      )}
    </>
  );
};
