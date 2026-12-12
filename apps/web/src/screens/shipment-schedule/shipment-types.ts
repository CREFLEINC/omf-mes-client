import type { components } from '@omf-mes/api-client';

type ShipmentResponse = components['schemas']['Shipment'];
type ShipmentRequestResponse = components['schemas']['ShipmentRequest'];

export type ErpSendStatus = NonNullable<ShipmentResponse['erpSendStatus']>;

export const ERP_SEND_STATUSES: readonly ErpSendStatus[] = [
  'PENDING',
  'SENT',
  'SEND_ERROR',
  'NOT_SENT_NO_SALES_ORDER',
  'CANCELLED',
  'NOT_QUEUED',
];

export interface WarehouseRef {
  warehouseId: number;
  warehouseName: string;
  warehouseCode: string;
  goodsIssueNos: string[];
  qty: number | null;
  locations: { locationCode: string; staging: boolean; qty: number }[];
}

const STAGING_ROLE = 'PUTAWAY_STAGING';

export interface ShipmentRow {
  shipmentId: number;
  shipmentNo: string;
  shipmentRequestId: number;
  shippedAt: string | null;
  statusCode: string;
  expedited: boolean;
  erpDeliveryNo: string | null;
  shipmentRequestNo: string | null;
  customerName: string | null;
  shipToName: string | null;
  salesOrderNo: string | null;
  erpSendStatus: ErpSendStatus | null;
  cancelRequestPending: boolean;
  completedTerminalCode: string | null;
  completedWorker: { workerNo: string; workerName: string } | null;
  warehouses: WarehouseRef[];
  totalQty: number | null;
}

const sumShippedQty = (lines: ShipmentResponse['lines']): number | null => {
  if (lines === undefined) return null;
  return lines.reduce((sum, line) => sum + line.shippedQty, 0);
};

export const toShipmentRow = (data: ShipmentResponse): ShipmentRow => ({
  shipmentId: data.shipmentId,
  shipmentNo: data.shipmentNo,
  shipmentRequestId: data.shipmentRequestId,
  shippedAt: data.shippedAt ?? null,
  statusCode: data.statusCode,
  expedited: data.expedited,
  erpDeliveryNo: data.erpDeliveryNo ?? null,
  shipmentRequestNo: data.shipmentRequestNo ?? null,
  customerName: data.customer?.partnerName ?? null,
  shipToName: data.shipTo?.partnerName ?? null,
  salesOrderNo: data.salesOrderNo ?? null,
  erpSendStatus: data.erpSendStatus ?? null,
  cancelRequestPending: data.cancelRequestPending ?? false,
  completedTerminalCode: data.completedTerminal?.terminalCode ?? null,
  completedWorker:
    data.completedWorker == null
      ? null
      : { workerNo: data.completedWorker.workerNo, workerName: data.completedWorker.workerName },
  warehouses: (data.warehouses ?? []).map((warehouse) => ({
    warehouseId: warehouse.warehouseId,
    warehouseName: warehouse.warehouseName,
    warehouseCode: warehouse.warehouseCode,
    goodsIssueNos: warehouse.goodsIssueNos ?? [],
    qty: warehouse.qty ?? null,
    locations: (warehouse.locations ?? []).map((location) => ({
      locationCode: location.locationCode,
      staging: location.locationSystemRoleCode === STAGING_ROLE,
      qty: location.qty,
    })),
  })),
  totalQty: sumShippedQty(data.lines),
});

export interface ShippedLot {
  lotId: number;
  lotNo: string;
  qty: number;
  managementCode: string | null;
  places: { label: string; qty: number }[];
  oqcLotStatus: OqcLotStatus | null;
}

export type OqcLotStatus = NonNullable<components['schemas']['ShipmentRequestLot']['oqcLotStatus']>;

export interface ReplacedLot {
  lotNo: string;
  replacedAt: string;
  nonconformanceNo: string | null;
}

export interface ShipmentDetailLine {
  lineNo: number;
  itemCode: string;
  itemName: string;
  salesOrderNo: string | null;
  shippedQty: number;
  targetQty: number | null;
  overQty: number;
  lots: ShippedLot[];
  replaced: ReplacedLot[];
}

export interface ShipmentDetail {
  row: ShipmentRow;
  shipmentRequestNo: string | null;
  lines: ShipmentDetailLine[];
}

export interface ShipmentRequestSummary {
  shipmentRequestNo: string;
  lines: ShipmentRequestResponse['lines'];
}

export const toShipmentDetail = (
  data: ShipmentResponse,
  request: ShipmentRequestSummary | null,
): ShipmentDetail => {
  const row = toShipmentRow(data);
  const warehouseName = new Map(row.warehouses.map((w) => [w.warehouseId, w.warehouseName]));

  const lines = (data.lines ?? []).map((line): ShipmentDetailLine => {
    const requestLine = request?.lines?.find(
      (candidate) => candidate.shipmentRequestLineId === line.shipmentRequestLineId,
    );
    const requestLots = requestLine?.lots ?? [];
    const lots = new Map<number, ShippedLot>();
    let itemCode = '';

    for (const allocation of line.allocations ?? []) {
      itemCode = allocation.itemCode;
      const place = {
        label: warehouseName.get(allocation.warehouseId) ?? String(allocation.warehouseId),
        qty: allocation.allocatedQty,
      };
      const existing = lots.get(allocation.lotId);
      if (existing === undefined) {
        lots.set(allocation.lotId, {
          lotId: allocation.lotId,
          lotNo: allocation.lotNo ?? String(allocation.lotId),
          qty: allocation.allocatedQty,
          managementCode: allocation.managementCode ?? null,
          places: [place],
          oqcLotStatus: null,
        });
      } else {
        existing.qty += allocation.allocatedQty;
        existing.managementCode ??= allocation.managementCode ?? null;
        const same = existing.places.find((one) => one.label === place.label);
        if (same === undefined) existing.places.push(place);
        else same.qty += place.qty;
      }
    }

    for (const lot of lots.values()) {
      const picked = requestLots.find(
        (candidate) => candidate.lotId === lot.lotId && candidate.statusCode !== 'REPLACED',
      );
      if (picked === undefined) continue;
      lot.oqcLotStatus = picked.oqcLotStatus;
      const located = picked.portions.filter((portion) => portion.locationCode !== null);
      if (located.length > 0) {
        lot.places = picked.portions.map((portion) => ({
          label:
            portion.locationCode === null
              ? portion.warehouseName
              : `${portion.warehouseName} ${portion.locationCode}`,
          qty: portion.qty,
        }));
      }
    }

    const targetQty = requestLine?.allocatedQty ?? null;
    return {
      lineNo: line.lineNo,
      itemCode: itemCode === '' ? (requestLine?.itemCode ?? '') : itemCode,
      itemName: requestLine?.itemName ?? '',
      salesOrderNo: requestLine?.salesOrderLine?.salesOrderNo ?? null,
      shippedQty: line.shippedQty,
      targetQty,
      overQty:
        targetQty === null ? (requestLine?.overQty ?? 0) : Math.max(0, line.shippedQty - targetQty),
      lots: [...lots.values()],
      replaced: requestLots
        .filter((lot) => lot.statusCode === 'REPLACED' && lot.replacement !== null)
        .map((lot) => ({
          lotNo: lot.lotNo,
          replacedAt: lot.replacement?.replacedAt ?? '',
          nonconformanceNo: lot.replacement?.nonconformanceNo ?? null,
        })),
    };
  });

  return {
    row,
    shipmentRequestNo: row.shipmentRequestNo ?? request?.shipmentRequestNo ?? null,
    lines,
  };
};
