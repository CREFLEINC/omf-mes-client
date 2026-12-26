import type { ApiError, components } from '@omf-mes/api-client';

export type WorkOrder = components['schemas']['WorkOrder'];
export type Requirement = components['schemas']['WorkOrderItemRequirement'];
export type IssuedLot = components['schemas']['IssuedLotRow'];
export type PendingIssue = components['schemas']['PendingIssueRow'];
export type Consumption = components['schemas']['MaterialConsumption'];
export type WorkSession = components['schemas']['WorkSession'];
export type Mold = components['schemas']['Mold'];

const RELEASED = 'RELEASED';
const SERVER_MADE_TYPES: readonly string[] = ['IN_PROCESS_AUTO', 'BACKFLUSH'];

const scaled = (qty: number): number => Number(qty.toFixed(6));

export const isStartedOrder = (order: Pick<WorkOrder, 'statusCode'>): boolean =>
  order.statusCode.trim() !== RELEASED;

export interface OrderGroups {
  started: WorkOrder[];
  notStarted: WorkOrder[];
}

export const splitOrders = (orders: readonly WorkOrder[]): OrderGroups => ({
  started: orders.filter(isStartedOrder),
  notStarted: orders.filter((order) => !isStartedOrder(order)),
});

export const ordersAtEquipment = (orders: readonly WorkOrder[], equipmentId: number): WorkOrder[] =>
  orders.filter((order) => order.plannedEquipmentId === equipmentId);

const isOpenSession = (session: Pick<WorkSession, 'endedAt'>): boolean =>
  session.endedAt === undefined || session.endedAt === '';

export interface OrderSession {
  workSessionId: number | null;
  notStarted: boolean;
  moldConfirmed: boolean;
}

export const sessionOf = (sessions: readonly WorkSession[]): OrderSession => {
  const open = sessions.filter(isOpenSession);

  return {
    workSessionId: open.length === 1 ? (open[0]?.workSessionId ?? null) : null,
    notStarted: open.length === 0,
    moldConfirmed: open.some((session) => session.moldConfirmedAt !== undefined),
  };
};

export const needsMoldScan = (order: {
  plannedMoldId?: number | null;
  previousMoldId?: number | null;
}): boolean => order.plannedMoldId != null && order.previousMoldId !== order.plannedMoldId;

const sameCode = (a: string, b: string): boolean =>
  a.trim().toUpperCase() === b.trim().toUpperCase();

export const isMoldCode = (mold: Pick<Mold, 'moldCode'>, code: string): boolean =>
  sameCode(mold.moldCode, code);

export const moldOfCode = <T extends Pick<Mold, 'moldCode'>>(
  molds: readonly T[],
  code: string,
): T | null => molds.find((mold) => isMoldCode(mold, code)) ?? null;

export const isShotCountExceeded = (mold: Pick<Mold, 'availableShotCount'>): boolean =>
  mold.availableShotCount != null && mold.availableShotCount <= 0;

export interface InputRecord {
  materialConsumptionId: number;
  lotId: number;
  lotNo: string;
  qty: number;
  uomCode: string;
  occurredAt: string;
}

export type NeedState = 'open' | 'waiting' | 'done';

export interface NeedRow {
  itemId: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
  needQty: number | null;
  usedQty: number;
  shortQty: number | null;
  state: NeedState;
  cancellable: InputRecord[];
}

export interface NeedSources {
  requirements: readonly Requirement[];
  issuedLots: readonly IssuedLot[];
  pendingIssues: readonly PendingIssue[];
  consumptions: readonly Consumption[];
}

interface ItemLabel {
  itemCode: string;
  itemName: string;
  uomCode: string;
}

const STATE_ORDER: Record<NeedState, number> = { open: 0, waiting: 1, done: 2 };

