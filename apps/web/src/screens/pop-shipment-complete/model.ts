import type { ApiError, components } from '@omf-mes/api-client';

import { formatQty } from '../../patterns/package-qty';

export type Completion = components['schemas']['ShipmentRequestCompletion'];
export type CompletionResult = components['schemas']['ShipmentCompletionResult'];
export type CompletionBlocker = components['schemas']['ShipmentCompletionBlocker'];
export type ShipmentRequestRow = components['schemas']['ShipmentRequest'];
export type CompletionLot = Completion['lots'][number];
export type CompletionLine = Completion['lines'][number];
export type OqcLotStatus = NonNullable<CompletionLot['oqcLotStatus']>;

export type BlockerCode = Exclude<CompletionBlocker['code'], 'ALREADY_COMPLETED'>;

export const BLOCKER_ORDER: readonly BlockerCode[] = [
  'PICKING_SHORT',
  'NOT_INSPECTED',
  'REJECTED',
  'HELD',
  'LOT_ON_HOLD',
  'SALES_ORDER_LINE_CANCELLED',
];

export interface BlockerGroup {
  code: BlockerCode;
  lineNos: number[];
  lotNos: string[];
}

export const groupBlockers = (blockers: readonly CompletionBlocker[]): BlockerGroup[] =>
  BLOCKER_ORDER.flatMap((code) => {
    const matched = blockers.filter((blocker) => blocker.code === code);
    if (matched.length === 0) return [];

    return [
      {
        code,
        lineNos: [
          ...new Set(matched.flatMap(({ lineNo }) => (lineNo === undefined ? [] : [lineNo]))),
        ],
        lotNos: [...new Set(matched.flatMap(({ lotNo }) => (lotNo === undefined ? [] : [lotNo])))],
      },
    ];
  });

export const isAlreadyCompleted = (completion: Completion): boolean =>
  completion.completedShipment !== null ||
  completion.blockers.some((blocker) => blocker.code === 'ALREADY_COMPLETED');

export const isCompletable = (completion: Completion): boolean =>
  !isAlreadyCompleted(completion) && completion.blockers.length === 0;

export const blockedTargetsOf = (
  completion: Completion,
): { lotNos: Set<string>; lineNos: Set<number> } => ({
  lotNos: new Set(completion.blockers.flatMap(({ lotNo }) => (lotNo === undefined ? [] : [lotNo]))),
  lineNos: new Set(
    completion.blockers.flatMap(({ lineNo }) => (lineNo === undefined ? [] : [lineNo])),
  ),
});

export const uomOf = (completion: Completion): string => {
  const codes = [
    ...new Set(completion.lines.map((line) => line.uomCode).filter((code) => code !== '')),
  ];
  return codes.length === 1 ? (codes[0] ?? '') : '';
};

export const qtyWithUom = (qty: number, uom: string): string =>
  uom === '' ? formatQty(qty) : `${formatQty(qty)} ${uom}`;

export const SHIPMENT_REQUEST_CODE_PREFIX = 'SHPREQ:';
export const directCodeOf = (raw: string): string => {
  const value = raw.trim();
  return value.toUpperCase().startsWith(SHIPMENT_REQUEST_CODE_PREFIX)
    ? `${SHIPMENT_REQUEST_CODE_PREFIX}${value.slice(SHIPMENT_REQUEST_CODE_PREFIX.length)}`
    : `${SHIPMENT_REQUEST_CODE_PREFIX}${value}`;
};

const REQUEST_NO = /^SR-\d{6,8}-\d+$/iu;

export const scannedCodeOf = (raw: string): string | null => {
  const value = raw.trim();

  return value.toUpperCase().startsWith(SHIPMENT_REQUEST_CODE_PREFIX) || REQUEST_NO.test(value)
    ? directCodeOf(value)
    : null;
};

export const blockersOfConflict = (error: ApiError): CompletionBlocker[] | null => {
  if (error.kind !== 'conflict' || error.blockers === undefined) return null;
  const known: readonly string[] = [...BLOCKER_ORDER, 'ALREADY_COMPLETED'];
  return error.blockers.flatMap((blocker) =>
    known.includes(blocker.code) ? [blocker as CompletionBlocker] : [],
  );
};

export interface CompletionTotals {
  qty: number;
  over: number;
  lineCount: number;
  lotCount: number;
}

export const totalsOf = (completion: Completion): CompletionTotals => ({
  qty: completion.lines.reduce((sum, line) => sum + line.pickedQty, 0),
  over: completion.lines.reduce((sum, line) => sum + Math.max(line.overQty, 0), 0),
  lineCount: completion.lines.length,
  lotCount: completion.lots.length,
});

export const overText = (overQty: number, uom = ''): string =>
  overQty > 0 ? `+${qtyWithUom(overQty, uom)}` : qtyWithUom(0, uom);

export type ChipTone = 'idle' | 'info' | 'success' | 'warning' | 'error';

export const OQC_TONE: Record<OqcLotStatus, ChipTone> = {
  ACCEPTED: 'success',
  REJECTED: 'error',
  HELD: 'warning',
  NOT_INSPECTED: 'warning',
  NOT_REQUIRED: 'idle',
  SKIPPED: 'idle',
};

