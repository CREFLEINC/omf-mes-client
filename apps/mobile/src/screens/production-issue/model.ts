import type { ApiError, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { locationNameOrCode } from '../../patterns/location-label';
import type { LocationNameOf } from '../../patterns/locations';
import { toPlantParts } from '../../patterns/plant-time';
import { ApiRequestError } from '../../patterns/request';

export type PickingOrder = components['schemas']['PickingOrder'] & { additional?: boolean };
export type PickingLine = components['schemas']['PickingLine'];
export type OrderDetail = components['schemas']['PickingOrderDetailResponse'];
export type PickLotBody = components['schemas']['PickingLotPick'];
export type CompletionBody = components['schemas']['PickingCompletion'];
export type PickLotResponse = components['schemas']['PickingLotPickResponse'];
export type WholeLotItem = components['schemas']['PickingItem'];
export type ItemLocation = components['schemas']['PickingItemLocation'];
export type Completion = components['schemas']['PickingCompletionRecord'];
export type Preview = components['schemas']['PickingCompletionPreview'];
export type PreviewLot = components['schemas']['PickingCompletionLot'];
export type Blocker = components['schemas']['PickingCompletionBlocker'];
export type ShortagePlace = components['schemas']['StockShortagePlace'];
export type CompletionResult = components['schemas']['PickingCompletionResult'];

const t = messages.productionIssue;

export const OPEN_ORDER_STATUS = 'REGISTERED';
export const MATERIAL_ISSUE_REQUEST = 'MATERIAL_ISSUE_REQUEST';
export const PRODUCTION_WAREHOUSE = 'PRODUCTION';

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });

export const qtyText = (qty: number, uomCode?: string): string =>
  uomCode === undefined || uomCode === ''
    ? numberFormat.format(qty)
    : `${numberFormat.format(qty)} ${uomCode}`;

export interface ItemRow {
  itemId: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
  requested: number;
  picked: number;
  remaining: number;
  planned: number;
  excess: number;
  minimumMove: number;
  moveLeft: number;
  fullyPicked: boolean;
  noLotLeft: boolean;
  locations: ItemLocation[];
}

export const itemRowsOf = (items: readonly WholeLotItem[]): ItemRow[] =>
  items.map((each) => {
    const locations = each.fullyPicked ? [] : each.locations;
    const moveLeft = locations.reduce((sum, location) => sum + location.qty, 0);
    return {
      itemId: each.itemId,
      itemCode: each.itemCode,
      itemName: each.itemName,
      uomCode: each.uomCode,
      requested: each.requestedQty,
      picked: each.pickedQty,
      remaining: Math.max(0, each.remainingQty),
      planned: each.plannedIssueQty,
      excess: each.excessQty,
      minimumMove: each.pickedQty + moveLeft,
      moveLeft,
      fullyPicked: each.fullyPicked,
      noLotLeft: each.noLotLeft,
      locations,
    };
  });

export const nextLocationOf = (
  items: readonly WholeLotItem[],
  itemId: number,
): ItemLocation | undefined => items.find((each) => each.itemId === itemId)?.locations[0];

export interface LotRow {
  lotId: number;
  lotNo: string;
  itemId: number;
  locations: string;
  qty: number;
}

const joinByLot = (
  lines: readonly PickingLine[],
  qtyOf: (line: PickingLine) => number,
  nameOf: LocationNameOf,
): LotRow[] => {
  const rows = new Map<number, LotRow>();

  for (const each of lines) {
    const found = rows.get(each.lotId);
    const location = nameOf({
      locationId: each.locationId,
      locationCode: each.locationCode ?? String(each.locationId),
    });

    if (found === undefined) {
      rows.set(each.lotId, {
        lotId: each.lotId,
        lotNo: each.lotNo ?? String(each.lotId),
        itemId: each.itemId,
        locations: location,
        qty: qtyOf(each),
      });
      continue;
    }

    found.qty += qtyOf(each);
    if (!found.locations.split(' · ').includes(location)) {
      found.locations = `${found.locations} · ${location}`;
    }
  }

  return [...rows.values()];
};

export const pickedLotsOf = (
  lines: readonly PickingLine[],
  nameOf: LocationNameOf = locationNameOrCode,
): LotRow[] =>
  joinByLot(
    [...lines].filter((each) => each.pickedQty > 0).sort((a, b) => a.lineNo - b.lineNo),
    (each) => each.pickedQty,
    nameOf,
  );

export const pickedItemCountOf = (items: readonly WholeLotItem[]): number =>
  items.filter((each) => each.fullyPicked && !each.noLotLeft).length;

export type CompleteState = 'unpicked' | 'allPicked' | 'partial';

