import { unfinishedItemIds } from '../../patterns/pop-material-status';
import { sumByUnit, type UnitTotal } from './item-groups';
import type { MaterialRow } from './material-rows';
import type { NeedRow } from './need-table';
import type { IssuedLotRow, PendingIssueRow } from './queries';

interface QtyInUnit {
  qty: number;
  uom: string;
}

export interface NeedSources {
  issuedLots: readonly IssuedLotRow[];
  pendingIssues: readonly PendingIssueRow[];
  rows: readonly MaterialRow[];
  isRecorded: (lotId: number) => boolean;
  recordedOf: (lotId: number) => QtyInUnit | null;
  uomOf: (uomId: number) => string;
  labelOf: (row: MaterialRow) => { code: string; name: string };
}

const leftOf = (given: UnitTotal, used: UnitTotal): UnitTotal => {
  if (given.kind !== 'sum') return given;
  if (used.kind === 'mixed') return used;
  if (used.kind === 'none') return given;
  if (used.uom !== given.uom) return { kind: 'mixed' };
  return { ...given, qty: Math.max(0, Number((given.qty - used.qty).toFixed(6))) };
};

export const toNeedRows = ({
  issuedLots,
  pendingIssues,
  rows,
  isRecorded,
  recordedOf,
  uomOf,
  labelOf,
}: NeedSources): NeedRow[] => {
  const labels = new Map<number, { code: string; name: string }>();
  const note = (itemId: number, code: string, name: string): void => {
    if (!labels.has(itemId)) labels.set(itemId, { code, name });
  };
  issuedLots.forEach((lot) => {
    note(lot.itemId, lot.itemCode, lot.itemName);
  });
  pendingIssues.forEach((issue) => {
    note(issue.itemId, issue.itemCode, issue.itemName);
  });
  rows
    .filter((row) => row.receipt !== undefined || recordedOf(row.lotId) !== null)
    .forEach((row) => {
      const { code, name } = labelOf(row);
      note(row.itemId, code, name);
    });

  const issuedIds = new Set(issuedLots.map((lot) => lot.lotId));
  const receiptOnly = rows.filter((row) => row.receipt !== undefined && !issuedIds.has(row.lotId));
  const open = new Set([
    ...unfinishedItemIds(
      issuedLots.filter((lot) => !isRecorded(lot.lotId)),
      pendingIssues,
    ),
    ...receiptOnly.filter((row) => !isRecorded(row.lotId)).map((row) => row.itemId),
  ]);

  return [...labels]
    .map(([itemId, { code, name }]) => {
      const lots = issuedLots.filter((lot) => lot.itemId === itemId);
      const lotIds = new Set([
        ...lots.map((lot) => lot.lotId),
        ...rows.filter((row) => row.itemId === itemId).map((row) => row.lotId),
      ]);
      const given = sumByUnit([
        ...lots.map((lot) => ({ qty: lot.remainingQty, uom: lot.uomCode })),
        ...receiptOnly
          .filter((row) => row.itemId === itemId)
          .map((row) => ({
            qty: row.receipt?.receivedQty ?? null,
            uom: row.receipt === undefined ? '' : uomOf(row.receipt.uomId),
          })),
      ]);
      const recorded = sumByUnit(
        [...lotIds].map(recordedOf).filter((one): one is QtyInUnit => one !== null),
      );
      const used: UnitTotal =
        recorded.kind === 'none' && given.kind === 'sum'
          ? { kind: 'sum', qty: 0, uom: given.uom }
          : recorded;

      return {
        itemId,
        itemCode: code,
        itemName: name,
        given,
        used,
        left: leftOf(given, used),
        isOpen: open.has(itemId),
        isIssueWaiting: pendingIssues.some((issue) => issue.itemId === itemId),
      };
    })
    .sort((a, b) => Number(b.isOpen) - Number(a.isOpen));
};
