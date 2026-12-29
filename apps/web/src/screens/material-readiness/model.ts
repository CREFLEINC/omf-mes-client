import type {
  MaterialReadinessItem,
  MaterialReadinessLine,
  MaterialReadinessWorkOrder,
  MaterialReadinessQuery,
  MaterialReadinessRequestLine,
  ReadinessDueCode,
  ReadinessStatusCode,
} from '@omf-mes/api-client';
import type { ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.materialReadiness;

export type ReadinessView = 'ORDER' | 'ITEM';

export const STATUS_CODES: readonly ReadinessStatusCode[] = ['SHORT', 'INCOMING', 'READY'];

export const STATUS_TONE: Record<ReadinessStatusCode, ChipStatus> = {
  SHORT: 'error',
  INCOMING: 'info',
  READY: 'success',
};

export const PERIOD_DAYS = 6;

export interface ReadinessFilters {
  warehouse: string;
  from: string;
  to: string;
  orderNo: string;
  item: string;
}

export interface ReadinessState {
  plant: string;
  view: ReadinessView;
  filters: ReadinessFilters;
  status: ReadinessStatusCode | null;
  page: number;
  id: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 31;
const ID = /^[1-9]\d*$/;
const ITEM_KEY = /^[1-9]\d*-[1-9]\d*$/;

const readMatch = (value: string | null, pattern: RegExp): string =>
  value !== null && pattern.test(value) ? value : '';

export const addDays = (date: string, days: number): string => {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
};

export const defaultFilters = (today: string): ReadinessFilters => ({
  warehouse: '',
  from: today,
  to: addDays(today, PERIOD_DAYS),
  orderNo: '',
  item: '',
});

export const readState = (params: URLSearchParams, today: string): ReadinessState => {
  const base = defaultFilters(today);
  const view: ReadinessView = params.get('view') === 'item' ? 'ITEM' : 'ORDER';
  const status = params.get('st');
  const page = Number(params.get('page'));
  const from = readMatch(params.get('from'), DATE) || base.from;
  const to = readMatch(params.get('to'), DATE) || addDays(from, PERIOD_DAYS);
  return {
    plant: readMatch(params.get('plant'), ID),
    view,
    filters: {
      warehouse: readMatch(params.get('pw'), ID),
      from,
      to: to < from ? from : to > addDays(from, MAX_DAYS - 1) ? addDays(from, MAX_DAYS - 1) : to,
      orderNo: params.get('no')?.trim() ?? '',
      item: readMatch(params.get('item'), ID),
    },
    status: STATUS_CODES.find((code) => code === status) ?? null,
    page: Number.isInteger(page) && page > 1 ? page : 1,
    id: readMatch(params.get('id'), view === 'ORDER' ? ID : ITEM_KEY),
  };
};

export const toSearchParams = (state: ReadinessState): URLSearchParams => {
  const params = new URLSearchParams();
  if (state.plant !== '') params.set('plant', state.plant);
  if (state.view === 'ITEM') params.set('view', 'item');
  const { warehouse, from, to, orderNo, item } = state.filters;
  if (warehouse !== '') params.set('pw', warehouse);
  params.set('from', from);
  params.set('to', to);
  if (orderNo !== '') params.set('no', orderNo);
  if (item !== '') params.set('item', item);
  if (state.status !== null) params.set('st', state.status);
  if (state.page > 1) params.set('page', String(state.page));
  if (state.id !== '') params.set('id', state.id);
  return params;
};

export const toQuery = (
  plantId: number,
  state: Pick<ReadinessState, 'filters' | 'status' | 'page'>,
  size: number,
): MaterialReadinessQuery => ({
  plantId,
  productionDateFrom: state.filters.from,
  productionDateTo: state.filters.to,
  ...(state.filters.warehouse === ''
    ? {}
    : { productionWarehouseId: Number(state.filters.warehouse) }),
  ...(state.filters.orderNo === '' ? {} : { workOrderNo: state.filters.orderNo }),
  ...(state.filters.item === '' ? {} : { itemId: Number(state.filters.item) }),
  ...(state.status === null ? {} : { statusCode: state.status }),
  page: state.page,
  size,
});

export const lineKey = (
  line: Pick<MaterialReadinessLine, 'productionWarehouseId' | 'itemId'>,
): string => `${String(line.productionWarehouseId)}-${String(line.itemId)}`;

const isLateIncoming = (status: ReadinessStatusCode, due: ReadinessDueCode | null): boolean =>
  status === 'INCOMING' && due === 'OVERDUE';

export const dueStatusText = (status: ReadinessStatusCode, due: ReadinessDueCode | null): string =>
  isLateIncoming(status, due) || (status === 'SHORT' && due !== null && due !== 'LATER')
    ? t.due[due as Exclude<ReadinessDueCode, 'LATER'>]
    : t.status[status];

export const statusTone = (
  status: ReadinessStatusCode,
  due: ReadinessDueCode | null,
): ChipStatus => (isLateIncoming(status, due) ? 'warning' : STATUS_TONE[status]);

export const lineStatusText = (
  line: MaterialReadinessLine,
  due: ReadinessDueCode | null,
): string => {
  if (line.statusCode === 'SHORT') {
    return line.materialWarehouseQty < line.shortageQty
      ? t.lineStatus.noMaterialStock
      : dueStatusText(line.statusCode, due);
  }
  if (line.statusCode === 'INCOMING') {
    return line.pendingIssueQty > 0 ? t.lineStatus.pendingIssue : t.lineStatus.inTransit;
  }
  return t.status.READY;
};

export const itemStatusText = (item: MaterialReadinessItem): string =>
  isLateIncoming(item.statusCode, item.dueCode)
    ? t.due.OVERDUE
    : lineStatusText(item, item.dueCode);

const PRECISION = 1e6;
const exact = (value: number): number => Math.round(value * PRECISION) / PRECISION;

export interface UnitPlan {
  unitName: string;
  qtyPerUnit: number;
  suggested: number;
  max: number;
}

export const unitPlan = (
  line: Pick<MaterialReadinessLine, 'carryUnit' | 'uomCode' | 'materialWarehouseQty'>,
  shortageQty: number,
): UnitPlan => {
  const { carryUnit } = line;
  if (carryUnit === null || carryUnit.qtyPerUnit <= 0) {
    const max = Math.max(line.materialWarehouseQty, 0);
    return {
      unitName: line.uomCode,
      qtyPerUnit: 1,
      suggested: Math.min(shortageQty, max),
      max,
    };
  }
  const max = Math.floor(exact(Math.max(line.materialWarehouseQty, 0) / carryUnit.qtyPerUnit));
  return {
    ...carryUnit,
    suggested: Math.min(Math.ceil(exact(shortageQty / carryUnit.qtyPerUnit)), max),
    max,
  };
};

export const unitQty = (plan: UnitPlan, count: number): number => exact(count * plan.qtyPerUnit);

const toRequestLine = (
  line: MaterialReadinessLine,
  plan: UnitPlan,
  count: number,
  workOrderId: number | null,
): MaterialReadinessRequestLine => ({
  productionWarehouseId: line.productionWarehouseId,
  itemId: line.itemId,
  requestedQty: unitQty(plan, count),
  carryUnitCount: line.carryUnit === null ? null : count,
  workOrderId,
});

export const shortLines = (order: MaterialReadinessWorkOrder): MaterialReadinessLine[] =>
  order.lines.filter((line) => line.shortageQty > 0);

export const orderRequestLines = (
  order: MaterialReadinessWorkOrder,
  counts: Readonly<Record<string, number>>,
): MaterialReadinessRequestLine[] =>
  shortLines(order).flatMap((line) => {
    const plan = unitPlan(line, line.shortageQty);
    const count = counts[lineKey(line)] ?? plan.suggested;
    return count > 0 ? [toRequestLine(line, plan, count, order.workOrderId)] : [];
  });

export const combinedRequestLines = (
  orders: readonly MaterialReadinessWorkOrder[],
): MaterialReadinessRequestLine[] => {
  const only = orders.length === 1 ? orders[0] : undefined;
  if (only !== undefined) return orderRequestLines(only, {});
  const totals = new Map<string, { line: MaterialReadinessLine; shortageQty: number }>();
  for (const line of orders.flatMap(shortLines)) {
    const key = lineKey(line);
    const seen = totals.get(key);
    totals.set(key, {
      line: seen?.line ?? line,
      shortageQty: exact((seen?.shortageQty ?? 0) + line.shortageQty),
    });
  }
  return [...totals.values()].flatMap(({ line, shortageQty }) => {
    const plan = unitPlan(line, shortageQty);
    return plan.suggested > 0 ? [toRequestLine(line, plan, plan.suggested, null)] : [];
  });
};

export const itemRequestLines = (
  items: readonly MaterialReadinessItem[],
): MaterialReadinessRequestLine[] =>
  items.flatMap((item) => {
    if (item.shortageQty <= 0) return [];
    const plan = unitPlan(item, item.shortageQty);
    return plan.suggested > 0 ? [toRequestLine(item, plan, plan.suggested, null)] : [];
  });

export interface RequestPreviewLine {
  key: string;
  itemCode: string;
  itemName: string;
  requestedQty: number;
  returnPendingQty: number;
  uomCode: string;
}

export const requestPreview = (
  lines: readonly MaterialReadinessRequestLine[],
  sources: readonly MaterialReadinessLine[],
): RequestPreviewLine[] => {
  const byKey = new Map(sources.map((source) => [lineKey(source), source]));
  const totals = new Map<string, RequestPreviewLine>();
  for (const line of lines) {
    const key = lineKey(line);
    const source = byKey.get(key);
    const seen = totals.get(key);
    totals.set(key, {
      key,
      itemCode: source?.itemCode ?? '',
      itemName: source?.itemName ?? '',
      uomCode: source?.uomCode ?? '',
      returnPendingQty: source?.returnPendingQty ?? 0,
      requestedQty: exact((seen?.requestedQty ?? 0) + line.requestedQty),
    });
  }
  return [...totals.values()];
};

export const earliestDue = (dates: readonly (string | null)[]): string | null =>
  dates.reduce<string | null>(
    (earliest, date) => (date !== null && (earliest === null || date < earliest) ? date : earliest),
    null,
  );

export const isUrgentOrder = (order: MaterialReadinessWorkOrder): boolean =>
  order.urgent === true && order.statusCode !== 'READY';

export const readyCount = (order: MaterialReadinessWorkOrder): number =>
  order.lines.filter((line) => line.stockQty >= line.requiredQty).length;
