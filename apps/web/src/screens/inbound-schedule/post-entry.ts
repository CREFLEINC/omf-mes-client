const POSITIVE_INTEGER = /^\d+$/;

const positiveOf = (raw: string | null): number | null =>
  raw !== null && POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : null;

export const readLotEntry = (params: URLSearchParams): number | null =>
  positiveOf(params.get('lot'));

export const readInboundLotEntry = (params: URLSearchParams): number | null =>
  positiveOf(params.get('inboundLot'));
