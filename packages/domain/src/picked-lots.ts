export interface PickedLotSource {
  lotId: number;
  lotNo: string;
  qty: number;
  issuedQty: number;
  splitFromLot: { lotNo: string } | null;
}

export interface PickedLineSource<Lot extends PickedLotSource> {
  pickingLineId: number;
  pickedLots?: readonly Lot[];
}

export interface OpenPickedLot<Line, Lot> {
  key: string;
  line: Line;
  lot: Lot;
  qty: number;
}

export type PickedLotScan<Open> =
  | { kind: 'ok'; bags: Open[] }
  | { kind: 'again'; bags: Open[] }
  | { kind: 'issued' }
  | { kind: 'box' }
  | { kind: 'other' };

export const pickedLotKeyOf = (pickingLineId: number, lotId: number): string =>
  `${String(pickingLineId)}:${String(lotId)}`;

type LotOf<Line extends PickedLineSource<PickedLotSource>> = NonNullable<
  Line['pickedLots']
>[number];

export const openPickedLotsOf = <Line extends PickedLineSource<PickedLotSource>>(
  lines: readonly Line[],
  pendingIssued: ReadonlySet<string> = new Set(),
): OpenPickedLot<Line, LotOf<Line>>[] =>
  lines.flatMap((line) =>
    ((line.pickedLots ?? []) as readonly LotOf<Line>[]).flatMap((lot) => {
      const key = pickedLotKeyOf(line.pickingLineId, lot.lotId);
      const qty = lot.qty - lot.issuedQty;

      return qty > 0 && !pendingIssued.has(key) ? [{ key, line, lot, qty }] : [];
    }),
  );

export const scanPickedLotOf = <Open extends { key: string; lot: PickedLotSource }>(
  code: string,
  lines: readonly PickedLineSource<PickedLotSource>[],
  open: readonly Open[],
  scanned: ReadonlySet<string>,
): PickedLotScan<Open> => {
  const bags = open.filter((each) => each.lot.lotNo === code);

  if (bags.length > 0) {
    return { kind: bags.every((bag) => scanned.has(bag.key)) ? 'again' : 'ok', bags };
  }

  const picked = lines.flatMap((line) => line.pickedLots ?? []);

  if (picked.some((lot) => lot.lotNo === code)) return { kind: 'issued' };

  if (picked.some((lot) => lot.splitFromLot?.lotNo === code)) return { kind: 'box' };

  return { kind: 'other' };
};