export const serverMessageOf = (error: ApiError): string | null => {
  switch (error.kind) {
    case 'validation':
    case 'stateLocked':
      return error.errors.find((item) => item.message.trim() !== '')?.message ?? null;
    case 'conflict':
    case 'http':
      return error.message === undefined || error.message.trim() === '' ? null : error.message;
    case 'network':
      return null;
  }
};

const codesOf = (error: ApiError): string[] => {
  switch (error.kind) {
    case 'validation':
    case 'stateLocked':
      return error.errors.map((item) => item.code);
    case 'conflict':
    case 'http':
      return error.code === undefined ? [] : [error.code];
    case 'network':
      return [];
  }
};

export type LookupFailure = 'notCode' | 'notFound' | 'otherBusinessUnit' | 'failed';

export const lookupFailureOf = (error: ApiError): LookupFailure => {
  const codes = codesOf(error);
  if (codes.includes('NOT_SHIPMENT_REQUEST_CODE')) return 'notCode';
  if (codes.includes('SHIPMENT_REQUEST_NOT_FOUND')) return 'notFound';
  if (codes.includes('BUSINESS_UNIT_MISMATCH')) return 'otherBusinessUnit';
  return 'failed';
};

export type CompleteFailure = 'alreadyCompleted' | 'blocked' | 'changed' | 'network' | 'other';

export const completeFailureOf = (error: ApiError): CompleteFailure => {
  if (error.kind === 'network') return 'network';
  const codes = codesOf(error);
  if (codes.includes('ALREADY_COMPLETED')) return 'alreadyCompleted';
  if (codes.includes('COMPLETION_BLOCKED')) return 'blocked';
  if (codes.includes('VERSION_CONFLICT') || codes.includes('INVALID_STATE')) return 'changed';
  return 'other';
};

export const SEARCH_LOOKBACK_DAYS = 30;
export const SEARCH_PAGE_SIZE = 20;

export const minusDays = (date: string, days: number): string => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const value = new Date(Date.UTC(year, month - 1, day - days));

  return value.toISOString().slice(0, 10);
};

export interface SearchCriteria {
  q: string;
  readyOnly: boolean;
  page: number;
  size?: number;
}

export const searchQueryOf = (criteria: SearchCriteria, today: string) => ({
  shipDateFrom: minusDays(today, SEARCH_LOOKBACK_DAYS),
  ...(criteria.q.trim() === '' ? {} : { q: criteria.q.trim() }),
  ...(criteria.readyOnly ? { completionReadyOnly: true } : { shippableRemainderOnly: true }),
  sort: 'requestedShipDate' as const,
  page: criteria.page,
  size: criteria.size ?? SEARCH_PAGE_SIZE,
});

export interface SearchRowView {
  shipmentRequestId: number;
  shipmentRequestNo: string;
  code: string;
  customerId: number;
  customerName: string;
  requestedShipDate: string;
  ready: boolean;
  blockedCount: number;
  noPickedLot: boolean;
  blockerSummary: { code: BlockerCode; count: number }[];
  firstItem: { code: string; name: string; spec?: string | null } | null;
  moreItems: number;
  lineCount: number;
  lotCount: number;
  picked: number;
  target: number;
  uom: string;
}

export const toSearchRow = (row: ShipmentRequestRow): SearchRowView => {
  const lines = row.lines ?? [];
  const blockerSummary = BLOCKER_ORDER.flatMap((code) => {
    const count = row.blockerSummary[code] ?? 0;
    return count > 0 ? [{ code, count }] : [];
  });

  const items = [...new Map(lines.map((line) => [line.itemId, line])).values()];
  const first = items[0];

  return {
    shipmentRequestId: row.shipmentRequestId,
    shipmentRequestNo: row.shipmentRequestNo,
    code: row.code,
    firstItem:
      first === undefined
        ? null
        : { code: first.itemCode, name: first.itemName, spec: first.itemSpec },
    moreItems: Math.max(items.length - 1, 0),
    customerId: row.customerId,
    customerName: row.customer?.partnerName ?? '',
    requestedShipDate: row.requestedShipDate,
    ready: row.completionBlockers.length === 0,
    blockedCount: blockerSummary.reduce((sum, entry) => sum + entry.count, 0),
    noPickedLot: row.completionBlockers.some(
      (blocker) => blocker.code === 'PICKING_SHORT' && blocker.lineNo === undefined,
    ),
    blockerSummary,
    lineCount: lines.length,
    lotCount: lines.reduce(
      (sum, line) => sum + line.lots.filter((lot) => lot.statusCode !== 'REPLACED').length,
      0,
    ),
    picked: lines.reduce((sum, line) => sum + line.pickedQty, 0),
    target: lines.reduce((sum, line) => sum + line.allocatedQty, 0),
    uom: (() => {
      const codes = [...new Set(lines.map((line) => line.uomCode ?? '').filter((c) => c !== ''))];
      return codes.length === 1 ? (codes[0] ?? '') : '';
    })(),
  };
};

export const orderSearchRows = (rows: readonly SearchRowView[]): SearchRowView[] => [
  ...rows.filter((row) => row.ready),
  ...rows.filter((row) => !row.ready),
];

export const splitLotsOf = (completion: Completion): string[] =>
  completion.lots
    .filter((lot) => new Set(lot.portions.map((portion) => portion.warehouseId)).size > 1)
    .map((lot) => lot.lotNo);