export const toNeedRows = ({
  requirements,
  issuedLots,
  pendingIssues,
  consumptions,
}: NeedSources): NeedRow[] => {
  const labels = new Map<number, ItemLabel>();
  const note = (itemId: number, label: ItemLabel): void => {
    if (!labels.has(itemId)) labels.set(itemId, label);
  };
  requirements.forEach(({ itemId, itemCode, itemName, uomCode }) => {
    note(itemId, { itemCode, itemName, uomCode });
  });
  issuedLots.forEach(({ itemId, itemCode, itemName, uomCode }) => {
    note(itemId, { itemCode, itemName, uomCode });
  });
  pendingIssues.forEach(({ itemId, itemCode, itemName, uomCode }) => {
    note(itemId, { itemCode, itemName, uomCode });
  });
  consumptions.forEach(({ itemId, itemCode, itemName, uomCode }) => {
    note(itemId, { itemCode: itemCode ?? '', itemName: itemName ?? '', uomCode: uomCode ?? '' });
  });

  return [...labels]
    .map(([itemId, label]): NeedRow => {
      const inputs = consumptions.filter((one) => one.itemId === itemId);
      const usedQty = scaled(inputs.reduce((sum, one) => sum + one.inputQty, 0));
      const requiredQty = requirements.find((one) => one.itemId === itemId)?.requiredQty ?? null;
      const lots = issuedLots.filter((lot) => lot.itemId === itemId);
      const needQty =
        requiredQty ??
        (lots.length === 0 ? null : scaled(lots.reduce((sum, lot) => sum + lot.remainingQty, 0)));
      const shortQty = needQty === null ? null : Math.max(0, scaled(needQty - usedQty));
      const isWaiting = pendingIssues.some(
        (issue) => issue.itemId === itemId && issue.remainingQty > 0,
      );
      const hasLotToInput = lots.some((lot) => {
        const lotUsed = inputs
          .filter((one) => one.lotId === lot.lotId)
          .reduce((sum, one) => sum + one.inputQty, 0);

        return scaled(lot.remainingQty - lotUsed) > 0;
      });

      return {
        itemId,
        ...label,
        needQty,
        usedQty,
        shortQty,
        state: shortQty === 0 ? 'done' : isWaiting && !hasLotToInput ? 'waiting' : 'open',
        cancellable: inputs
          .filter((one) => !SERVER_MADE_TYPES.includes(one.consumptionTypeCode))
          .map((one) => ({
            materialConsumptionId: one.materialConsumptionId,
            lotId: one.lotId,
            lotNo: one.lotNo ?? '',
            qty: one.inputQty,
            uomCode: one.uomCode ?? label.uomCode,
            occurredAt: one.occurredAt,
          }))
          .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)),
      };
    })
    .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state]);
};

export const usedOnLot = (consumptions: readonly Consumption[], lotId: number): number =>
  scaled(
    consumptions.filter((one) => one.lotId === lotId).reduce((sum, one) => sum + one.inputQty, 0),
  );

export type InputQty = { kind: 'qty'; qty: number } | { kind: 'used' } | { kind: 'unknown' };

export const inputQtyOf = (remainingQty: number | null, usedQty: number): InputQty => {
  if (remainingQty === null) return { kind: 'unknown' };
  const left = scaled(remainingQty - usedQty);

  return left > 0 ? { kind: 'qty', qty: left } : { kind: 'used' };
};

const MATERIAL_LOT = 'MATERIAL';

export const scannedQtyOf = (
  lot: { lotTypeCode: string; wipRemainingQty?: number | null },
  checkedQty: number | undefined,
  usedQty: number,
): InputQty =>
  lot.lotTypeCode === MATERIAL_LOT
    ? inputQtyOf(checkedQty ?? null, usedQty)
    : inputQtyOf(checkedQty ?? lot.wipRemainingQty ?? null, 0);

export const parseQty = (text: string): number | null => {
  const trimmed = text.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const qty = Number(trimmed);

  return qty > 0 ? qty : null;
};

export const toOffsetDateTime = (when: Date): string => {
  const pad = (value: number, size = 2): string => String(value).padStart(size, '0');
  const offset = -when.getTimezoneOffset();
  const sign = offset < 0 ? '-' : '+';
  const hours = Math.floor(Math.abs(offset) / 60);
  const minutes = Math.abs(offset) % 60;

  return (
    `${String(when.getFullYear())}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}` +
    `T${pad(when.getHours())}:${pad(when.getMinutes())}:${pad(when.getSeconds())}` +
    `.${pad(when.getMilliseconds(), 3)}${sign}${pad(hours)}:${pad(minutes)}`
  );
};

export const refusalOf = (error: ApiError): string | null => {
  const told =
    error.kind === 'network'
      ? undefined
      : error.kind === 'stateLocked' || error.kind === 'validation'
        ? error.errors[0]?.message
        : error.message;
  const text = told?.trim() ?? '';

  return text === '' ? null : text;
};
