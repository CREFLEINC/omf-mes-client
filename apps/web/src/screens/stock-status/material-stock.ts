import type { ChipStatus } from '@crefle/web-ui';
import type {
  BomWhereUsedItem,
  MaterialStock,
  MaterialStockPage,
  MaterialStockQuery,
  components,
} from '@omf-mes/api-client';

import type { BalanceFilters, StockStatusChoice } from './filters';
import type { MaterialSortKey } from './sort';
import type { BalanceView, LookupEntry } from './types';

export type MaterialStockState = 'none' | 'inStock' | 'notRequired' | 'unknown';

export const materialStockState = (
  stock: Pick<MaterialStock, 'status' | 'requiredQty'>,
  hasFinishedItem: boolean,
): MaterialStockState => {
  if (stock.status === 'NOT_REQUIRED') return 'notRequired';
  if (stock.status === 'NONE') return 'none';
  if (hasFinishedItem && stock.requiredQty === null) return 'unknown';
  return 'inStock';
};

export const MATERIAL_STOCK_TONES: Record<MaterialStockState, ChipStatus> = {
  none: 'error',
  inStock: 'success',
  notRequired: 'idle',
  unknown: 'idle',
};

export const materialStatusChoices = (
  hasFinishedItem: boolean,
): readonly BalanceFilters['stockStatus'][] =>
  hasFinishedItem ? ['', 'ENOUGH', 'NONE', 'NOT_REQUIRED'] : ['', 'ENOUGH', 'NONE'];

export const toStatusQuery = (
  status: StockStatusChoice,
  hasFinishedItem: boolean,
): MaterialStockQuery['status'] =>
  status === 'ENOUGH' && hasFinishedItem ? ['SHORT', 'ENOUGH'] : [status];

export const inStockCount = (
  counts: Pick<MaterialStockPage['counts'], 'short' | 'enough'> | undefined,
): number => (counts?.short ?? 0) + (counts?.enough ?? 0);

export const toStockSortQuery = (sort: MaterialSortKey): MaterialSortKey => {
  if (sort === 'shortageQty,desc') return 'afterRequestQty,asc';
  if (sort === 'shortageQty,asc') return 'afterRequestQty,desc';

  return sort;
};

export interface MaterialStockScope {
  plantId: number;
  warehouseId: number | null;
}

export const toMaterialStockQuery = (
  scope: MaterialStockScope,
  filters: Pick<BalanceFilters, 'finishedItem' | 'keyword' | 'stockStatus' | 'itemType'>,
  sort: MaterialSortKey | null,
): MaterialStockQuery => ({
  plantId: scope.plantId,
  ...(scope.warehouseId === null ? {} : { warehouseId: scope.warehouseId }),
  ...(filters.finishedItem === '' ? {} : { finishedItemId: Number(filters.finishedItem) }),
  ...(filters.itemType === '' ? {} : { itemTypeCode: [filters.itemType] }),
  ...(filters.keyword === '' ? {} : { q: filters.keyword }),
  ...(filters.stockStatus === ''
    ? {}
    : { status: toStatusQuery(filters.stockStatus, filters.finishedItem !== '') }),
  ...(sort === null ? {} : { sort: toStockSortQuery(sort) }),
});

export const materialStockToBalance = (
  stock: MaterialStock,
  warehouseId: number | null,
): BalanceView => ({
  groupBy: 'ITEM',
  inventoryBalanceId: null,
  warehouseId,
  locationId: null,
  itemId: stock.itemId,
  itemCode: stock.itemCode,
  itemName: stock.itemName,
  locationCode: null,
  locationName: null,
  lotId: null,
  lotNo: null,
  qualityStatusCode: null,
  inventoryStatusCode: null,
  ownershipTypeCode: '',
  ownerPartnerId: null,
  onHandQty: stock.onHandQty,
  reservedQty: stock.reservedQty,
  pickedQty: stock.pickedQty,
  blockedQty: stock.blockedQty,
  inTransitQty: stock.inTransitQty,
  availableQty: stock.availableQty,
  uomId: stock.uomId,
  heldLotCount: null,
  lastTransactionAt: stock.lastTransactionAt,
  inboundLotId: null,
  inboundLotNo: null,
});

export type DetailStock = Omit<
  MaterialStock,
  'itemId' | 'itemCode' | 'itemName' | 'itemTypeCode' | 'status' | 'openPurchaseQty'
> & { openPurchaseQty?: number | null };

export const balanceToDetailStock = (row: BalanceView, uomCode: string): DetailStock => ({
  itemSpec: row.itemSpec ?? null,
  uomId: row.uomId,
  uomCode,
  onHandQty: row.onHandQty,
  availableQty: row.availableQty,
  reservedQty: row.reservedQty,
  pickedQty: row.pickedQty,
  blockedQty: row.blockedQty,
  inTransitQty: row.inTransitQty,
  lastTransactionAt: row.lastTransactionAt,
  unitRequiredQty: null,
  requiredQty: null,
  regrindQty: null,
  shortageQty: null,
  producibleQty: null,
});

const PRECISION = 1e6;

const roundQty = (value: number): number => Math.round(value * PRECISION) / PRECISION;

export const afterRequestQty = (
  stock: Pick<MaterialStock, 'availableQty'> & { unpickedRequestQty?: number | null },
): number | null =>
  stock.unpickedRequestQty === undefined || stock.unpickedRequestQty === null
    ? null
    : roundQty(stock.availableQty - stock.unpickedRequestQty);

