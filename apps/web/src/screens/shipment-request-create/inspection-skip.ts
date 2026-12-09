import type { SkippedItemRow } from './inspection-skip-dialog';

/** 보낼 본문의 줄 중 이 계산이 보는 칸만. */
export interface SkipSourceLine {
  itemId: number;
  uomId: number;
  allocatedQty: number;
  shippingInspectionRequired?: boolean;
}

/**
 * 확인 창에 보일 「생략될 품목」 — **보낼 본문 줄**에서 뽑는다. 배정 0 인 줄은 본문에 실리지 않아 서버도 보지 않는다.
 *
 * 서버가 OQC 의뢰를 품목별로 세우므로(`groupOqcLines`) 창도 품목마다 한 줄이다 — 창고별로 나눈 줄은 배정을 더한다.
 * 단위가 다른 줄은 더하지 않고 단위마다 따로 둔다(다른 단위를 더하지 않는다).
 */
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
