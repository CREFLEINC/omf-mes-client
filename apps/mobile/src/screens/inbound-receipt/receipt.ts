import type {
  ApiError,
  InboundLotDetail,
  InboundLotReceiveRejectionCode,
  InboundLotReceive,
  InboundLotReceiveResult,
} from '@omf-mes/api-client';

import { parseMaterialLotNo } from '../../patterns/material-lot-no';
import type { OutboxDraft, OutboxEntry } from '../../patterns/outbox';
import { plantToday } from '../../patterns/plant-time';

export const RECEIVE_PATH = '/logistics/inbound-lots:receive';

export const RECEIVE_LABEL = '입하 등록(자재 관리 LOT 받기)';

export const businessDateOf = (now: Date): string => plantToday(now);

export const toReceiveBody = (lotNo: string, now: Date): InboundLotReceive => ({
  receiptDatetime: now.toISOString(),
  businessDate: businessDateOf(now),
  occurredAt: now.toISOString(),
  lots: [{ lotNo }],
});

export const toReceiveDraft = (
  lotNo: string,
  now: Date,
  idempotencyKey: string,
  workerNo: string,
): OutboxDraft => ({
  label: RECEIVE_LABEL,
  summary: lotNo,
  idempotencyKey,
  method: 'POST',
  path: RECEIVE_PATH,
  body: toReceiveBody(lotNo, now),
  occurredAt: now.toISOString(),
  confirmation: 'pending',
  workerNo,
});

export const queuedLotNoOf = (entry: OutboxEntry): string | null => {
  const lots = (entry.body as Partial<InboundLotReceive> | null)?.lots;
  const first = lots?.[0];

  return first !== undefined && 'lotNo' in first ? first.lotNo : null;
};

export const pairOfLotNo = (lotNo: string): { itemCode: string; supplierCode: string } | null => {
  const parsed = parseMaterialLotNo(lotNo);

  return parsed === null ? null : { itemCode: parsed.itemCode, supplierCode: parsed.supplier };
};

export const pendingCountFor = (
  entries: readonly OutboxEntry[],
  pair: { itemCode: string; supplierCode: string },
): number =>
  entries.filter((entry) => {
    const lotNo = queuedLotNoOf(entry);
    const of = lotNo === null ? null : pairOfLotNo(lotNo);

    return of !== null && of.itemCode === pair.itemCode && of.supplierCode === pair.supplierCode;
  }).length;

export const lotTail = (lotNo: string): string => {
  const parts = lotNo.split('|');

  return parts.length <= 2 ? lotNo : `…|${parts.slice(-2).join('|')}`;
};

export interface CardState {
  inboundLotId: number;
  inboundLotNo: string;
  created: boolean;
  registered: ReadonlyMap<number, 'latest' | 'session'>;
}

export const applyReceive = (
  cards: readonly CardState[],
  result: InboundLotReceiveResult,
): CardState[] => {
  let next: CardState[] = cards.map((card) => ({
    ...card,
    registered: new Map<number, 'latest' | 'session'>(
      [...card.registered].map(([lotId]) => [lotId, 'session'] as const),
    ),
  }));

  for (const lot of result.inboundLots) {
    const existing = next.find((card) => card.inboundLotId === lot.inboundLotId);
    const registered = new Map<number, 'latest' | 'session'>(existing?.registered ?? []);

    for (const each of lot.lots) registered.set(each.lotId, 'latest');

    const card: CardState = {
      inboundLotId: lot.inboundLotId,
      inboundLotNo: lot.inboundLotNo,
      created: (existing?.created ?? false) || lot.created,
      registered,
    };

    next =
      existing === undefined
        ? [...next, card]
        : next.map((each) => (each.inboundLotId === lot.inboundLotId ? card : each));
  }

  return next;
};

export const isReceiving = (detail: Pick<InboundLotDetail, 'statusCode'>): boolean =>
  detail.statusCode === 'RECEIVING';

export type ScanLine =
  | {
      kind: 'ok';
      id: string;
      lotNo: string;
      inboundLotId: number;
      lotId: number | null;
      qty: number | null;
      autoClosed: boolean;
      overQty: number;
    }
  | { kind: 'duplicate'; id: string; lotNo: string; inboundLotId: number }
  | { kind: 'offline'; id: string; lotNo: string }
  | { kind: 'reject'; id: string; lotNo: string; reason: string; body: string | null }
  | { kind: 'closed'; id: string; lotNo: string };

