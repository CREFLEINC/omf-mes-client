import { messages } from '@omf-mes/i18n';

import type { ReturnLine } from './lines';

const words = () => messages.materialReturn;

export const receivedWarehousesOf = (lines: readonly ReturnLine[]): string =>
  [...new Set(lines.map((line) => line.issueWarehouse.warehouseName))].join(', ');

export const doneTextOf = (
  sent: readonly ReturnLine[],
  resultLines: readonly { lotId: number; putawayTaskId?: number | null }[],
  count: number,
): string => {
  const t = words().pop;
  // 한 LOT이 반납 줄 여럿으로 나뉘면 적치 지시는 첫 줄에만 걸린다.
  const staged = new Set(
    resultLines.filter((line) => (line.putawayTaskId ?? null) !== null).map((line) => line.lotId),
  );
  const whole = new Set(
    resultLines.filter((line) => !staged.has(line.lotId)).map((line) => line.lotId),
  );
  const stagedIn = receivedWarehousesOf(sent.filter((line) => !whole.has(line.lotId)));
  const wholeIn = receivedWarehousesOf(sent.filter((line) => whole.has(line.lotId)));
  if (wholeIn === '') return stagedIn === '' ? t.done(count) : t.doneIn(count, stagedIn);
  return stagedIn === '' ? t.doneWhole(count, wholeIn) : t.doneMixed(count, wholeIn, stagedIn);
};

export const returnedLotsOf = (
  resultLines: readonly { lotId: number; returnQty: number; labelUnprinted?: boolean | null }[],
): { lotId: number; qty: number; labelUnprinted: boolean }[] => {
  const byLot = new Map<number, { lotId: number; qty: number; labelUnprinted: boolean }>();
  for (const line of resultLines) {
    const seen = byLot.get(line.lotId);
    byLot.set(line.lotId, {
      lotId: line.lotId,
      qty: (seen?.qty ?? 0) + line.returnQty,
      labelUnprinted: (seen?.labelUnprinted ?? false) || line.labelUnprinted === true,
    });
  }
  return [...byLot.values()];
};
