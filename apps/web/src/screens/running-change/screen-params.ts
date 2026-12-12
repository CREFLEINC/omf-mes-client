
export const WORK_ORDER_PARAM = 'workOrderId';

export const LOT_PARAM = 'lotId';

const readPositiveId = (params: URLSearchParams, key: string): number | null => {
  const raw = params.get(key);
  if (raw === null || !/^\d+$/.test(raw)) return null;

  const value = Number(raw);

  return Number.isSafeInteger(value) && value > 0 ? value : null;
};

export const readWorkOrderId = (params: URLSearchParams): number | null =>
  readPositiveId(params, WORK_ORDER_PARAM);

export const readLotId = (params: URLSearchParams): number | null =>
  readPositiveId(params, LOT_PARAM);
