import type { components } from '@omf-mes/api-client';
import { formatQty as formatSharedQty } from '../../patterns/package-qty';
import { toPlantDateTimeParts } from '../../patterns/plant-time';

export type PageMeta = components['schemas']['PageMeta'];
export type Shipment = components['schemas']['Shipment'];
export type ShipmentLotAllocation = components['schemas']['ShipmentLotAllocation'];
export type Lot = components['schemas']['Lot'];
export type GoodsReceiptCreate = components['schemas']['GoodsReceiptCreate'];
export type GoodsReceiptLineCreate = components['schemas']['GoodsReceiptLineCreate'];
export type GoodsReceiptDetailResponse = components['schemas']['GoodsReceiptDetailResponse'];
export type WarehouseResponse = components['schemas']['Warehouse'];
export type LocationResponse = components['schemas']['Location'];

export const formatQty = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : formatSharedQty(value);

export const formatDate = (value: string | null | undefined): string =>
  value === null || value === undefined || value === ''
    ? ''
    : (toPlantDateTimeParts(value)?.date ?? value.slice(0, 10));

export interface ShipmentRow {
  shipmentId: number;
  shipmentNo: string;
  shippedAtText: string;
  statusCode: string;
  customerName: string | null;
  firstItemCode: string | null;
  otherItemCount: number;
  lotCount: number | null;
  shippedQty: number | null;
}

const itemCodeOf = (line: NonNullable<Shipment['lines']>[number]): string =>
  line.allocations?.[0]?.itemCode ?? String(line.itemId);

export const toShipmentRow = (data: Shipment): ShipmentRow => {
  const base = {
    shipmentId: data.shipmentId,
    shipmentNo: data.shipmentNo,
    shippedAtText: formatDate(data.shippedAt),
    statusCode: data.statusCode,
    customerName: data.customer?.partnerName ?? null,
  };
  const lines = data.lines;
  if (lines === undefined || lines.length === 0) {
    return {
      ...base,
      firstItemCode: null,
      otherItemCount: 0,
      lotCount: lines === undefined ? null : 0,
      shippedQty: null,
    };
  }

  const itemCodes = [...new Set(lines.map(itemCodeOf))];
  const firstUom = lines[0]?.uomId;

  return {
    ...base,
    firstItemCode: itemCodes[0] ?? null,
    otherItemCount: Math.max(0, itemCodes.length - 1),
    lotCount: lines.some((line) => line.allocations === undefined)
      ? null
      : lines.reduce((sum, line) => sum + (line.allocations?.length ?? 0), 0),
    shippedQty: lines.some((line) => line.uomId !== firstUom)
      ? null
      : lines.reduce((sum, line) => sum + line.shippedQty, 0),
  };
};

export interface ShipmentHead {
  shipmentNo: string;
  shippedAtText: string;
  statusCode: string;
  customer: { partnerCode: string; partnerName: string } | null;
  salesOrderNo: string | null;
  shipmentRequestNo: string | null;
  sourceWarehouses: { warehouseCode: string; warehouseName: string }[];
  sourceWarehouseId: number | null;
  lotCount: number;
  shipped: { qty: number; uomId: number } | null;
}

export const toShipmentHead = (detail: Shipment): ShipmentHead => {
  const lines = detail.lines ?? [];
  const allocations = lines.flatMap((line) => line.allocations ?? []);
  const firstUom = lines[0]?.uomId;
  const warehouses = detail.warehouses ?? [];

  return {
    shipmentNo: detail.shipmentNo,
    shippedAtText: formatDate(detail.shippedAt),
    statusCode: detail.statusCode,
    customer: detail.customer ?? null,
    salesOrderNo: detail.salesOrderNo ?? null,
    shipmentRequestNo: detail.shipmentRequestNo ?? null,
    sourceWarehouses: warehouses.map(({ warehouseCode, warehouseName }) => ({
      warehouseCode,
      warehouseName,
    })),
    sourceWarehouseId:
      detail.warehouseId ?? warehouses[0]?.warehouseId ?? allocations[0]?.warehouseId ?? null,
    lotCount: allocations.length,
    shipped:
      firstUom === undefined || lines.some((line) => line.uomId !== firstUom)
        ? null
        : { qty: lines.reduce((sum, line) => sum + line.shippedQty, 0), uomId: firstUom },
  };
};

export interface ReturnLineSource {
  key: string;
  allocationId: number | null;
  itemId: number;
  itemCode: string | null;
  itemName: string | null;
  lotId: number;
  lotNo: string;
  uomId: number;
  shippedQty: number | null;
  plantId: number | null;
}

export const toReturnLineSources = (detail: Shipment): ReturnLineSource[] =>
  (detail.lines ?? []).flatMap((line) =>
    (line.allocations ?? []).map((allocation) => ({
      key: `alloc:${String(allocation.shipmentLotAllocationId)}`,
      allocationId: allocation.shipmentLotAllocationId,
      itemId: allocation.itemId,
      itemCode: allocation.itemCode,
      itemName: allocation.itemName,
      lotId: allocation.lotId,
      lotNo: allocation.lotNo ?? String(allocation.lotId),
      uomId: allocation.uomId,
      shippedQty: allocation.allocatedQty,
      plantId: null,
    })),
  );

export const toLotLineSource = (lot: Lot): ReturnLineSource => ({
  key: `lot:${String(lot.lotId)}`,
  allocationId: null,
  itemId: lot.itemId,
  itemCode: null,
  itemName: null,
  lotId: lot.lotId,
  lotNo: lot.lotNo,
  uomId: lot.uomId,
  shippedQty: null,
  plantId: lot.plantId,
});

export interface WarehouseView {
  warehouseId: number;
  plantId: number;
  warehouseCode: string;
  warehouseName: string;
  isDefect: boolean;
  isActive: boolean;
}

export const toWarehouseView = (data: WarehouseResponse): WarehouseView => ({
  warehouseId: data.warehouseId,
  plantId: data.plantId,
  warehouseCode: data.warehouseCode,
  warehouseName: data.warehouseName,
  isDefect: data.isDefect,
  isActive: data.isActive,
});

export interface LocationView {
  locationId: number;
  locationCode: string;
  locationName: string;
  aliasName?: string | null;
  parentLocationId: number | null;
  isActive: boolean;
}

export const toLocationView = (data: LocationResponse): LocationView => ({
  locationId: data.locationId,
  locationCode: data.locationCode,
  locationName: data.locationName,
  aliasName: data.aliasName,
  parentLocationId: data.parentLocationId ?? null,
  isActive: data.isActive,
});
