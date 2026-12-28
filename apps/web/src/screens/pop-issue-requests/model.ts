import type { components, PickingOrderProgress } from '@omf-mes/api-client';

export type PickingOrderDetail = components['schemas']['PickingOrderDetailResponse'];

type PickingLine = PickingOrderDetail['lines'][number];

export const REQUEST_STATES: readonly PickingOrderProgress[] = [
  'ALL',
  'OPEN',
  'NO_STOCK',
  'WAITING',
  'PICKING',
  'DONE',
];

export interface RequestPlace {
  locationId: number;
  locationCode: string;
  qty: number;
  isHeld: boolean;
}

export interface RequestItem {
  itemId: number;
  itemCode: string;
  itemName: string;
  itemSpec?: string | null;
  uom: string | number;
  requestedQty: number;
  pickedQty: number;
  remainingQty: number;
  hasNoStock: boolean;
  places: RequestPlace[];
}

const linesByItem = (lines: readonly PickingLine[]): Map<number, PickingLine[]> => {
  const byItem = new Map<number, PickingLine[]>();

  for (const line of lines) {
    const own = byItem.get(line.itemId);
    if (own === undefined) byItem.set(line.itemId, [line]);
    else own.push(line);
  }

  return byItem;
};

const assignedPlacesOf = (lines: readonly PickingLine[]): RequestPlace[] => {
  const byPlace = new Map<string, RequestPlace>();

  for (const line of lines) {
    const left = line.plannedQty - line.pickedQty;
    if (line.pickable === false || left <= 0) continue;

    const isHeld = line.held === true;
    const key = `${String(line.locationId)}|${String(isHeld)}`;

    byPlace.set(key, {
      locationId: line.locationId,
      locationCode: line.locationCode ?? '',
      qty: (byPlace.get(key)?.qty ?? 0) + left,
      isHeld,
    });
  }

  return [...byPlace.values()];
};

const sumOf = (lines: readonly PickingLine[], field: 'plannedQty' | 'pickedQty'): number =>
  lines.reduce((sum, line) => sum + line[field], 0);

export const requestItemsOf = ({ items, lines }: PickingOrderDetail): RequestItem[] => {
  const byItem = linesByItem(lines);

  if (items === undefined) {
    return [...byItem].map(([itemId, own]) => {
      const requestedQty = sumOf(own, 'plannedQty');
      const pickedQty = sumOf(own, 'pickedQty');

      return {
        itemId,
        itemCode: own[0]?.itemCode ?? '',
        itemName: own[0]?.itemName ?? '',
        itemSpec: own[0]?.itemSpec,
        uom: own[0]?.uomId ?? '',
        requestedQty,
        pickedQty,
        remainingQty: Math.max(0, requestedQty - pickedQty),
        hasNoStock: false,
        places: assignedPlacesOf(own),
      };
    });
  }

  return items.map((item) => {
    const remainingQty = Math.max(0, item.remainingQty);
    const guided = item.locations.map((place) => ({ ...place, isHeld: false }));
    const places = guided.length > 0 ? guided : assignedPlacesOf(byItem.get(item.itemId) ?? []);

    return {
      itemId: item.itemId,
      itemCode: item.itemCode,
      itemName: item.itemName,
      itemSpec: item.itemSpec,
      uom: item.uomCode,
      requestedQty: item.requestedQty,
      pickedQty: item.pickedQty,
      remainingQty,
      hasNoStock: item.noLotLeft,
      places: remainingQty === 0 ? [] : places,
    };
  });
};

export const findItems = (items: readonly RequestItem[], query: string): readonly RequestItem[] => {
  const needle = query.trim().toLocaleLowerCase();
  if (needle === '') return items;

  return items.filter((item) =>
    [item.itemCode, item.itemName, item.itemSpec ?? ''].some((value) =>
      value.toLocaleLowerCase().includes(needle),
    ),
  );
};
