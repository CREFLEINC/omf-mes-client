import type { InspectionItemSpec } from './types';

export type UnitMatch =
  | { kind: 'match' }
  | { kind: 'notComparable' }
  | { kind: 'unknown' }
  | { kind: 'mismatch'; channelUnitCode: string; itemUnitCode: string };

export const judgeUnit = (
  channelUnitCode: string,
  item: InspectionItemSpec | null,
  uomCodeById: ReadonlyMap<number, string>,
): UnitMatch => {
  const itemUomId = item?.uomId;

  if (channelUnitCode === '' || itemUomId === undefined || itemUomId === null) {
    return { kind: 'notComparable' };
  }

  const itemUnitCode = uomCodeById.get(itemUomId);

  if (itemUnitCode === undefined) return { kind: 'unknown' };

  return itemUnitCode === channelUnitCode
    ? { kind: 'match' }
    : { kind: 'mismatch', channelUnitCode, itemUnitCode };
};
