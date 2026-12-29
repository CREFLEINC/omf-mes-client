import type {
  ApiError,
  ConflictWarehouse,
  ManagedWarehouse,
  components,
} from '@omf-mes/api-client';

export type ShipmentRequest = components['schemas']['ShipmentRequest'];
export type ShipmentRequestLine = components['schemas']['ShipmentRequestLine'];
export type ShipmentRequestLot = components['schemas']['ShipmentRequestLot'];
export type ShipmentLotPickResult = components['schemas']['ShipmentLotPickResult'];
export type ShipmentLotReplaceResult = components['schemas']['ShipmentLotReplaceResult'];
export type ShipmentLotUnpickResult = components['schemas']['ShipmentLotUnpickResult'];
export type ShipmentLotUnpickRecord = components['schemas']['ShipmentLotUnpickRecord'];
export type UnpickReasonCode = components['schemas']['ShipmentLotUnpick']['reasonCode'];
export type ShipmentCompletionBlocker = components['schemas']['ShipmentCompletionBlocker'];
export type OqcLotStatus = NonNullable<ShipmentRequestLot['oqcLotStatus']>;

export const MANAGEMENT_CODE_MAX = 100;

const remainingOf = (line: ShipmentRequestLine): number => line.allocatedQty - line.pickedQty;

export const hasRemaining = (line: ShipmentRequestLine): boolean => remainingOf(line) > 0;

export const inTerminalScope = (line: ShipmentRequestLine): boolean =>
  line.inTerminalScope !== false;

export const chooseLine = (
  lines: readonly ShipmentRequestLine[],
  itemId: number,
): ShipmentRequestLine | null => {
  const same = lines.filter((line) => line.itemId === itemId && inTerminalScope(line));

  return same.find((line) => remainingOf(line) > 0) ?? same[0] ?? null;
};

export const onlyOutOfScope = (lines: readonly ShipmentRequestLine[], itemId: number): boolean => {
  const same = lines.filter((line) => line.itemId === itemId);

  return same.length > 0 && !same.some(inTerminalScope);
};

export const managedWarehouseFor = (
  lines: readonly ShipmentRequestLine[],
  itemId: number,
  managed: readonly ManagedWarehouse[],
): ManagedWarehouse | null => {
  const elsewhere = lines.filter(
    (line) => line.itemId === itemId && isInManagedWarehouse(line, managed),
  );
  const line = elsewhere.find((each) => remainingOf(each) > 0) ?? elsewhere[0];

  return managed.find((each) => each.warehouseId === line?.warehouse?.warehouseId) ?? null;
};

type Translate = {
  tag: (warehouse: string, plant: string) => string;
  unassigned: string;
};

export const warehouseTagOf = (line: ShipmentRequestLine, words: Translate): string =>
  line.warehouse === null || line.warehouse === undefined
    ? words.unassigned
    : words.tag(line.warehouse.warehouseName, line.warehouse.plantName);

export const isInManagedWarehouse = (
  line: ShipmentRequestLine,
  managed: readonly ManagedWarehouse[],
): boolean =>
  line.outOfScopeReason === 'OTHER_WAREHOUSE' &&
  managed.some((each) => each.warehouseId === line.warehouse?.warehouseId);

export const terminalShareDone = (
  lines: readonly ShipmentRequestLine[],
  managed: readonly ManagedWarehouse[] = [],
): boolean => {
  const mine = lines.filter((line) => inTerminalScope(line) || isInManagedWarehouse(line, managed));

  return (
    mine.length > 0 && mine.length < lines.length && mine.every((line) => remainingOf(line) <= 0)
  );
};

export const allPicked = (lines: readonly ShipmentRequestLine[]): boolean =>
  lines.length > 0 && lines.every(inTerminalScope) && lines.every((line) => remainingOf(line) <= 0);

export interface LineTiles {
  target: number;
  picked: number;
  kind: 'remaining' | 'over';
  value: number;
}

export const lineTiles = (line: ShipmentRequestLine): LineTiles => {
  const left = remainingOf(line);

  return left > 0
    ? { target: line.allocatedQty, picked: line.pickedQty, kind: 'remaining', value: left }
    : { target: line.allocatedQty, picked: line.pickedQty, kind: 'over', value: line.overQty };
};

export const activeLots = (line: ShipmentRequestLine): ShipmentRequestLot[] =>
  line.lots
    .filter((lot) => lot.statusCode !== 'REPLACED')
    .sort((left, right) => right.pickedAt.localeCompare(left.pickedAt));

export const replacedLots = (line: ShipmentRequestLine): ShipmentRequestLot[] =>
  line.lots.filter((lot) => lot.statusCode === 'REPLACED');

