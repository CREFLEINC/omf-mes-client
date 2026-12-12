import type { components } from '@omf-mes/api-client';

type ShipmentRequestResponse = components['schemas']['ShipmentRequest'];
type ShipmentRequestLineResponse = components['schemas']['ShipmentRequestLine'];

export type ShipmentProgressCode = ShipmentRequestResponse['shipmentProgressCode'];

export interface PickedLot {
  lotId: number;
  lotNo: string;
}

export interface ShipmentRequestLineCandidate {
  shipmentRequestLineId: number;
  lineNo: number;
  itemId: number;
  requestedQty: number;
  allocatedQty: number;
  pickedQty: number;
  shippedQty: number;
  uomId: number;
  shippingInspectionRequired: boolean;
  pickedLots: PickedLot[];
}

export const toShipmentRequestLineCandidate = (
  line: ShipmentRequestLineResponse,
): ShipmentRequestLineCandidate => ({
  shipmentRequestLineId: line.shipmentRequestLineId,
  lineNo: line.lineNo,
  itemId: line.itemId,
  requestedQty: line.requestedQty,
  allocatedQty: line.allocatedQty,
  pickedQty: line.pickedQty,
  shippedQty: line.shippedQty,
  uomId: line.uomId,
  shippingInspectionRequired: line.shippingInspectionRequired,
  pickedLots: (line.picks ?? []).flatMap((pick) =>
    pick.lotNo === undefined ? [] : [{ lotId: pick.lotId, lotNo: pick.lotNo }],
  ),
});

export interface ShipmentRequestCandidate {
  shipmentRequestId: number;
  shipmentRequestNo: string;
  customerId: number;
  shipToPartnerId: number;
  requestedShipDate: string;
  shipmentProgressCode: ShipmentProgressCode;
  shippingInspectionStatusCode: ShipmentRequestResponse['shippingInspectionStatusCode'];
  lines: ShipmentRequestLineCandidate[] | null;
}

export const toShipmentRequestCandidate = (
  data: ShipmentRequestResponse,
): ShipmentRequestCandidate => ({
  shipmentRequestId: data.shipmentRequestId,
  shipmentRequestNo: data.shipmentRequestNo,
  customerId: data.customerId,
  shipToPartnerId: data.shipToPartnerId,
  requestedShipDate: data.requestedShipDate,
  shipmentProgressCode: data.shipmentProgressCode,
  shippingInspectionStatusCode: data.shippingInspectionStatusCode,
  lines: data.lines === undefined ? null : data.lines.map(toShipmentRequestLineCandidate),
});
