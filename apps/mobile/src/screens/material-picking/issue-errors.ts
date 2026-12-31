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

export const isPickTakenByOther = (error: ApiError): boolean =>
  error.kind === 'conflict' &&
  (error.code === 'NO_REMAINING_NEED' ||
    (error.code === 'LOT_NOT_PICKABLE' && error.reasonCode === 'NO_STOCK'));

export const isUnpickedByOther = (error: ApiError): boolean =>
  error.kind === 'validation' &&
  error.errors.length > 0 &&
  error.errors.every((item) => item.code === 'INVALID' && /^lotIds\[\d+\]$/.test(item.field ?? ''));

export const reasonsOf = (error: ApiError): string[] => {
  if (error.kind === 'validation' || error.kind === 'stateLocked')
    return error.errors.map((item) => item.message).filter((text) => text !== '');
  if (error.kind === 'conflict') return error.message === '' ? [] : [error.message];
  if (error.kind === 'http')
    return error.message === undefined || error.message === '' ? [] : [error.message];
  return [];
};