export const requestShortageQty = (stock: Parameters<typeof afterRequestQty>[0]): number | null => {
  const left = afterRequestQty(stock);

  return left === null ? null : Math.max(0, -left);
};

type PlannedStockRow = components['schemas']['PlannedStockRow'];

export interface IssueRequestShare {
  key: string;
  requestTypeCode: PlannedStockRow['requests'][number]['requestTypeCode'];
  requestNo: string;
  workOrderNo: string | null;
  warehouseId: number;
  warehouseName: string | null;
  issueWorkDate: string | null;
  qty: number;
}

export const toIssueRequestShares = (rows: readonly PlannedStockRow[]): IssueRequestShare[] =>
  rows
    .flatMap((row) =>
      row.requests
        .filter((request) => request.plannedQty > 0)
        .map((request) => ({
          key: `${String(row.sourceWarehouseId)}:${String(request.materialIssueRequestId)}`,
          requestTypeCode: request.requestTypeCode,
          requestNo: request.issueRequestNo,
          workOrderNo: request.workOrderNo,
          warehouseId: row.sourceWarehouseId,
          warehouseName: row.sourceWarehouseName ?? null,
          issueWorkDate: request.issueWorkDate,
          qty: request.plannedQty,
        })),
    )
    .sort(
      (a, b) =>
        Number(a.issueWorkDate === null) - Number(b.issueWorkDate === null) ||
        (a.issueWorkDate ?? '').localeCompare(b.issueWorkDate ?? '') ||
        a.requestNo.localeCompare(b.requestNo),
    );

export interface WarehouseStock {
  warehouseId: number;
  label: string;
  onHandQty: number;
  availableQty: number;
  inTransitQty: number;
}

const ALWAYS_SHOWN_WAREHOUSE_TYPES: ReadonlySet<string> = new Set(['MATERIAL', 'PRODUCTION']);

export const toWarehouseStocks = (
  rows: readonly Pick<BalanceView, 'warehouseId' | 'onHandQty' | 'availableQty' | 'inTransitQty'>[],
  warehouses: readonly LookupEntry[],
  scope: MaterialStockScope,
  unknownLabel: string,
  showsEmpty = true,
): WarehouseStock[] => {
  const totals = new Map<number, WarehouseStock>();
  const labelOf = (warehouseId: number): string =>
    warehouses.find((entry) => entry.value === String(warehouseId))?.label ?? unknownLabel;
  const blank = (warehouseId: number): WarehouseStock => ({
    warehouseId,
    label: labelOf(warehouseId),
    onHandQty: 0,
    availableQty: 0,
    inTransitQty: 0,
  });

  for (const entry of warehouses) {
    const warehouseId = Number(entry.value);
    const isShown =
      scope.warehouseId === null
        ? showsEmpty &&
          entry.isActive &&
          entry.plantId === scope.plantId &&
          ALWAYS_SHOWN_WAREHOUSE_TYPES.has(entry.warehouseTypeCode ?? '')
        : warehouseId === scope.warehouseId;
    if (isShown) totals.set(warehouseId, blank(warehouseId));
  }
  for (const row of rows) {
    if (row.warehouseId === null) continue;
    const total = totals.get(row.warehouseId) ?? blank(row.warehouseId);
    totals.set(row.warehouseId, {
      ...total,
      onHandQty: roundQty(total.onHandQty + row.onHandQty),
      availableQty: roundQty(total.availableQty + row.availableQty),
      inTransitQty: roundQty(total.inTransitQty + row.inTransitQty),
    });
  }

  return [...totals.values()].sort(
    (a, b) =>
      Number(b.onHandQty + b.inTransitQty > 0) - Number(a.onHandQty + a.inTransitQty > 0) ||
      a.label.localeCompare(b.label),
  );
};

export type LotStockState = 'inTransit' | 'used' | 'blocked' | 'picked' | 'available';

export const LOT_STOCK_TONES: Record<LotStockState, ChipStatus> = {
  inTransit: 'info',
  used: 'idle',
  blocked: 'error',
  picked: 'warning',
  available: 'success',
};

export const lotStockState = (
  row: Pick<
    BalanceView,
    'onHandQty' | 'inTransitQty' | 'blockedQty' | 'pickedQty' | 'reservedQty' | 'availableQty'
  >,
): LotStockState => {
  if (row.onHandQty <= 0) return row.inTransitQty > 0 ? 'inTransit' : 'used';
  if (row.availableQty > 0) return 'available';
  return row.blockedQty > 0 ? 'blocked' : 'picked';
};

export const soleWarehouseId = (
  rows: readonly Pick<BalanceView, 'warehouseId'>[],
): number | null => {
  const ids = new Set(rows.map((row) => row.warehouseId));
  const [only] = ids;
  return ids.size === 1 && only !== undefined ? only : null;
};

const FINISHED_ITEM_TYPES: ReadonlySet<string> = new Set(['FINISHED', 'MERCHANDISE']);

export const sortWhereUsed = (items: readonly BomWhereUsedItem[]): BomWhereUsedItem[] =>
  [...items].sort(
    (a, b) =>
      Number(FINISHED_ITEM_TYPES.has(b.itemTypeCode)) -
        Number(FINISHED_ITEM_TYPES.has(a.itemTypeCode)) || a.itemCode.localeCompare(b.itemCode),
  );