export const canReplace = (lot: ShipmentRequestLot): boolean =>
  lot.statusCode === 'PICKED' && lot.oqcLotStatus === 'REJECTED';

export const canUnpick = (lot: ShipmentRequestLot): boolean =>
  lot.statusCode === 'PICKED' && lot.oqcLotStatus !== 'REJECTED';

export const UNPICK_REASONS: readonly UnpickReasonCode[] = [
  'WRONG_SCAN',
  'FIFO_VIOLATION',
  'CUSTOMER_LOT_MISMATCH',
  'OTHER',
];
export const DEFAULT_UNPICK_REASON: UnpickReasonCode = 'WRONG_SCAN';
export const UNPICK_REASON_TEXT_MAX = 200;

export const unpickReasonProblem = (
  code: UnpickReasonCode,
  text: string,
): 'required' | 'tooLong' | null => {
  const trimmed = text.trim();

  if (trimmed.length > UNPICK_REASON_TEXT_MAX) {
    return 'tooLong';
  }

  return code === 'OTHER' && trimmed === '' ? 'required' : null;
};

export const unpickedLotsOf = (line: ShipmentRequestLine): ShipmentLotUnpickRecord[] =>
  line.unpickedLots ?? [];

export interface ReplaceEffect {
  before: number;
  after: number;
  receive: number;
}

export const replaceEffect = (
  line: ShipmentRequestLine,
  lot: ShipmentRequestLot,
): ReplaceEffect => {
  const after = line.pickedQty - lot.pickedQty;

  return { before: line.pickedQty, after, receive: Math.max(0, line.allocatedQty - after) };
};

export type OqcTone = 'success' | 'error' | 'warning' | 'info' | 'idle';

export const oqcTone = (status: OqcLotStatus): OqcTone => {
  switch (status) {
    case 'ACCEPTED':
      return 'success';
    case 'REJECTED':
      return 'error';
    case 'HELD':
      return 'warning';
    case 'NOT_INSPECTED':
      return 'info';
    default:
      return 'idle';
  }
};

export const codeProblem = (text: string): 'tooLong' | null =>
  text.trim().length > MANAGEMENT_CODE_MAX ? 'tooLong' : null;

export type PickRejectionCode =
  | 'LOT_TARGET_REACHED'
  | 'LOT_ALREADY_RESERVED'
  | 'LOT_ALREADY_PICKED'
  | 'NO_LINE_FOR_ITEM'
  | 'LOT_NOT_IN_LINE_WAREHOUSE'
  | 'LINE_WAREHOUSE_UNAVAILABLE'
  | 'LOT_SPLIT_UNCONFIRMED'
  | 'SEMI_FINISHED_LOT';

export type PickRejection =
  | { kind: 'code'; code: PickRejectionCode; warehouses?: ConflictWarehouse[] }
  | { kind: 'server'; message: string }
  | { kind: 'failed' };

const REJECTION_CODES: readonly string[] = [
  'LOT_TARGET_REACHED',
  'LOT_ALREADY_RESERVED',
  'LOT_ALREADY_PICKED',
  'NO_LINE_FOR_ITEM',
  'LOT_NOT_IN_LINE_WAREHOUSE',
  'LINE_WAREHOUSE_UNAVAILABLE',
  'LOT_SPLIT_UNCONFIRMED',
  'SEMI_FINISHED_LOT',
];

export const pickRejectionOf = (error: ApiError): PickRejection => {
  if (error.kind === 'network') {
    return { kind: 'failed' };
  }

  const code = 'code' in error ? error.code : undefined;

  if (code !== undefined && REJECTION_CODES.includes(code)) {
    const warehouses = error.kind === 'conflict' ? error.warehouses : undefined;

    return warehouses === undefined
      ? { kind: 'code', code: code as PickRejectionCode }
      : { kind: 'code', code: code as PickRejectionCode, warehouses };
  }

  if (error.kind === 'validation' || error.kind === 'stateLocked') {
    const message = error.errors[0]?.message;

    return message === undefined || message === ''
      ? { kind: 'failed' }
      : { kind: 'server', message };
  }

  const message = 'message' in error ? error.message : undefined;

  return message === undefined || message === '' ? { kind: 'failed' } : { kind: 'server', message };
};

export const isNotRejected = (error: ApiError): boolean =>
  error.kind !== 'network' && 'code' in error && error.code === 'LOT_NOT_REJECTED';

export const unpickRefusalOf = (error: ApiError): { message: string | null } => {
  if (error.kind === 'network') {
    return { message: null };
  }

  const message = 'message' in error ? error.message : undefined;

  return { message: message === undefined || message === '' ? null : message };
};

export const partiesText = (customer: string, shipTo: string | null): string =>
  shipTo === null || shipTo === customer ? customer : `${customer}, ${shipTo}`;
