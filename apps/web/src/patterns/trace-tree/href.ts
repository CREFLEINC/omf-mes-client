import type { TraceDirection } from './types';

export const MATERIAL_TRACE_PATH = '/production/material-trace';
export const PRODUCT_TRACE_PATH = '/production/product-trace';

export const tracePathOf = (direction: TraceDirection): string =>
  direction === 'FORWARD' ? MATERIAL_TRACE_PATH : PRODUCT_TRACE_PATH;

export const directionOfLotType = (lotTypeCode: string): TraceDirection =>
  lotTypeCode === 'MATERIAL' ? 'FORWARD' : 'BACKWARD';

export const traceLotHref = (direction: TraceDirection, lotId: number): string =>
  `${tracePathOf(direction)}?${new URLSearchParams({ lot: String(lotId) }).toString()}`;

export const lotTraceHref = (lot: { lotId: number; lotTypeCode: string }): string =>
  traceLotHref(directionOfLotType(lot.lotTypeCode), lot.lotId);

export const traceScanHref = (direction: TraceDirection, q: string): string =>
  `${tracePathOf(direction)}?${new URLSearchParams({ q }).toString()}`;

export const legacyTraceHref = (params: URLSearchParams): string => {
  const tab = params.get('tab');
  const text = (key: string): string => (params.get(key) ?? '').trim();
  const materialNo = text('mlot') || (tab === 'forward' ? text('lot') || text('q') : '');
  const productNo = text('plot') || (tab === 'backward' ? text('lot') || text('q') : '');
  const direction: TraceDirection = materialNo === '' && productNo !== '' ? 'BACKWARD' : 'FORWARD';
  const selected = text('selected');
  if (/^[1-9][0-9]*$/.test(selected)) return traceLotHref(direction, Number(selected));
  const lotNo = direction === 'FORWARD' ? materialNo : productNo;
  return lotNo === '' ? MATERIAL_TRACE_PATH : traceScanHref(direction, lotNo);
};
