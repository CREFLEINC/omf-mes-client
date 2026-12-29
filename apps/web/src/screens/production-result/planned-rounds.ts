import type { RoundRow } from './round-summary';

export type ListedRound = Omit<RoundRow, 'lotId' | 'lotNo'> & { lotId: number | null };

export interface PlannedRoundsInput {
  rows: readonly RoundRow[];
  orderQty: number;
  goodQty: number;
  lotSize: number | null;
  isPlanAchieved: boolean;
  isExtraLotOpen: boolean;
}

const QTY_EPSILON = 1e-6;

export const isOpenRound = (row: Pick<RoundRow, 'state'>): boolean =>
  row.state === 'current' || row.state === 'waiting';

export const resizeOpenRounds = (rows: readonly RoundRow[], lotSize: number): RoundRow[] =>
  rows.map((row) => (isOpenRound(row) ? { ...row, plannedQty: lotSize } : row));

const roomOf = (row: RoundRow): number =>
  isOpenRound(row) ? Math.max(0, row.plannedQty - row.carriedQty - (row.goodQty ?? 0)) : 0;

export const plannedRounds = ({
  rows,
  orderQty,
  goodQty,
  lotSize,
  isPlanAchieved,
  isExtraLotOpen,
}: PlannedRoundsInput): ListedRound[] => {
  if (lotSize === null) return [];

  const hasOpenLot = rows.some(isOpenRound);
  const shortQty = orderQty - goodQty - rows.reduce((sum, row) => sum + roomOf(row), 0);
  const plannedCount =
    isPlanAchieved || shortQty <= QTY_EPSILON ? 0 : Math.ceil((shortQty - QTY_EPSILON) / lotSize);
  const count = plannedCount === 0 && !hasOpenLot && isExtraLotOpen ? 1 : plannedCount;

  return Array.from({ length: count }, (_, index) => ({
    lotId: null,
    round: rows.length + index + 1,
    plannedQty: lotSize,
    carriedQty: 0,
    goodQty: 0,
    defectQty: 0,
    enteredAt: null,
    state: index === 0 && !hasOpenLot ? 'current' : 'waiting',
  }));
};
