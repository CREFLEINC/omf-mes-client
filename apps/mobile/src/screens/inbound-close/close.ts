import type { ApiError, InboundLot, InboundLotReopenReasonCode } from '@omf-mes/api-client';

import { plantDateTime, plantShortDateTime } from '../../patterns/plant-time';

export const formatQty = (qty: number, uomCode: string): string =>
  `${qty.toLocaleString('ko-KR', { maximumFractionDigits: 6 })} ${uomCode}`;

export const qtyNumber = (qty: number): string =>
  qty.toLocaleString('ko-KR', { maximumFractionDigits: 6 });

export const packageNameOf = (pkg: { uomCode: string; uomName?: string | null }): string => {
  const name = pkg.uomName?.trim() ?? '';
  return name === '' ? pkg.uomCode : name;
};

export const shortWhen = (iso: string | null): string =>
  iso === null ? '' : plantShortDateTime(iso);

export const fullWhen = (iso: string | null): string => (iso === null ? '' : plantDateTime(iso));

export const lotTail = (lotNo: string): string => lotNo.split('|').at(-1) ?? lotNo;

export const inboundTail = (inboundLotNo: string): string => inboundLotNo.slice(-4);

export interface OpenBlocker {
  inboundLotNo: string;
  inboundLotId: number | null;
}

const blockerByNo = (inboundLotNo: string, receiving: readonly InboundLot[]): OpenBlocker => ({
  inboundLotNo,
  inboundLotId: receiving.find((each) => each.inboundLotNo === inboundLotNo)?.inboundLotId ?? null,
});

export const openBlockerOf = (
  target: InboundLot,
  receiving: readonly InboundLot[],
): OpenBlocker | null =>
  target.reopenBlockerCode === 'OPEN_RECEIPT_EXISTS' && target.openInboundLotNo !== null
    ? blockerByNo(target.openInboundLotNo, receiving)
    : null;

export const openBlockerAfterConflict = (
  target: InboundLot,
  receiving: readonly InboundLot[],
): OpenBlocker | null => {
  const listed = openBlockerOf(target, receiving);

  if (listed !== null) return listed;

  const same = receiving.find(
    (each) =>
      each.inboundLotId !== target.inboundLotId &&
      each.statusCode === 'RECEIVING' &&
      each.supplierId === target.supplierId &&
      each.itemId === target.itemId,
  );

  return same === undefined
    ? null
    : { inboundLotNo: same.inboundLotNo, inboundLotId: same.inboundLotId };
};

export const REOPEN_BLOCKER_CODES = [
  'OPEN_RECEIPT_EXISTS',
  'IQC_RECORDED',
  'GOODS_RECEIVED',
  'INBOUND_LOT_FINALIZED',
  'LEGACY_INBOUND_LOT',
] as const;

export type ReopenBlockerCode = (typeof REOPEN_BLOCKER_CODES)[number];

const codesOf = (error: ApiError): string[] =>
  error.kind === 'validation' || error.kind === 'stateLocked'
    ? error.errors.map((item) => item.code)
    : [];

export const reopenBlockersOf = (error: ApiError): ReopenBlockerCode[] =>
  codesOf(error).filter((code): code is ReopenBlockerCode =>
    (REOPEN_BLOCKER_CODES as readonly string[]).includes(code),
  );

export const isVersionConflict = (error: ApiError): boolean =>
  error.kind === 'conflict' || codesOf(error).includes('VERSION_CONFLICT');

export const isStateLocked = (error: ApiError): boolean =>
  error.kind === 'stateLocked' || codesOf(error).includes('STATE_LOCKED');

export type ReopenReasonCode = Exclude<InboundLotReopenReasonCode, 'IQC_SKIPPED'>;

export const reopenReasonOf = (lot: InboundLot): ReopenReasonCode =>
  lot.reopenReasonCode === 'NO_IQC_RESULT' || lot.reopenReasonCode === 'INSPECTION_NOT_REQUIRED'
    ? lot.reopenReasonCode
    : lot.inspectionRequired
      ? 'NO_IQC_RESULT'
      : 'INSPECTION_NOT_REQUIRED';
