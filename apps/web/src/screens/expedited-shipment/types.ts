import type { components } from '@omf-mes/api-client';

type LotResponse = components['schemas']['Lot'];
type ShipmentRequestResponse = components['schemas']['ShipmentRequest'];
type ShipmentRequestLineResponse = components['schemas']['ShipmentRequestLine'];

export interface ProductionLotCandidate {
  lotId: number;
  lotNo: string;
  itemId: number;
  initialQty: number;
  uomId: number;
  statusCode: string;
  held: boolean | undefined;
}

export const toProductionLotCandidate = (lot: LotResponse): ProductionLotCandidate => ({
  lotId: lot.lotId,
  lotNo: lot.lotNo,
  itemId: lot.itemId,
  initialQty: lot.initialQty,
  uomId: lot.uomId,
  statusCode: lot.statusCode,
  held: lot.held,
});

export interface ShipmentRequestTargetLine {
  shipmentRequestLineId: number;
  lineNo: number;
  itemId: number;
  allocatedQty: number;
  shippedQty: number;
  uomId: number;
}

export const toShipmentRequestTargetLine = (
  line: ShipmentRequestLineResponse,
): ShipmentRequestTargetLine => ({
  shipmentRequestLineId: line.shipmentRequestLineId,
  lineNo: line.lineNo,
  itemId: line.itemId,
  allocatedQty: line.allocatedQty,
  shippedQty: line.shippedQty,
  uomId: line.uomId,
});

export interface ShipmentRequestTarget {
  shipmentRequestId: number;
  shipmentRequestNo: string;
  requestedShipDate: string;
  lines: ShipmentRequestTargetLine[] | null;
}

export const toShipmentRequestTarget = (data: ShipmentRequestResponse): ShipmentRequestTarget => ({
  shipmentRequestId: data.shipmentRequestId,
  shipmentRequestNo: data.shipmentRequestNo,
  requestedShipDate: data.requestedShipDate,
  lines: data.lines === undefined ? null : data.lines.map(toShipmentRequestTargetLine),
});

export const lineForItem = (
  target: ShipmentRequestTarget,
  itemId: number,
): ShipmentRequestTargetLine | null => target.lines?.find((line) => line.itemId === itemId) ?? null;

export const remainingQtyOf = (line: ShipmentRequestTargetLine): number =>
  Math.max(0, line.allocatedQty - line.shippedQty);