export const serverMessageOf = (error: ApiError): string | null => {
  const lines =
    error.kind === 'validation' || error.kind === 'stateLocked'
      ? error.errors.map((item) => item.message)
      : error.kind === 'conflict'
        ? [error.message ?? '']
        : [];
  const text = lines
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join(' ');

  return text === '' ? null : text;
};

export const hasErrorCode = (error: ApiError, code: string): boolean =>
  (error.kind === 'validation' || error.kind === 'stateLocked') &&
  error.errors.some((item) => item.code === code);

const REJECTION_CODES: readonly InboundLotReceiveRejectionCode[] = [
  'ALREADY_RECEIVED',
  'VOIDED',
  'NOT_MATERIAL_LOT',
  'PURCHASE_ORDER_FULLY_RECEIVED',
];

export const rejectionCodeOf = (error: ApiError): InboundLotReceiveRejectionCode | null => {
  const code = error.kind === 'stateLocked' ? error.rejectedLots?.[0]?.reasonCode : undefined;

  return REJECTION_CODES.find((each) => each === code) ?? null;
};

export const fullyReceivedOrderOf = (error: ApiError): string | null =>
  (error.kind === 'stateLocked' ? error.rejectedLots?.[0]?.purchaseOrderNo : null) ?? null;

export const registeredInOf = (
  details: readonly (InboundLotDetail | undefined)[],
  lotNo: string,
  error?: ApiError,
): { inboundLotNo: string; receiving: boolean } | null => {
  const rejected = error?.kind === 'stateLocked' ? error.rejectedLots?.[0] : undefined;

  if (rejected?.inboundLotNo != null) {
    return {
      inboundLotNo: rejected.inboundLotNo,
      receiving: rejected.inboundLotStatusCode === 'RECEIVING',
    };
  }

  for (const detail of details) {
    if (detail === undefined) continue;
    if (detail.lots.some((lot) => lot.lotNo === lotNo && lot.lifecycleStatusCode !== 'WAITING')) {
      return { inboundLotNo: detail.inboundLotNo, receiving: isReceiving(detail) };
    }
  }

  return null;
};

export interface TallyRow {
  no: number;
  detail: InboundLotDetail;
}

export interface TallyGroup {
  supplierId: number;
  supplierName: string;
  rows: TallyRow[];
}

export const tallyOf = (
  cards: readonly CardState[],
  detailOf: (inboundLotId: number) => InboundLotDetail | undefined,
): TallyGroup[] => {
  const groups: TallyGroup[] = [];

  for (const card of cards) {
    const detail = detailOf(card.inboundLotId);

    if (detail === undefined || detail.statusCode === 'VOIDED') continue;

    let group = groups.find((each) => each.supplierId === detail.supplierId);
    if (group === undefined) {
      group = { supplierId: detail.supplierId, supplierName: detail.supplierName, rows: [] };
      groups.push(group);
    }
    group.rows.push({ no: 0, detail });
  }

  let no = 0;
  for (const group of groups) {
    for (const row of group.rows) {
      no += 1;
      row.no = no;
    }
  }

  return groups;
};

export const receivedLotsOf = (detail: InboundLotDetail): InboundLotDetail['lots'] =>
  detail.lots.filter((lot) => lot.lifecycleStatusCode !== 'WAITING');

export const tallyLotIdOf = (groups: readonly TallyGroup[], lotNo: string): number | null => {
  for (const group of groups) {
    for (const row of group.rows) {
      if (receivedLotsOf(row.detail).some((lot) => lot.lotNo === lotNo)) {
        return row.detail.inboundLotId;
      }
    }
  }

  return null;
};

export type TallyTab = 'open' | 'done';

export const tallyTabsOf = (groups: readonly TallyGroup[]): Record<TallyTab, TallyGroup[]> => {
  const pick = (receiving: boolean): TallyGroup[] => {
    let no = 0;

    return groups.flatMap((group) => {
      const rows = group.rows
        .filter((row) => isReceiving(row.detail) === receiving)
        .map((row) => {
          no += 1;

          return { no, detail: row.detail };
        });

      return rows.length === 0 ? [] : [{ ...group, rows }];
    });
  };

  return { open: pick(true), done: pick(false) };
};