export const completeStateOf = (
  lines: readonly PickingLine[],
  items: readonly WholeLotItem[],
): CompleteState => {
  if (!lines.some((each) => each.pickedQty > 0)) return 'unpicked';
  return items.every((each) => each.fullyPicked) ? 'allPicked' : 'partial';
};

export class WholeLotRequestError extends ApiRequestError {
  readonly status: number;
  readonly body: unknown;

  constructor(apiError: ApiError, status: number, body: unknown) {
    super(apiError);
    this.name = 'WholeLotRequestError';
    this.status = status;
    this.body = body;
  }
}

export interface WholeLotMeta {
  requestNo?: string;
  reasonCode?: string;
  /** NOT_IN_WAREHOUSE 의 실제 이유(서버 #1725) — ISSUED · OTHER_WAREHOUSE · NO_STOCK. */
  whereCode?: string;
  goodsIssueNo?: string;
  warehouseCode?: string;
  warehouseName?: string;
  completedAt?: string;
  completedByName?: string;
  shortagePlaces?: ShortagePlace[];
}

export type WholeLotFailure =
  | { kind: 'network' }
  | {
      kind: 'rejected';
      status: number;
      code?: string;
      message?: string;
      blockers: Blocker[];
      preview?: Preview;
      meta: WholeLotMeta;
    };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const stringOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

const isPreview = (value: unknown): value is Preview =>
  isRecord(value) &&
  (value.mode === 'UNPICKED' || value.mode === 'PICKED') &&
  Array.isArray(value.lots) &&
  Array.isArray(value.items) &&
  typeof value.token === 'string';

const isBlocker = (value: unknown): value is Blocker =>
  isRecord(value) && (value.code === 'PICKING_INCOMPLETE' || value.code === 'LOT_HELD');

const isShortagePlace = (value: unknown): value is ShortagePlace =>
  isRecord(value) &&
  typeof value.locationId === 'number' &&
  typeof value.locationCode === 'string' &&
  typeof value.shortageQty === 'number';

const metaOf = (value: unknown): WholeLotMeta => {
  if (!isRecord(value)) return {};
  const meta: WholeLotMeta = {};
  const requestNo = stringOf(value.issueRequestNo) ?? stringOf(value.pickingOrderNo);
  const reasonCode = stringOf(value.reasonCode);
  const completedAt = stringOf(value.completedAt);
  const completedByName = stringOf(value.completedByName);
  if (requestNo !== undefined) meta.requestNo = requestNo;
  if (reasonCode !== undefined) meta.reasonCode = reasonCode;
  if (completedAt !== undefined) meta.completedAt = completedAt;
  if (completedByName !== undefined) meta.completedByName = completedByName;
  for (const key of ['whereCode', 'goodsIssueNo', 'warehouseCode', 'warehouseName'] as const) {
    const text = stringOf(value[key]);
    if (text !== undefined) meta[key] = text;
  }
  if (reasonCode === 'SHORTAGE_RECORDED' && Array.isArray(value.locations)) {
    meta.shortagePlaces = value.locations.filter(isShortagePlace);
  }
  return meta;
};

export const wholeLotFailureOf = (error: unknown): WholeLotFailure => {
  if (error instanceof ApiRequestError && error.apiError.kind === 'network')
    return { kind: 'network' };
  if (!(error instanceof WholeLotRequestError)) {
    const status =
      error instanceof ApiRequestError && error.apiError.kind !== 'network'
        ? (error.apiError.status ?? 0)
        : 0;
    return { kind: 'rejected', status, blockers: [], meta: {} };
  }

  const body = isRecord(error.body) ? error.body : {};
  const first = Array.isArray(body.errors) && isRecord(body.errors[0]) ? body.errors[0] : {};
  const code = stringOf(body.code) ?? stringOf(first.code);
  const message = stringOf(body.message) ?? stringOf(first.message);
  const blockers = Array.isArray(body.blockers) ? body.blockers.filter(isBlocker) : [];

  return {
    kind: 'rejected',
    status: error.status,
    ...(code === undefined ? {} : { code }),
    ...(message === undefined ? {} : { message }),
    blockers,
    ...(isPreview(body.preview) ? { preview: body.preview } : {}),
    meta: { ...metaOf(first.meta), ...metaOf(body.meta) },
  };
};

export const notPickableReasonOf = (code: string): string =>
  (t.notPickableReasons as Record<string, string>)[code] ?? code;

const notInWarehouseText = (meta: WholeLotMeta): string => {
  if (meta.whereCode === 'ISSUED') {
    const docNo = meta.requestNo ?? meta.goodsIssueNo;
    return docNo === undefined ? t.reject.alreadyIssuedPlain : t.reject.alreadyIssued(docNo);
  }
  if (meta.whereCode === 'OTHER_WAREHOUSE' && meta.warehouseCode !== undefined) {
    return t.reject.inOtherWarehouse(
      meta.warehouseName === undefined
        ? meta.warehouseCode
        : `${meta.warehouseName} (${meta.warehouseCode})`,
    );
  }
  return t.reject.notInWarehouse;
};

