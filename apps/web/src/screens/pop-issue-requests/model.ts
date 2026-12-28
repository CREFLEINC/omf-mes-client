import type {
  components,
  PickingItemForward,
  PickingOrderProgress,
  PickingReceiptState,
} from '@omf-mes/api-client';
import { formatQty, roundQty, shortLotNoOf } from '@omf-mes/domain';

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

export const RECEIPT_STATES = [
  'NOT_RECEIVED',
  'OPEN',
  'IN_TRANSIT',
  'PARTIAL',
  'RECEIVED',
] as const satisfies readonly PickingOrderProgress[];

export type RequestDirection = 'INCOMING' | 'OUTGOING' | 'LINE';

export const firstStateOf = (direction: RequestDirection): PickingOrderProgress =>
  direction === 'INCOMING' ? 'NOT_RECEIVED' : 'OPEN';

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
  issuedQty: number | null;
  receivedQty: number | null;
  inTransitQty: number | null;
  inTransitLotNos: string[];
}

const DEFAULT_PACKAGE_UOM = 'BAG';
const BOX_UOM = 'BOX';

const packSizeOf = (qty: number | null | undefined): number | null =>
  typeof qty === 'number' && qty > 0 ? qty : null;

const isWholeMultiple = (qty: number, size: number): boolean =>
  Number.isInteger(roundQty(qty / size));

export const packTextOf = (
  qty: number,
  {
    packageQty,
    packageUomCode,
    boxQty,
    uomCode,
  }: Pick<RequestItem, 'packageQty' | 'packageUomCode' | 'boxQty'> & { uomCode: string },
): string | null => {
  const usesBox = boxQty !== null && (packageQty === null || isWholeMultiple(boxQty, packageQty));
  if (qty <= 0 || (!usesBox && packageQty === null)) return null;

  const boxes = usesBox ? Math.floor(roundQty(qty / boxQty)) : 0;
  const afterBoxes = usesBox ? roundQty(qty - boxes * boxQty) : qty;
  const packs = packageQty === null ? 0 : Math.floor(roundQty(afterBoxes / packageQty));
  const loose = packageQty === null ? afterBoxes : roundQty(afterBoxes - packs * packageQty);

  return [
    { count: boxes, unit: BOX_UOM },
    { count: packs, unit: packageUomCode },
    { count: loose, unit: uomCode },
  ]
    .filter(({ count }) => count > 0)
    .map(({ count, unit }) => `${formatQty(count)} ${unit}`)
    .join(' + ');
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
        issuedQty: null,
        receivedQty: null,
        inTransitQty: null,
        inTransitLotNos: [],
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
      issuedQty: item.issuedQty ?? null,
      receivedQty: item.receivedQty ?? null,
      inTransitQty: item.inTransitQty ?? null,
      inTransitLotNos: (item.inTransitLots ?? []).map(({ lotNo }) => shortLotNoOf(lotNo) ?? lotNo),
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

export const itemReceiptStateOf = (
  { issuedQty, receivedQty, inTransitQty, remainingQty }: RequestItem,
  isDone: boolean,
): PickingReceiptState | null => {
  if (issuedQty === null || issuedQty === 0) return null;

  const hasReceived = (receivedQty ?? 0) > 0;
  if ((inTransitQty ?? 0) > 0) return hasReceived ? 'PARTIAL' : 'IN_TRANSIT';

  return isDone || remainingQty === 0 ? 'RECEIVED' : 'PARTIAL';
};
