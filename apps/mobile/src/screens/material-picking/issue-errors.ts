import type { ApiError } from '@omf-mes/api-client';

import type { GoodsIssueLineUpsert, PickingLine } from './picking';

export const issueErrorsOf = (
  error: ApiError,
  submitted: GoodsIssueLineUpsert[],
  lines: PickingLine[],
): string[] => {
  if (error.kind !== 'validation' && error.kind !== 'stateLocked') return [];
  return error.errors.map((item) => {
    const index = /^lines\[(\d+)\](?:\.[\w]+)?$/.exec(item.field ?? '')?.[1];
    const sent = index === undefined ? undefined : submitted[Number(index)];
    const line =
      sent === undefined
        ? undefined
        : lines.find((each) => each.pickingLineId === sent.pickingLineId);
    const lotNo =
      line?.pickedLots?.find((each) => each.lotId === sent?.lotId)?.lotNo ?? line?.lotNo;
    return line === undefined
      ? item.message
      : `${line.itemCode ?? line.itemId} · ${lotNo ?? line.lotId}: ${item.message}`;
  });
};

export const isItemFilledByOther = (error: ApiError): boolean =>
  error.kind === 'conflict' && error.code === 'NO_REMAINING_NEED';

export const isPickTakenByOther = (error: ApiError): boolean =>
  isItemFilledByOther(error) ||
  (error.kind === 'conflict' &&
    error.code === 'LOT_NOT_PICKABLE' &&
    error.reasonCode === 'NO_STOCK');

export const isUnpickedByOther = (error: ApiError): boolean =>
  error.kind === 'validation' &&
  error.errors.length > 0 &&
  error.errors.every((item) => item.code === 'INVALID' && /^lotIds\[\d+\]$/.test(item.field ?? ''));

const PICK_PATH = /\/logistics\/picking-orders\/\d+(:pick-item|\/lines\/\d+:pick)$/;
const UNPICK_PATH = /\/logistics\/picking-orders\/\d+\/lines\/\d+:unpick-lots$/;

export const isUnpickPath = (path: string): boolean => UNPICK_PATH.test(path);

export const isPickingHandledElsewhere = ({ path }: { path: string }, error: ApiError): boolean =>
  (PICK_PATH.test(path) && isPickTakenByOther(error)) ||
  (isUnpickPath(path) && isUnpickedByOther(error));

export const reasonsOf = (error: ApiError): string[] => {
  if (error.kind === 'validation' || error.kind === 'stateLocked')
    return error.errors.map((item) => item.message).filter((text) => text !== '');
  if (error.kind === 'conflict') return error.message === '' ? [] : [error.message];
  if (error.kind === 'http')
    return error.message === undefined || error.message === '' ? [] : [error.message];
  return [];
};
