import type { components, PickingOrderProgress } from '@omf-mes/api-client';

export type PickingOrderDetail = components['schemas']['PickingOrderDetailResponse'];

export const REQUEST_STATES: readonly PickingOrderProgress[] = [
  'ALL',
  'OPEN',
  'NO_STOCK',
  'WAITING',
  'PICKING',
  'DONE',
];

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
}

export const requestItemsOf = ({ items, lines }: PickingOrderDetail): RequestItem[] => {
  if (items !== undefined) {
    return items.map((item) => ({
      itemId: item.itemId,
      itemCode: item.itemCode,
      itemName: item.itemName,
      itemSpec: item.itemSpec,
      uom: item.uomCode,
      requestedQty: item.requestedQty,
      pickedQty: item.pickedQty,
      remainingQty: Math.max(0, item.remainingQty),
      hasNoStock: item.noLotLeft,
    }));
  }

  const byItem = new Map<number, RequestItem>();

  for (const line of lines) {
    const found = byItem.get(line.itemId);
    const requestedQty = (found?.requestedQty ?? 0) + line.plannedQty;
    const pickedQty = (found?.pickedQty ?? 0) + line.pickedQty;

    byItem.set(line.itemId, {
      itemId: line.itemId,
      itemCode: line.itemCode ?? '',
      itemName: line.itemName ?? '',
      itemSpec: line.itemSpec,
      uom: line.uomId,
      requestedQty,
      pickedQty,
      remainingQty: Math.max(0, requestedQty - pickedQty),
      hasNoStock: false,
    });
  }

  return [...byItem.values()];
};

export interface RequestPlace {
  locationId: number;
  locationCode: string;
  qty: number;
  isHeld: boolean;
}

const assignedPlacesOf = (lines: PickingOrderDetail['lines'], itemId: number): RequestPlace[] => {
  const byPlace = new Map<string, RequestPlace>();

  for (const line of lines) {
    const left = line.plannedQty - line.pickedQty;
    if (line.itemId !== itemId || line.pickable === false || left <= 0) continue;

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

export const requestPlacesOf = (
  { items = [], lines }: PickingOrderDetail,
  { itemId, remainingQty }: Pick<RequestItem, 'itemId' | 'remainingQty'>,
): RequestPlace[] => {
  if (remainingQty === 0) return [];

  const guided = items.find((item) => item.itemId === itemId)?.locations ?? [];

  return guided.length > 0
    ? guided.map((place) => ({ ...place, isHeld: false }))
    : assignedPlacesOf(lines, itemId);
};
