import {
  materialShortageOf,
  shortagesFirst,
  type ApiError,
  type components,
  type InboundLotDetail,
  type MaterialShortage,
  type PutawayBatch,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { createIdempotencyKey, type OutboxDraft } from '../../patterns/outbox';
import { businessDateOf } from './putaway';

export type PendingLot = components['schemas']['PutawayPendingLot'];
export type PendingLotLookup = components['schemas']['PutawayPendingLotLookup'];
export type PendingReason = components['schemas']['PutawayPendingReason'];
export type LocationCheck = components['schemas']['PutawayLocationCheck'];
export type LocationVerdictCode = components['schemas']['PutawayLocationVerdict'];
export type PutawayDirect = components['schemas']['PutawayDirect'];
export type PutawayDirectResult = components['schemas']['PutawayDirectResult'];

const t = messages.putaway.direct;

export interface PendingLotGroup {
  key: string;
  inboundLotId: number | undefined;
  itemCode: string;
  itemName: string;
  supplierName: string;
  lots: PendingLot[];
}

export interface PendingSection {
  title: string;
  groups: PendingLotGroup[];
}

export const groupPendingLots = (lots: readonly PendingLot[]): PendingLotGroup[] => {
  const groups = new Map<string, PendingLotGroup>();

  for (const lot of lots) {
    const key = `${lot.inboundLotNo ?? ''}|${String(lot.itemId)}`;
    const group = groups.get(key);

    if (group === undefined) {
      groups.set(key, {
        key,
        inboundLotId: lot.inboundLotId,
        itemCode: lot.itemCode,
        itemName: lot.itemName,
        supplierName:
          lot.supplierName === undefined || lot.supplierName === ''
            ? t.noInboundLot
            : lot.supplierName,
        lots: [lot],
      });
    } else {
      group.lots.push(lot);
    }
  }

  return [...groups.values()];
};

export const groupShortageOf = ({ lots }: PendingLotGroup): MaterialShortage | null => {
  const usable = lots.find((lot) => lot.lotStatusCode === 'NORMAL');

  return usable === undefined ? null : materialShortageOf(usable);
};

export const pendingSectionsOf = (groups: readonly PendingLotGroup[]): PendingSection[] => {
  const short = groups.filter((group) => groupShortageOf(group) !== null);
  const suppliers = new Map<string, PendingLotGroup[]>();

  for (const group of groups) {
    if (groupShortageOf(group) !== null) continue;
    suppliers.set(group.supplierName, [...(suppliers.get(group.supplierName) ?? []), group]);
  }

  return [
    ...(short.length === 0
      ? []
      : [
          {
            title: messages.common.shortage.label,
            groups: shortagesFirst(short, groupShortageOf),
          },
        ]),
    ...[...suppliers].map(([title, rows]) => ({ title, groups: rows })),
  ];
};

export type AddVerdict = 'ok' | 'alreadyListed' | 'sameItemOnly' | 'sameStatusOnly';

export const addVerdictOf = (
  listed: readonly Pick<PendingLot, 'lotId' | 'itemId' | 'lotStatusCode'>[],
  next: Pick<PendingLot, 'lotId' | 'itemId' | 'lotStatusCode'>,
): AddVerdict => {
  const [first] = listed;
  if (first === undefined) return 'ok';
  if (listed.some((lot) => lot.lotId === next.lotId)) return 'alreadyListed';
  if (next.itemId !== first.itemId) return 'sameItemOnly';
  if (next.lotStatusCode !== first.lotStatusCode) return 'sameStatusOnly';

  return 'ok';
};

export const totalQtyText = (lots: readonly Pick<PendingLot, 'qty' | 'uomCode'>[]): string => {
  const total = lots.reduce((sum, lot) => sum + lot.qty, 0);
  const uom = lots[0]?.uomCode ?? '';

  return `${total.toLocaleString('ko-KR', { maximumFractionDigits: 6 })} ${uom}`;
};

export interface WarehouseFacts {
  code: string;
  typeCode: string;
  isDefect: boolean;
}

export const warehouseTypeFor = (itemTypeCode: string | undefined): string | null => {
  switch (itemTypeCode) {
    case 'RAW_MATERIAL':
    case 'SUBSIDIARY_MATERIAL':
      return 'MATERIAL';
    case 'FINISHED':
    case 'FINISHED_GOODS':
      return 'PRODUCT';
    default:
      return null;
  }
};

export const fitsWarehouse = (
  expectedType: string | null,
  defective: boolean,
  warehouse: WarehouseFacts | undefined,
): boolean => {
  if (warehouse === undefined) return true;
  if (defective) return warehouse.isDefect;
  if (warehouse.isDefect) return false;

  return expectedType === null || warehouse.typeCode === expectedType;
};

export const putawayProgressOf = (detail: InboundLotDetail): { done: number; total: number } => {
  const lots = detail.lots.filter(
    (lot) =>
      lot.lifecycleStatusCode !== 'WAITING' &&
      lot.lifecycleStatusCode !== 'VOIDED' &&
      lot.dispositionStatusCode !== 'RETURNED' &&
      lot.dispositionStatusCode !== 'DISPOSED',
  );

  return { done: lots.filter((lot) => lot.goodsReceived).length, total: lots.length };
};

export type VerdictKind = 'record' | 'confirm' | 'blocked';

export const verdictKindOf = (code: LocationVerdictCode): VerdictKind =>
  code === 'DESIGNATED' ? 'record' : code === 'UNDESIGNATED' ? 'confirm' : 'blocked';

export const verdictTextOf = (code: string): string | null =>
  code in t.verdict ? t.verdict[code as keyof typeof t.verdict] : null;

export const reasonTextOf = (code: string): string | null =>
  code in t.reason ? t.reason[code as keyof typeof t.reason] : null;

export const modeTextOf = (code: string | null | undefined): string | null =>
  code !== null && code !== undefined && code in t.mode
    ? t.mode[code as keyof typeof t.mode]
    : null;

export const errorCodesOf = (error: ApiError): string[] => {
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

export const rejectionTextOf = (codes: readonly string[]): string | null => {
  for (const code of codes) {
    const text =
      code === 'LOCATION_ITEM_RESTRICTED'
        ? t.verdict.RESTRICTED_LOCATION
        : (verdictTextOf(code) ?? reasonTextOf(code));
    if (text !== null) return text;
  }
  return null;
};

export const DIRECT_PUTAWAY_PATH = /^\/logistics\/putaway-pending-lots\/\d+:putaway(-temporary)?$/;

export const toDirectDraft = (
  lot: Pick<PendingLot, 'lotId' | 'lotNo'>,
  place: { locationId: number; name: string },
  confirmUndesignated: boolean,
  now: Date,
  workerNo: string,
): OutboxDraft => {
  const occurredAt = now.toISOString();
  const body: PutawayDirect = {
    locationId: place.locationId,
    ...(confirmUndesignated ? { confirmUndesignated: true } : {}),
    businessDate: businessDateOf(now),
    occurredAt,
  };

  return {
    label: messages.putaway.record,
    summary: `${lot.lotNo} → ${place.name}`,
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: `/logistics/putaway-pending-lots/${String(lot.lotId)}:putaway`,
    body,
    occurredAt,
    confirmation: 'pending',
  };
};

export const toBatchDraft = (
  lots: readonly Pick<PendingLot, 'lotId' | 'lotNo'>[],
  place: { locationId: number; name: string },
  confirmUndesignated: boolean,
  now: Date,
  workerNo: string,
): OutboxDraft & { parts: NonNullable<OutboxDraft['parts']> } => {
  const occurredAt = now.toISOString();
  const idempotencyKey = createIdempotencyKey();
  const body: PutawayBatch = {
    locationId: place.locationId,
    ...(confirmUndesignated ? { confirmUndesignated: true } : {}),
    businessDate: businessDateOf(now),
    occurredAt,
    lots: lots.map(({ lotId }) => ({ lotId })),
  };

  return {
    label: messages.putaway.record,
    summary: `${messages.putaway.direct.lotCount(lots.length)} → ${place.name}`,
    workerNo,
    idempotencyKey,
    method: 'POST',
    path: '/logistics/putaway-pending-lots:putaway',
    body,
    occurredAt,
    confirmation: 'pending',
    parts: lots.map(({ lotId, lotNo }) => ({
      lotId,
      key: `${idempotencyKey}#${String(lotId)}`,
      summary: `${lotNo} → ${place.name}`,
    })),
  };
};
