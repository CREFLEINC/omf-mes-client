import {
  createIdempotencyKey,
  type ApiError,
  type InboundLotFinalizeBlockerCode,
} from '@omf-mes/api-client';

import type { useApiClient } from '../../patterns/api-context';
import {
  ApiRequestError,
  runRequest,
  toApiError,
  type ApiCallResult,
} from '../../patterns/request';
import type {
  CustomsMissing,
  ErrorDetails,
  FinalizeBlocker,
  WorkRecordDetail,
  WorkRecordLot,
} from './forward-contract';

type Client = ReturnType<typeof useApiClient>['client'];

const BLOCKER_CODES: readonly InboundLotFinalizeBlockerCode[] = [
  'IQC_IN_PROGRESS',
  'DISPOSITION_IN_PROGRESS',
  'NOT_RECEIVED',
  'RECEIPT_CANCEL_PENDING',
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const numberOrUndefined = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const readDetails = (body: unknown): ErrorDetails | null => {
  if (!isRecord(body)) return null;
  const sources: unknown[] = [body.details];
  if (Array.isArray(body.errors))
    for (const item of body.errors) if (isRecord(item)) sources.push(item.details);
  for (const source of sources) {
    if (!isRecord(source)) continue;
    const details: ErrorDetails = {};
    const lineId = numberOrUndefined(source.purchaseOrderLineId);
    const maxQty = numberOrUndefined(source.maxQty);
    const unallocatedQty = numberOrUndefined(source.unallocatedQty);
    const receivedQty = numberOrUndefined(source.receivedQty);
    const allocatedQty = numberOrUndefined(source.allocatedQty);
    if (receivedQty !== undefined) details.receivedQty = receivedQty;
    if (allocatedQty !== undefined) details.allocatedQty = allocatedQty;
    if (lineId !== undefined) details.purchaseOrderLineId = lineId;
    if (maxQty !== undefined) details.maxQty = maxQty;
    if (unallocatedQty !== undefined) details.unallocatedQty = unallocatedQty;
    if (Object.keys(details).length > 0) return details;
  }
  return null;
};

const isBlockerCode = (value: unknown): value is InboundLotFinalizeBlockerCode =>
  BLOCKER_CODES.some((code) => code === value);

const readBlockers = (body: unknown): FinalizeBlocker[] => {
  if (!isRecord(body)) return [];
  const rows = [
    ...(Array.isArray(body.blockers) ? body.blockers : []),
    ...(Array.isArray(body.errors) ? body.errors : []),
  ];
  const blockers: FinalizeBlocker[] = [];
  for (const row of rows) {
    if (!isRecord(row) || !isBlockerCode(row.code)) continue;
    if (blockers.some((blocker) => blocker.code === row.code)) continue;
    const lotNos = Array.isArray(row.lotNos)
      ? row.lotNos.filter((lotNo): lotNo is string => typeof lotNo === 'string')
      : [];
    blockers.push({ code: row.code, lotNos });
  }
  return blockers;
};

const CUSTOMS_REQUIRED = 'CUSTOMS_CLEARANCE_REQUIRED';
const CUSTOMS_RESULTS: readonly CustomsMissing['result'][] = ['NOT_FOUND', 'MULTIPLE', 'ERP_ERROR'];

export interface CustomsBlock {
  missing: CustomsMissing;
  message: string;
}

const readCandidates = (value: unknown): CustomsMissing['candidates'] =>
  Array.isArray(value)
    ? value.flatMap((item) =>
        isRecord(item) &&
        typeof item.customsClearanceNo === 'string' &&
        typeof item.customsClearanceSeq === 'number'
          ? [
              {
                customsClearanceNo: item.customsClearanceNo,
                customsClearanceSeq: item.customsClearanceSeq,
              },
            ]
          : [],
      )
    : [];

const readCustomsMissing = (value: unknown): CustomsMissing | null => {
  if (!isRecord(value)) return null;
  const result = CUSTOMS_RESULTS.find((code) => code === value.result);
  if (
    result === undefined ||
    typeof value.purchaseOrderLineId !== 'number' ||
    typeof value.erpPurchaseOrderNo !== 'string' ||
    typeof value.lineNo !== 'number'
  )
    return null;
  return {
    purchaseOrderLineId: value.purchaseOrderLineId,
    erpPurchaseOrderNo: value.erpPurchaseOrderNo,
    lineNo: value.lineNo,
    itemCode: typeof value.itemCode === 'string' ? value.itemCode : '',
    itemName: typeof value.itemName === 'string' ? value.itemName : '',
    result,
    candidates: readCandidates(value.candidates),
  };
};

const readCustoms = (body: unknown): CustomsBlock[] => {
  if (!isRecord(body)) return [];
  const messages = (Array.isArray(body.errors) ? body.errors : [])
    .filter((item) => isRecord(item) && item.code === CUSTOMS_REQUIRED)
    .map((item) => (isRecord(item) && typeof item.message === 'string' ? item.message : ''));
  const missing =
    isRecord(body.details) && Array.isArray(body.details.customsMissing)
      ? body.details.customsMissing
      : [];
  return missing.flatMap((value, index) => {
    const line = readCustomsMissing(value);
    return line === null ? [] : [{ missing: line, message: messages[index] ?? '' }];
  });
};

export class WorkRecordRequestError extends ApiRequestError {
  readonly details: ErrorDetails | null;
  readonly blockers: FinalizeBlocker[];
  readonly customs: CustomsBlock[];

  constructor(source: ApiRequestError, body: unknown) {
    super(source.apiError, { cause: source, httpStatus: source.httpStatus });
    this.name = 'WorkRecordRequestError';
    this.details = readDetails(body);
    this.blockers = readBlockers(body);
    this.customs = readCustoms(body);
  }
}

const runKeepingBody = async <TData>(call: () => Promise<ApiCallResult<TData>>): Promise<TData> => {
  let body: unknown;
  try {
    return await runRequest(async () => {
      const result = await call();
      body = result.error;
      return result;
    });
  } catch (cause) {
    if (cause instanceof ApiRequestError && body !== undefined)
      throw new WorkRecordRequestError(cause, body);
    throw cause;
  }
};

export const saveAllocations = (
  client: Client,
  inboundLotId: number,
  versionNo: number,
  allocations: { purchaseOrderLineId: number; qty: number }[],
): Promise<WorkRecordDetail> =>
  runKeepingBody(() =>
    client.PUT('/logistics/inbound-lots/{inboundLotId}/po-allocations', {
      params: { path: { inboundLotId } },
      body: { versionNo, allocations: allocations.filter((allocation) => allocation.qty > 0) },
    }),
  );

export const saveReplacements = (
  client: Client,
  inboundLotId: number,
  versionNo: number,
  replacements: { goodsIssueId: number; qty: number }[],
): Promise<WorkRecordDetail> =>
  runKeepingBody(() =>
    client.PUT('/logistics/inbound-lots/{inboundLotId}/replacements', {
      params: { path: { inboundLotId } },
      body: { versionNo, replacements: replacements.filter((replacement) => replacement.qty > 0) },
    }),
  );

export const finalizeInboundLot = (
  client: Client,
  inboundLotId: number,
  versionNo: number,
  acknowledgeUnallocated: boolean,
): Promise<WorkRecordLot> =>
  runKeepingBody(() =>
    client.POST('/logistics/inbound-lots/{inboundLotId}:finalize', {
      params: {
        path: { inboundLotId },
        header: { 'Idempotency-Key': createIdempotencyKey() },
      },
      body: acknowledgeUnallocated ? { versionNo, acknowledgeUnallocated: true } : { versionNo },
    }),
  );

export const confirmUnallocated = (
  client: Client,
  inboundLotId: number,
  versionNo: number,
  unallocatedQty: number,
): Promise<WorkRecordLot> =>
  runKeepingBody(() =>
    client.POST('/logistics/inbound-lots/{inboundLotId}:confirm-unallocated', {
      params: {
        path: { inboundLotId },
        header: { 'Idempotency-Key': createIdempotencyKey() },
      },
      body: { versionNo, unallocatedQty },
    }),
  );

export type WriteFailure =
  | { kind: 'conflict' }
  | { kind: 'stateLocked' }
  | { kind: 'finalized' }
  | { kind: 'range'; details: ErrorDetails | null }
  | { kind: 'unallocated'; details: ErrorDetails | null }
  | { kind: 'blocked'; blockers: FinalizeBlocker[] }
  | { kind: 'customs'; lines: CustomsBlock[] }
  | { kind: 'other'; error: ApiError };

const codesOf = (error: ApiError): string[] =>
  error.kind === 'validation' || error.kind === 'stateLocked'
    ? error.errors.map((item) => item.code)
    : error.kind === 'conflict' || error.kind === 'http'
      ? error.code === undefined
        ? []
        : [error.code]
      : [];

export const classifyFailure = (cause: unknown): WriteFailure => {
  const error = toApiError(cause);
  const codes = codesOf(error);
  const details = cause instanceof WorkRecordRequestError ? cause.details : null;
  const blockers = cause instanceof WorkRecordRequestError ? cause.blockers : [];
  const customs = cause instanceof WorkRecordRequestError ? cause.customs : [];

  if (codes.includes('VERSION_CONFLICT') || (error.kind === 'conflict' && codes.length === 0))
    return { kind: 'conflict' };
  if (codes.includes(CUSTOMS_REQUIRED) && customs.length > 0)
    return { kind: 'customs', lines: customs };
  if (codes.includes('INBOUND_LOT_FINALIZED')) return { kind: 'finalized' };
  if (codes.includes('UNALLOCATED_REMAINS')) return { kind: 'unallocated', details };
  if (codes.includes('RANGE')) return { kind: 'range', details };
  if (blockers.length > 0) return { kind: 'blocked', blockers };
  if (codes.includes('STATE_LOCKED')) return { kind: 'stateLocked' };
  if (error.kind === 'conflict') return { kind: 'conflict' };
  return { kind: 'other', error };
};
