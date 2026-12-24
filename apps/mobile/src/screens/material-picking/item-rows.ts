import { lineProblemOf, pickedQtyOf, type PickingLine, type QueuedPick } from './picking';
import { wholePackagesOf, type PackageUnit } from '../../patterns/package-qty';

export type ItemRowState = 'open' | 'held' | 'done';

export interface ItemRow {
  key: string;
  lines: PickingLine[];
  target: PickingLine;
  state: ItemRowState;
  planned: number;
  picked: number;
  remaining: number;
  locationIds: number[];
}

export const itemKeyOf = (line: PickingLine): string =>
  `${String(line.itemId)}:${String(line.uomId)}`;

export const itemRowsOf = (lines: readonly PickingLine[], queued: QueuedPick[]): ItemRow[] => {
  const groups = new Map<string, PickingLine[]>();

  for (const line of lines) {
    const key = itemKeyOf(line);
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }

  const rows = [...groups].map(([key, members]): ItemRow => {
    const isFull = (line: PickingLine) => pickedQtyOf(line, queued) >= line.plannedQty;
    const unfinished = members.filter((line) => !isFull(line));
    const pickable = unfinished.filter((line) => lineProblemOf(line, queued) === null);
    const planned = members.reduce((sum, line) => sum + line.plannedQty, 0);
    const picked = members.reduce((sum, line) => sum + pickedQtyOf(line, queued), 0);
    const places = pickable.length > 0 ? pickable : unfinished.length > 0 ? unfinished : members;

    return {
      key,
      lines: members,
      target: places[0]!,
      state: unfinished.length === 0 ? 'done' : pickable.length === 0 ? 'held' : 'open',
      planned,
      picked,
      remaining: unfinished.reduce(
        (sum, line) => sum + line.plannedQty - pickedQtyOf(line, queued),
        0,
      ),
      locationIds: [...new Set(places.map((line) => line.locationId))],
    };
  });

  return [
    ...rows.filter((row) => row.state !== 'done'),
    ...rows.filter((row) => row.state === 'done'),
  ];
};

export const itemUnitOf = (
  row: ItemRow,
  packages: ReadonlyMap<number, PackageUnit | null>,
): PackageUnit | null => {
  const [first, ...rest] = row.lines.map((line) => packages.get(line.pickingLineId) ?? null);

  return first !== undefined &&
    first !== null &&
    rest.every(
      (unit) => unit?.unitName === first.unitName && unit.qtyPerPackage === first.qtyPerPackage,
    )
    ? first
    : null;
};

export interface ItemAmounts {
  remaining: number;
  picked: number;
  planned: number;
}

export const itemAmountsOf = (row: ItemRow, unit: PackageUnit | null): ItemAmounts =>
  unit === null
    ? { remaining: row.remaining, picked: row.picked, planned: row.planned }
    : {
        remaining: Math.ceil(row.remaining / unit.qtyPerPackage),
        picked: wholePackagesOf(row.picked, unit),
        planned: Math.ceil(row.planned / unit.qtyPerPackage),
      };