export const pickRejectionText = (failure: WholeLotFailure): string => {
  if (failure.kind === 'network') return t.order.offlineTitle;

  switch (failure.code) {
    case 'ITEM_NOT_REQUIRED':
      return t.reject.itemNotRequired;
    case 'NO_REMAINING_NEED':
      return t.reject.noRemainingNeed;
    case 'NOT_IN_WAREHOUSE':
      return notInWarehouseText(failure.meta);
    case 'LOT_NOT_PICKABLE':
      return failure.meta.reasonCode === undefined
        ? t.reject.lotNotPickable
        : t.reject.lotNotPickableWhy(notPickableReasonOf(failure.meta.reasonCode));
    case 'LOT_PICKED_ELSEWHERE':
      return failure.meta.requestNo === undefined
        ? t.reject.lotPickedElsewhere
        : t.reject.lotPickedElsewhereAt(failure.meta.requestNo);
    case 'STATE_LOCKED':
      return t.reject.stateLocked;
    default:
      if (failure.status === 400 || failure.status === 404) {
        return failure.message ?? t.reject.lotNotFound;
      }
      return failure.message ?? t.reject.failed;
  }
};

export type CompletionFailure =
  | { kind: 'offline' }
  | { kind: 'changed'; preview: Preview }
  | { kind: 'incomplete'; blockers: Blocker[] }
  | { kind: 'held'; blockers: Blocker[] }
  | { kind: 'already'; completedByName?: string; completedAt?: string }
  | { kind: 'confirmRequired' }
  | { kind: 'locked'; message?: string }
  | { kind: 'other'; message?: string };

export const completionFailureOf = (failure: WholeLotFailure): CompletionFailure => {
  if (failure.kind === 'network') return { kind: 'offline' };

  switch (failure.code) {
    case 'COMPLETION_CHANGED':
      return failure.preview === undefined
        ? { kind: 'other' }
        : { kind: 'changed', preview: failure.preview };
    case 'PICKING_INCOMPLETE':
      return { kind: 'incomplete', blockers: failure.blockers };
    case 'LOT_HELD':
      return { kind: 'held', blockers: failure.blockers };
    case 'ALREADY_COMPLETED':
      return {
        kind: 'already',
        ...(failure.meta.completedByName === undefined
          ? {}
          : { completedByName: failure.meta.completedByName }),
        ...(failure.meta.completedAt === undefined
          ? {}
          : { completedAt: failure.meta.completedAt }),
      };
    case 'UNPICKED_CONFIRM_REQUIRED':
      return { kind: 'confirmRequired' };
    case 'STATE_LOCKED':
      return failure.message === undefined
        ? { kind: 'locked' }
        : { kind: 'locked', message: failure.message };
    default:
      return failure.message === undefined
        ? { kind: 'other' }
        : { kind: 'other', message: failure.message };
  }
};

export interface PreviewGroup {
  itemId: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
  lots: PreviewLot[];
  requested: number;
  issued: number;
  excess: number;
  shortage: number;
}

export const previewGroupsOf = (
  preview: Preview,
  items: readonly WholeLotItem[] = [],
): PreviewGroup[] => {
  const groups = new Map<number, PreviewGroup>();
  const totals = new Map(preview.items.map((each) => [each.itemId, each]));
  const summaryOf = new Map(items.map((each) => [each.itemId, each]));
  const groupOf = (itemId: number, seed?: PreviewLot): PreviewGroup => {
    const found = groups.get(itemId);
    if (found !== undefined) return found;
    const total = totals.get(itemId);
    const summary = summaryOf.get(itemId);
    const made: PreviewGroup = {
      itemId,
      itemCode: seed?.itemCode ?? summary?.itemCode ?? String(itemId),
      itemName: seed?.itemName ?? summary?.itemName ?? '',
      uomCode: seed?.uomCode ?? summary?.uomCode ?? '',
      lots: [],
      requested: total?.requestedQty ?? 0,
      issued: total?.issueQty ?? 0,
      excess: total?.excessQty ?? 0,
      shortage: total?.shortageQty ?? 0,
    };
    groups.set(itemId, made);
    return made;
  };

  for (const lot of preview.lots) groupOf(lot.itemId, lot).lots.push(lot);
  for (const each of preview.items) groupOf(each.itemId);

  return [...groups.values()];
};

export const droppedLotsOf = (before: Preview, after: Preview): string[] => {
  const now = new Set(after.lots.map((each) => each.lotNo));
  return [...new Set(before.lots.map((each) => each.lotNo))].filter((lotNo) => !now.has(lotNo));
};

