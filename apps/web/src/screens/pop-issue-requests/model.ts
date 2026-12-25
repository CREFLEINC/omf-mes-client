import type { components } from '@omf-mes/api-client';

import type { IssueRequestRow, IssueRequestState } from '../pop-home/issue-requests';
import { isInPeriod, type Period } from '../pop-work-history/period';

export type PickingOrderDetail = components['schemas']['PickingOrderDetailResponse'];

export const REQUEST_STATES = ['ALL', 'OPEN', 'NO_STOCK', 'WAITING', 'PICKING', 'DONE'] as const;
export type RequestStateChoice = 'ALL' | 'OPEN' | 'DONE' | IssueRequestState;

const isInState = (row: IssueRequestRow, state: RequestStateChoice): boolean => {
  if (state === 'ALL') return true;
  if (state === 'DONE') return row.isDone;

  return !row.isDone && (state === 'OPEN' || row.state === state);
};

export interface RequestFilter {
  state: RequestStateChoice;
  due: Period | null;
  q: string;
}

export const filterRequests = (
  rows: readonly IssueRequestRow[],
  { state, due, q }: RequestFilter,
): IssueRequestRow[] => {
  const word = q.trim().toLowerCase();

  return rows.filter(
    (row) =>
      isInState(row, state) &&
      isInPeriod(row.dueDay, due) &&
      (word === '' ||
        [row.itemCode, row.itemName, row.requestNo, ...row.lineCodes, ...row.workOrderNos].some(
          (text) => text !== null && text.toLowerCase().includes(word),
        )),
  );
};

export interface RequestItem {
  itemId: number;
  itemCode: string;
  itemName: string;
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
  key: string;
  locationId: number;
  itemId: number;
  itemCode: string;
  locationCode: string;
  lotNo: string | null;
  plannedQty: number;
  pickedQty: number;
  isHeld: boolean;
}

export const requestPlacesOf = ({ items = [], lines }: PickingOrderDetail): RequestPlace[] => {
  const fromLines = lines
    .filter((line) => line.pickable !== false || line.pickedQty > 0)
    .map((line) => ({
      key: `line-${String(line.pickingLineId)}`,
      itemId: line.itemId,
      itemCode: line.itemCode ?? '',
      locationId: line.locationId,
      locationCode: line.locationCode ?? '',
      lotNo: line.lotNo ?? null,
      plannedQty: line.plannedQty,
      pickedQty: line.pickedQty,
      isHeld: line.held === true,
    }));
  const lineItems = new Set(fromLines.map((place) => place.itemId));
  const fromGuide = items
    .filter((item) => !lineItems.has(item.itemId))
    .flatMap((item) =>
      item.locations.map((location) => ({
        key: `guide-${String(item.itemId)}-${String(location.locationId)}`,
        itemId: item.itemId,
        itemCode: item.itemCode,
        locationId: location.locationId,
        locationCode: location.locationCode,
        lotNo: null,
        plannedQty: location.qty,
        pickedQty: 0,
        isHeld: false,
      })),
    );

  return [...fromLines, ...fromGuide];
};
