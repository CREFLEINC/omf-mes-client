import {
  lineProblemOf,
  pickedQtyOf,
  remainingQtyOf,
  type PickTarget,
  type QueuedPick,
} from './picking';
import type { PackageUnit } from '../../patterns/package-qty';

export type ItemRowState = 'open' | 'held' | 'done';

export interface ItemRow {
  key: string;
  lines: PickTarget[];
  target: PickTarget;
  state: ItemRowState;
  planned: number;
  picked: number;
  remaining: number;
  noStock: number;
  shortage: number;
  locationIds: number[];
}

export const placeIdsOf = (line: PickTarget): number[] =>
  line.locationId === null
    ? (line.places ?? []).map((place) => place.locationId)
    : [line.locationId];

export const itemKeyOf = (line: PickTarget): string =>
  `${String(line.itemId)}:${String(line.uomId)}`;

export const firstPlaceOf = ({ target }: ItemRow): string | null =>
  (target.locationId === null ? target.places?.[0]?.locationCode : target.locationCode) ?? null;

const byPlaceCode = (from: string | null, to: string | null): number =>
  from === null || to === null
    ? Number(from === null) - Number(to === null)
    : from.localeCompare(to, undefined, { numeric: true });

const byPlace = (left: ItemRow, right: ItemRow): number => {
  return byPlaceCode(firstPlaceOf(left), firstPlaceOf(right));
};

export const nextRowAfter = (
  rows: readonly ItemRow[],
  lastPlace: string | null,
): ItemRow | null => {
  const pickable = rows.filter((row) => row.state === 'open' && row.noStock < row.remaining);
  if (lastPlace === null) return pickable[0] ?? null;

  const inOrder = pickable.sort(byPlace);

  return (
    inOrder.find((row) => byPlaceCode(firstPlaceOf(row), lastPlace) >= 0) ?? inOrder[0] ?? null
  );
};

export const itemRowsOf = (
  lines: readonly PickTarget[],
  queued: QueuedPick[],
  myItemKeys: ReadonlySet<string> = new Set(),
): ItemRow[] => {
  const groups = new Map<string, PickTarget[]>();

  for (const line of lines) {
    const key = itemKeyOf(line);
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }

  const rows = [...groups].map(([key, members]): ItemRow => {
    const isFull = (line: PickTarget) => pickedQtyOf(line, queued) >= line.plannedQty;
    const unfinished = members.filter((line) => !isFull(line));
    const pickable = unfinished.filter((line) => lineProblemOf(line, queued) === null);
    const planned = members.reduce((sum, line) => sum + line.plannedQty, 0);
    const picked = members.reduce((sum, line) => sum + pickedQtyOf(line, queued), 0);
    const remaining = unfinished.reduce((sum, line) => sum + remainingQtyOf(line, queued), 0);
    const noStock = unfinished.reduce((sum, line) => sum + (line.noStockQty ?? 0), 0);
    const places = pickable.length > 0 ? pickable : unfinished.length > 0 ? unfinished : members;

    return {
      key,
      lines: members,
      target: places[0]!,
      state: unfinished.length === 0 ? 'done' : pickable.length === 0 ? 'held' : 'open',
      planned,
      picked,
      remaining,
      noStock: Math.min(noStock, remaining),
      shortage: unfinished.reduce((sum, line) => sum + (line.shortageQty ?? 0), 0),
      locationIds: [...new Set(places.flatMap(placeIdsOf))],
    };
  });

  const isMine = (row: ItemRow) =>
    myItemKeys.has(row.key) ||
    row.lines.some((line) => queued.some((pick) => pick.pickingLineId === line.pickingLineId));
  const isMyPicking = (row: ItemRow) => row.state === 'open' && row.picked > 0 && isMine(row);

  return [
    ...rows.filter(isMyPicking).sort(byPlace),
    ...rows.filter((row) => row.state !== 'done' && !isMyPicking(row)).sort(byPlace),
    ...rows.filter((row) => row.state === 'done'),
  ];
};

export const isOutOfStockRow = (row: ItemRow): boolean =>
  row.state === 'open' && row.noStock > 0 && row.noStock >= row.remaining;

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
