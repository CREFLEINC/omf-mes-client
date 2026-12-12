import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { PLANT_UTC_OFFSET } from '../../patterns/plant-time';

import type { DisposalLineRow } from './disposal-selection';
import type { DisposalDraft, ReceiptView } from './types';

type GoodsIssueCreate = components['schemas']['GoodsIssueCreate'];
type GoodsIssueLineUpsert = components['schemas']['GoodsIssueLineUpsert'];

const t = messages.disposalIssue;

type DestinationTypeCode = NonNullable<GoodsIssueCreate['destinationTypeCode']>;

type DestinationTypeIsNarrowed = string extends DestinationTypeCode ? never : true;

const DESTINATION_TYPE_IS_NARROWED: DestinationTypeIsNarrowed = true;

export const DISPOSAL_DESTINATION_TYPE_CODE: DestinationTypeCode = 'DISPOSAL_SITE';

export type DisposalDestination = { kind: 'self' } | { kind: 'partner'; partnerId: number };

const POSITIVE_INTEGER = /^\d+$/;

export const readDisposalDestination = (
  draft: Pick<DisposalDraft, 'isSelfDisposal' | 'disposalPartnerId'>,
): DisposalDestination | null => {
  if (draft.isSelfDisposal) return { kind: 'self' };

  const value = draft.disposalPartnerId.trim();

  if (!POSITIVE_INTEGER.test(value)) return null;

  const partnerId = Number(value);

  return partnerId === 0 ? null : { kind: 'partner', partnerId };
};

export const describeDisposalDestination = (
  destination: DisposalDestination | null,
  partnerLabel: string | null,
): string => {
  if (destination === null) return '';
  if (destination.kind === 'self') return t.values.selfDisposal;
  if (destination.kind === 'partner') return partnerLabel ?? t.values.unknown;

  destination satisfies never;

  return '';
};

const toDestinationFields = (
  destination: DisposalDestination,
): Partial<Pick<GoodsIssueCreate, 'destinationTypeCode' | 'destinationId'>> =>
  destination.kind === 'self'
    ? {}
    : {
        destinationTypeCode: DISPOSAL_DESTINATION_TYPE_CODE,
        destinationId: destination.partnerId,
      };

export const POST_IMMEDIATELY = false;

export const SEND_TO_ERP = true;

export interface DisposalLineInput {
  itemId: number;
  lotId: number;
  issueQty: number;
  uomId: number;
  sourceLocationId: number;
}

export const toDisposalLines = (rows: readonly DisposalLineRow[]): DisposalLineInput[] =>
  rows.flatMap((row) =>
    row.qty.kind === 'qty'
      ? [
          {
            itemId: row.line.itemId,
            lotId: row.line.lotId,
            issueQty: row.qty.value,
            uomId: row.line.uomId,
            sourceLocationId: row.line.destinationLocationId,
          },
        ]
      : [],
  );

const pad = (value: number, length: number): string => String(value).padStart(length, '0');

const offsetText = (at: Date): string => {
  const minutes = -at.getTimezoneOffset();
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);

  return `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
};

const toLocalDateTime = (at: Date): string =>
  `${String(at.getFullYear())}-${pad(at.getMonth() + 1, 2)}-${pad(at.getDate(), 2)}T${pad(
    at.getHours(),
    2,
  )}:${pad(at.getMinutes(), 2)}:${pad(at.getSeconds(), 2)}`;

export const toIssuedLocal = (draft: Pick<DisposalDraft, 'issuedDate' | 'issuedTime'>): string =>
  `${draft.issuedDate}T${draft.issuedTime}`;

export const toOffsetDateTime = (local: string): string => {
  const withSeconds = local.length === 16 ? `${local}:00` : local;

  return `${withSeconds}${PLANT_UTC_OFFSET}`;
};

export const toOccurredAt = (at: Date): string => `${toLocalDateTime(at)}${offsetText(at)}`;

export const toBusinessDate = (issuedLocal: string): string => issuedLocal.slice(0, 10);

const optionalText = <TKey extends string>(
  key: TKey,
  raw: string,
): Partial<Record<TKey, string>> => {
  const text = raw.trim();

  return text === '' ? {} : ({ [key]: text } as Record<TKey, string>);
};

export interface DisposalRequestInput {
  receipt: ReceiptView;
  lines: readonly DisposalLineInput[];
  draft: DisposalDraft;
  now: Date;
}

const trimmed = (value: string): string => value.trim();

export const toGoodsIssueRequest = (input: DisposalRequestInput): GoodsIssueCreate | null => {
  const { draft } = input;

  if (input.lines.length === 0) return null;

  const issueTypeCode = trimmed(draft.codes.issueType);
  const sourceDocumentTypeCode = trimmed(draft.codes.sourceDocumentType);
  const reasonCode = trimmed(draft.codes.reason);

  if (issueTypeCode === '' || sourceDocumentTypeCode === '') return null;

  if (reasonCode === '') return null;
  if (draft.issuedDate === '' || draft.issuedTime === '') return null;

  const destination = readDisposalDestination(draft);

  if (destination === null) return null;

  const issuedLocal = toIssuedLocal(draft);

  return {
    issueTypeCode,
    sourceDocumentTypeCode: sourceDocumentTypeCode as GoodsIssueCreate['sourceDocumentTypeCode'],
    sourceDocumentId: input.receipt.goodsReceiptId,
    sourceWarehouseId: input.receipt.warehouseId,
    issuedAt: toOffsetDateTime(issuedLocal),
    reasonCode,
    sendToErp: SEND_TO_ERP,
    postImmediately: POST_IMMEDIATELY,
    ...toDestinationFields(destination),
    ...optionalText('remarks', draft.remarks),
    businessDate: toBusinessDate(issuedLocal),
    occurredAt: toOccurredAt(input.now),
    lines: input.lines.map(toLine),
  };
};

const toLine = (line: DisposalLineInput): GoodsIssueLineUpsert => ({
  itemId: line.itemId,
  lotId: line.lotId,
  issueQty: line.issueQty,
  uomId: line.uomId,
  sourceLocationId: line.sourceLocationId,
});
