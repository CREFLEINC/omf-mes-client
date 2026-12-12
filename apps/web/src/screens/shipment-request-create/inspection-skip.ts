import type { SkippedItemRow } from './inspection-skip-dialog';

export interface SkipSourceLine {
  itemId: number;
  uomId: number;
  allocatedQty: number;
  shippingInspectionRequired?: boolean;
}

export const skippedItemRowsOf = (
  lines: readonly SkipSourceLine[],
  missing: ReadonlySet<number>,
  labelOf: (itemId: number) => { code: string; name: string },
  uomCodeOf: (uomId: number) => string,
): SkippedItemRow[] => {
  const totals = new Map<string, { itemId: number; uomId: number; qty: number }>();

  for (const line of lines) {
    if (line.shippingInspectionRequired !== true || !missing.has(line.itemId)) continue;

    const key = `${String(line.itemId)}:${String(line.uomId)}`;
    const found = totals.get(key);

    if (found === undefined) {
      totals.set(key, { itemId: line.itemId, uomId: line.uomId, qty: line.allocatedQty });
    } else {
      found.qty += line.allocatedQty;
    }
  }

  return [...totals.entries()].map(([key, { itemId, uomId, qty }]) => {
    const { code, name } = labelOf(itemId);
    const uom = uomCodeOf(uomId);

    return {
      key,
      itemCode: code,
      itemName: name,
      allocatedQty: `${qty.toLocaleString('ko-KR')}${uom === '' ? '' : ` ${uom}`}`,
    };
  });
};
