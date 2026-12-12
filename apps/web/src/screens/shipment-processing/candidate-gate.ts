import type { ShipmentProgressCode, ShipmentRequestCandidate } from './types';

export type ShipmentGateBlocker =
  'LINES_UNAVAILABLE' | 'PICKING_INCOMPLETE' | 'INSPECTION_NOT_PASSED';

export const isPickingComplete = (progressCode: ShipmentProgressCode): boolean =>
  progressCode === 'PICKED' || progressCode === 'PARTIALLY_SHIPPED' || progressCode === 'SHIPPED';

export const isInspectionPassed = (
  statusCode: ShipmentRequestCandidate['shippingInspectionStatusCode'],
): boolean => statusCode === 'PASSED' || statusCode === 'NOT_REQUIRED';

export const shipmentGateBlockers = (
  candidate: Pick<
    ShipmentRequestCandidate,
    'lines' | 'shipmentProgressCode' | 'shippingInspectionStatusCode'
  >,
): ShipmentGateBlocker[] => {
  if (candidate.lines === null) return ['LINES_UNAVAILABLE'];

  const blockers: ShipmentGateBlocker[] = [];

  if (!isPickingComplete(candidate.shipmentProgressCode)) blockers.push('PICKING_INCOMPLETE');
  if (!isInspectionPassed(candidate.shippingInspectionStatusCode))
    blockers.push('INSPECTION_NOT_PASSED');

  return blockers;
};
