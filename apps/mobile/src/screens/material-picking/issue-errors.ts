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
    return line === undefined
      ? item.message
      : `${line.itemCode ?? line.itemId} · ${line.lotNo ?? line.lotId}: ${item.message}`;
  });
};
