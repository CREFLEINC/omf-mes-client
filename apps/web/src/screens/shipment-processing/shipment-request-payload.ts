import type { components } from '@omf-mes/api-client';

import { plantToday } from '../../patterns/plant-time';

import type { LoadingInfoDraft } from './loading-info-pane';
import { lineAllocationIssues, type LineAllocationDraft } from './line-allocation-draft';

type ShipmentCreate = components['schemas']['ShipmentCreate'];
type ShipmentLineCreate = components['schemas']['ShipmentLineCreate'];

export interface ShipmentRequestPayloadInput {
  shipmentRequestId: number;
  warehouseId: number | null;
  loadingInfo: LoadingInfoDraft;
  lineDrafts: readonly LineAllocationDraft[];
  now: Date;
}

const pad2 = (value: number): string => String(value).padStart(2, '0');

const toLocalDate = (at: Date): string =>
  `${String(at.getFullYear())}-${pad2(at.getMonth() + 1)}-${pad2(at.getDate())}`;

const toOffsetDateTime = (at: Date): string => {
  const offsetMinutes = -at.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absolute = Math.abs(offsetMinutes);
  const local = `${toLocalDate(at)}T${pad2(at.getHours())}:${pad2(at.getMinutes())}:${pad2(at.getSeconds())}`;

  return `${local}${sign}${pad2(Math.floor(absolute / 60))}:${pad2(absolute % 60)}`;
};

const trimmedOrUndefined = (value: string): string | undefined => {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

const idOrUndefined = (value: string): number | undefined => {
  if (value === '') return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
};

const toLineCreate = (line: LineAllocationDraft): ShipmentLineCreate => ({
  shipmentRequestLineId: line.shipmentRequestLineId,
  shippedQty: Number(line.shippedQty),
  uomId: line.uomId,
  allocations: line.allocations.map((allocation) => ({
    lotId: allocation.lotId as number,
    allocatedQty: Number(allocation.qty),
    uomId: line.uomId,
  })),
});

export const toShipmentCreatePayload = (
  input: ShipmentRequestPayloadInput,
): ShipmentCreate | null => {
  if (input.warehouseId === null) return null;
  if (input.lineDrafts.length === 0) return null;
  if (input.lineDrafts.some((line) => lineAllocationIssues(line).length > 0)) return null;

  return {
    shipmentRequestId: input.shipmentRequestId,
    warehouseId: input.warehouseId,
    vehicleNo: trimmedOrUndefined(input.loadingInfo.vehicleNo),
    driverName: trimmedOrUndefined(input.loadingInfo.driverName),
    sealNo: trimmedOrUndefined(input.loadingInfo.sealNo),
    transportDocumentNo: trimmedOrUndefined(input.loadingInfo.transportDocumentNo),
    loadingWorkerId: idOrUndefined(input.loadingInfo.loadingWorkerId),
    carrierId: idOrUndefined(input.loadingInfo.carrierId),
    expedited: false,
    businessDate: plantToday(input.now),
    occurredAt: toOffsetDateTime(input.now),
    lines: input.lineDrafts.map(toLineCreate),
  };
};