export interface DeviceWarehouse {
  warehouseId: number;
  warehouseName: string;
}

export interface WarehouseFacts {
  name: string;
  typeCode: string;
}

export type ListScope =
  | { kind: 'loading' }
  | { kind: 'all' }
  | { kind: 'device'; warehouseId: number; warehouseName: string }
  | { kind: 'notProduction'; warehouseName: string };

export const listScopeOf = (
  device: DeviceWarehouse | null | undefined,
  factsOf: (warehouseId: number) => WarehouseFacts | undefined,
): ListScope => {
  if (device === undefined) return { kind: 'loading' };
  if (device === null) return { kind: 'all' };
  const facts = factsOf(device.warehouseId);
  if (facts !== undefined && facts.typeCode !== PRODUCTION_WAREHOUSE)
    return { kind: 'notProduction', warehouseName: device.warehouseName };
  return { kind: 'device', warehouseId: device.warehouseId, warehouseName: device.warehouseName };
};

export interface WarehouseGroup {
  warehouseId: number;
  warehouseName: string;
  orders: PickingOrder[];
}

export const groupOrdersByWarehouse = (
  orders: readonly PickingOrder[],
  nameOf: (warehouseId: number) => string | undefined,
): WarehouseGroup[] => {
  const groups = new Map<number, WarehouseGroup>();
  for (const each of orders) {
    const found = groups.get(each.warehouseId);
    if (found === undefined) {
      groups.set(each.warehouseId, {
        warehouseId: each.warehouseId,
        warehouseName: nameOf(each.warehouseId) ?? String(each.warehouseId),
        orders: [each],
      });
    } else {
      found.orders.push(each);
    }
  }
  return [...groups.values()].map((group) => {
    const byIssueDate = [...group.orders].sort(byIssueWorkDate);
    return {
      ...group,
      orders: [
        ...byIssueDate.filter((each) => each.stockAvailable),
        ...byIssueDate.filter((each) => !each.stockAvailable),
      ],
    };
  });
};

const byIssueWorkDate = (a: PickingOrder, b: PickingOrder): number => {
  if (a.issueWorkDate === b.issueWorkDate) return 0;
  if (a.issueWorkDate === null) return 1;
  if (b.issueWorkDate === null) return -1;
  return a.issueWorkDate < b.issueWorkDate ? -1 : 1;
};

export type PlannedShift = NonNullable<PickingOrder['plannedShift']>;

export interface PlanGroup {
  key: string;
  day: string | null;
  shift: PlannedShift | null;
  orders: PickingOrder[];
}

const planDayOf = (order: PickingOrder): string | null =>
  order.planDate ?? toPlantParts(order.plannedStartAt)?.date ?? null;

const nullsLast = (a: string | null | undefined, b: string | null | undefined): number => {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  return a < b ? -1 : 1;
};

const byPlannedStart = (a: PickingOrder, b: PickingOrder): number =>
  nullsLast(a.plannedStartAt, b.plannedStartAt) ||
  nullsLast(a.workOrderNo, b.workOrderNo) ||
  a.pickingOrderId - b.pickingOrderId;

const byPlanGroup = (a: PlanGroup, b: PlanGroup): number =>
  nullsLast(a.day, b.day) || nullsLast(a.shift?.startTime, b.shift?.startTime);

export const groupOrdersByPlan = (orders: readonly PickingOrder[]): PlanGroup[] => {
  const groups = new Map<string, PlanGroup>();
  for (const order of [...orders].sort(byPlannedStart)) {
    const day = planDayOf(order);
    const shift = order.plannedShift;
    const key = `${day ?? ''}|${shift === null ? '' : String(shift.shiftId)}`;
    const found = groups.get(key);
    if (found === undefined) groups.set(key, { key, day, shift, orders: [order] });
    else found.orders.push(order);
  }
  return [...groups.values()].sort(byPlanGroup);
};

const hourMinute = (time: string): string => time.slice(0, 5);

export const planHeadOf = (
  group: Pick<PlanGroup, 'day' | 'shift'>,
): { title: string; span: string | null } => {
  const l = messages.productionIssue.list;
  if (group.day === null) return { title: l.noPlan, span: null };
  const weekday = l.weekdays[new Date(`${group.day}T00:00:00Z`).getUTCDay()] ?? '';
  const day = l.planDay(group.day.slice(5), weekday);
  const { shift } = group;
  return shift === null
    ? { title: day, span: null }
    : {
        title: `${day} ${shift.shiftName}`,
        span: l.shiftSpan(hourMinute(shift.startTime), hourMinute(shift.endTime)),
      };
};

export const isBlockedOffline = (online: boolean, lastSendLost: boolean): boolean =>
  !online || lastSendLost;
