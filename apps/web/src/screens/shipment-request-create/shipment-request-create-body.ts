import { readQty } from './validation';

import type {
  AssignmentMode,
  ShipmentRequestCreate,
  ShipmentRequestLineCreate,
  ShipmentRequestLineDraft,
} from './types';

const POSITIVE_INTEGER = /^\d+$/;

const readId = (raw: string): number | null => {
  const text = raw.trim();

  return POSITIVE_INTEGER.test(text) && Number(text) >= 1 ? Number(text) : null;
};

const qtyOrZero = (raw: string): number => {
  const read = readQty(raw);

  return read.kind === 'qty' ? read.value : 0;
};

const requestedOf = (
  line: ShipmentRequestLineDraft,
  lines: readonly ShipmentRequestLineDraft[],
): number | null => {
  if (line.splitOf !== null) return qtyOrZero(line.allocatedQty);

  const requested = readQty(line.requestedQty);

  if (requested.kind !== 'qty') return null;

  const splitTotal = lines
    .filter((other) => other.splitOf === line.key)
    .reduce((sum, other) => sum + qtyOrZero(other.allocatedQty), 0);

  return Math.round((requested.value - splitTotal) * 1e6) / 1e6;
};

const toLine = (
  line: ShipmentRequestLineDraft,
  lines: readonly ShipmentRequestLineDraft[],
): ShipmentRequestLineCreate | null => {
  const allocated = readQty(line.allocatedQty);

  if (allocated.kind !== 'qty' || allocated.value < 1) return null;

  const itemId = readId(line.itemId);
  const uomId = readId(line.uomId);
  const warehouseId = readId(line.warehouseId);
  const requested = requestedOf(line, lines);

  if (itemId === null || uomId === null || warehouseId === null) return null;
  if (requested === null || requested <= 0) return null;
  if (allocated.value > requested) return null;

  return {
    ...(line.salesOrderLineId === null ? {} : { salesOrderLineId: line.salesOrderLineId }),
    itemId,
    requestedQty: requested,
    allocatedQty: allocated.value,
    uomId,
    warehouseId,
    shippingInspectionRequired: line.shippingInspectionRequired,
  };
};

export interface ShipmentRequestCreateInput {
  mode: AssignmentMode;
  salesOrderId: number | null;
  businessUnitId: string;
  customerId: string;
  shipToPartnerId: string;
  requestedShipDate: string;
  lines: readonly ShipmentRequestLineDraft[];
}

export const toShipmentRequestCreateBody = (
  input: ShipmentRequestCreateInput,
): ShipmentRequestCreate | null => {
  const customerId = readId(input.customerId);
  const shipToPartnerId = readId(input.shipToPartnerId);
  const businessUnitId = readId(input.businessUnitId);
  const requestedShipDate = input.requestedShipDate.trim();

  if (
    customerId === null ||
    shipToPartnerId === null ||
    businessUnitId === null ||
    requestedShipDate === ''
  ) {
    return null;
  }

  const lines: ShipmentRequestLineCreate[] = [];

  for (const line of input.lines) {
    if (qtyOrZero(line.allocatedQty) < 1) continue;

    const created = toLine(line, input.lines);

    if (created === null) return null;

    lines.push(created);
  }

  if (lines.length === 0) return null;

  return {
    salesOrderId: input.mode === 'fromOrder' ? input.salesOrderId : null,
    businessUnitId,
    customerId,
    shipToPartnerId,
    requestedShipDate,
    lines,
  };
};
