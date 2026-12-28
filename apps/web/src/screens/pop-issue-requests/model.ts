import type {
  components,
  PickingItemForward,
  PickingItemPacks,
  PickingOrderProgress,
} from '@omf-mes/api-client';
import { formatQty } from '@omf-mes/domain';
import { messages } from '@omf-mes/i18n';

export type PickingOrderDetail = Omit<
  components['schemas']['PickingOrderDetailResponse'],
  'items'
> & { items?: PickingItemForward[] };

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
  packageQty: number | null;
  packageUomCode: string;
  boxQty: number | null;
  pickPacks: PickingItemPacks | null;
}

const t = messages.popIssueRequests.items;

const DEFAULT_PACKAGE_UOM = 'BAG';
const BOX_UOM = 'BOX';

const packSizeOf = (qty: number | null | undefined): number | null =>
  typeof qty === 'number' && qty > 0 ? qty : null;

export const packTextOf = (
  { pickPacks, packageUomCode }: Pick<RequestItem, 'pickPacks' | 'packageUomCode'>,
  uomCode: string,
): string | null => {
  if (pickPacks === null) return null;

  const { boxCount, remnantBoxCount, packageCount, looseQty } = pickPacks;
  const boxText = `${formatQty(boxCount)} ${BOX_UOM}`;
  const parts = [
    boxCount > 0 && (remnantBoxCount > 0 ? t.remnantBoxes(boxText, remnantBoxCount) : boxText),
    packageCount > 0 && `${formatQty(packageCount)} ${packageUomCode}`,
    looseQty > 0 && `${formatQty(looseQty)} ${uomCode}`,
  ].filter((part) => part !== false);

  return parts.length === 0 ? null : parts.join(' + ');
};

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
        packageQty: null,
        packageUomCode: DEFAULT_PACKAGE_UOM,
        boxQty: null,
        pickPacks: null,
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
      packageQty: packSizeOf(item.packageQty),
      packageUomCode: item.packageUomCode ?? DEFAULT_PACKAGE_UOM,
      boxQty: packSizeOf(item.boxQty),
      pickPacks: remainingQty === 0 ? null : (item.pickPacks ?? null),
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
