import type { components } from '@omf-mes/api-client';

import { PLANT_UTC_OFFSET } from '../../patterns/plant-time';

import type { SourceLocation } from './on-hand';
import type { ReturnLineRow } from './return-selection';
import {
  DISPOSITION_DECISION_SOURCE,
  plannedReplacementOf,
  type ReturnDisposition,
} from './return-source';
import type { ReceiptView, ReturnDraft } from './types';

type GoodsIssueCreate = components['schemas']['GoodsIssueCreate'];
type GoodsIssueLineUpsert = components['schemas']['GoodsIssueLineUpsert'];

export type DestinationTypeCode = NonNullable<GoodsIssueCreate['destinationTypeCode']>;

export const DESTINATION_TYPE_CODES = {
  LOCATION: true,
  PARTNER: true,
  DISPOSAL_SITE: true,
} as const satisfies Record<DestinationTypeCode, true>;

type DestinationTypeIsNarrowed = string extends DestinationTypeCode ? never : true;

const DESTINATION_TYPE_IS_NARROWED: DestinationTypeIsNarrowed = true;

const isDestinationTypeCode = (value: string): value is DestinationTypeCode =>
  Object.hasOwn(DESTINATION_TYPE_CODES, value);

export const POST_IMMEDIATELY = false;

export interface ReturnLineInput {
  itemId: number;
  lotId: number;
  issueQty: number;
  uomId: number;
  sourceLocationId: number;
}

export const toReturnLines = (rows: readonly ReturnLineRow[]): ReturnLineInput[] =>
  rows.flatMap((row) =>
    row.qty.kind === 'qty'
      ? splitBySource(row.qty.value, row.line.destinationLocationId, row.sources).map(
          ({ locationId, qty }) => ({
            itemId: row.line.itemId,
            lotId: row.line.lotId,
            issueQty: qty,
            uomId: row.line.uomId,
            sourceLocationId: locationId,
          }),
        )
      : [],
  );

const splitBySource = (
  qty: number,
  receiptLocationId: number,
  sources: readonly SourceLocation[],
): SourceLocation[] => {
  if (sources.length === 0) return [{ locationId: receiptLocationId, qty }];

  const ordered = [
    ...sources.filter((source) => source.locationId === receiptLocationId),
    ...sources.filter((source) => source.locationId !== receiptLocationId),
  ];
  const parts: SourceLocation[] = [];
  let left = qty;
  for (const source of ordered) {
    if (left <= 0) break;
    const take = Math.min(left, source.qty);
    parts.push({ locationId: source.locationId, qty: take });
    left -= take;
  }
  const first = parts[0];
  if (left > 0 && first !== undefined) parts[0] = { ...first, qty: first.qty + left };

  return parts;
};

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

export const toIssuedLocal = (draft: Pick<ReturnDraft, 'issuedDate' | 'issuedTime'>): string =>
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

const trimmed = (value: string): string => value.trim();

export interface ReturnRequestInput {
  receipt: ReceiptView;
  lines: readonly ReturnLineInput[];
  draft: ReturnDraft;
  now: Date;
  disposition?: Pick<ReturnDisposition, 'dispositionDecisionId' | 'returnPlanCode'>;
}

export const toGoodsIssueRequest = (input: ReturnRequestInput): GoodsIssueCreate | null => {
  if (input.lines.length === 0) return null;

  const { draft } = input;
  const destinationTypeCode = trimmed(draft.codes.destinationType);

  if (!isDestinationTypeCode(destinationTypeCode)) return null;

  const issuedLocal = toIssuedLocal(draft);

  return {
    issueTypeCode: trimmed(draft.codes.issueType),
    sourceDocumentTypeCode: (input.disposition === undefined
      ? trimmed(draft.codes.sourceDocumentType)
      : DISPOSITION_DECISION_SOURCE) as GoodsIssueCreate['sourceDocumentTypeCode'],
    sourceDocumentId:
      input.disposition === undefined
        ? input.receipt.goodsReceiptId
        : input.disposition.dispositionDecisionId,
    sourceWarehouseId: input.receipt.warehouseId,
    destinationTypeCode,
    destinationId: Number(draft.supplier),
    issuedAt: toOffsetDateTime(issuedLocal),
    reasonCode: trimmed(draft.codes.reason),
    replacementExpected: plannedReplacementOf(input.disposition) ?? draft.replacementExpected,
    sendToErp: draft.sendToErp,
    postImmediately: POST_IMMEDIATELY,
    ...optionalText('remarks', draft.remarks),
    businessDate: toBusinessDate(issuedLocal),
    occurredAt: toOccurredAt(input.now),
    lines: input.lines.map(toLine),
  };
};

const contentOf = (body: GoodsIssueCreate): string =>
  JSON.stringify({ ...body, occurredAt: undefined });

export const toResendable = (
  previous: GoodsIssueCreate | null,
  next: GoodsIssueCreate,
): GoodsIssueCreate =>
  previous !== null && contentOf(previous) === contentOf(next) ? previous : next;

const toLine = (line: ReturnLineInput): GoodsIssueLineUpsert => ({
  itemId: line.itemId,
  lotId: line.lotId,
  issueQty: line.issueQty,
  uomId: line.uomId,
  sourceLocationId: line.sourceLocationId,
});
