import { STATE_LOCKED_CODE, type ApiError, type ErrorItem } from '@omf-mes/api-client';
import { activeLocale, messages } from '@omf-mes/i18n';
import { LOCALES } from '@omf-mes/i18n/locales';

import { labelLotNoOf } from '../../patterns/lot-short-no';
import type { RejectedRecord } from '../../patterns/outbox';

const t = messages.outboxRejections.reason;
const d = messages.outboxRejections.details;

const NO_LEADER_STATUS = 0;

const SERVER_REASONS = ['cartIssued', 'issueCancelled'] as const;

const knownReasonOf = (message: string) =>
  SERVER_REASONS.find((name) =>
    Object.values(LOCALES).some((texts) => texts.outboxRejections.reason[name] === message),
  );

const HANGUL = /[가-힣]/u;

const translated = (message: string): string => {
  const known = knownReasonOf(message);

  return known === undefined ? message : t[known];
};

const readable = (message: string): string => {
  const shown = translated(message);

  return activeLocale() !== 'ko' && HANGUL.test(shown) ? '' : shown;
};

const readableAll = (items: readonly ErrorItem[]): string =>
  items
    .map((item) => readable(item.message))
    .join(' ')
    .trim();

export const reasonOf = (error: ApiError): string => {
  switch (error.kind) {
    case 'validation':
      return readableAll(error.errors) || t.invalid;
    case 'stateLocked':
      return readableAll(error.errors) || t.stateLocked;
    case 'conflict':
      return readable(error.message) || t.conflict;
    case 'http':
      return error.status === NO_LEADER_STATUS
        ? t.noLeader
        : readable(error.message ?? '') || `${t.unknown} (${String(error.status)})`;
    case 'network':
      return t.unknown;
  }
};

const NO_STOCK_REASON = 'NO_STOCK';

export const shortReasonOf = (error: ApiError): string => {
  const short = messages.outboxRejections.shortReason;
  const codes = errorCodesOf(error);
  if (codes.includes('NO_REMAINING_NEED')) return short.taken;
  return error.kind === 'conflict' && error.reasonCode === NO_STOCK_REASON
    ? short.noStock
    : reasonOf(error);
};

const DIRECT_PUTAWAY_PATH = /^\/logistics\/putaway-pending-lots\/\d+:putaway(-temporary)?$/;

const errorCodesOf = (error: ApiError): string[] => {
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

export interface PutawayNotice {
  title: string;
  detail: string | null;
  hint: string | null;
}

const TASK_COMPLETE_PATH = /^\/logistics\/(putaway-tasks\/\d+:complete|goods-receipts)$/;

export const putawayNoticeOf = (record: RejectedRecord): PutawayNotice | null => {
  const direct = messages.putaway.direct;

  if (TASK_COMPLETE_PATH.test(record.entry.path)) {
    return errorCodesOf(record.error).includes('LOCATION_ITEM_RESTRICTED')
      ? { title: direct.verdict.RESTRICTED_LOCATION, detail: null, hint: direct.rejectedHint }
      : null;
  }

  if (!DIRECT_PUTAWAY_PATH.test(record.entry.path)) {
    return null;
  }

  for (const code of errorCodesOf(record.error)) {
    const verdict =
      code in direct.verdict ? direct.verdict[code as keyof typeof direct.verdict] : null;
    const reason = code in direct.reason ? direct.reason[code as keyof typeof direct.reason] : null;
    const title = verdict ?? reason;

    if (title !== null) {
      const place =
        code === 'ALREADY_PUT_AWAY'
          ? (/\(([^()]+)\)\s*$/.exec(serverMessageOf(record.error) ?? '')?.[1] ?? null)
          : null;

      return { title, detail: place, hint: verdict === null ? null : direct.rejectedHint };
    }
  }

  return null;
};

const pad = (value: number): string => String(value).padStart(2, '0');

export const contentOf = ({ entry }: RejectedRecord): string =>
  entry.itemCode ??
  entry.summary
    ?.split(' ')
    .map((word) => labelLotNoOf(word) ?? word)
    .join(' ') ??
  entry.label;

export interface RecordGroup {
  key: string;
  title: string;
  records: RejectedRecord[];
}

const dayOf = (iso: string): string => {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const { weekdays, planDay } = messages.productionIssue.list;
  return planDay(`${pad(at.getMonth() + 1)}-${pad(at.getDate())}`, weekdays[at.getDay()] ?? '');
};

export const timeOf = (iso: string): string => {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? iso : `${pad(at.getHours())}:${pad(at.getMinutes())}`;
};

export const recordGroupsOf = (records: readonly RejectedRecord[]): RecordGroup[] => {
  const groups = new Map<string, RecordGroup>();

  for (const record of records) {
    const title = `${dayOf(record.entry.occurredAt)} · ${record.entry.label}`;
    const group = groups.get(title) ?? { key: title, title, records: [] };
    group.records.push(record);
    groups.set(title, group);
  }

  return [...groups.values()];
};

export const whenOf = (iso: string): string => {
  const at = new Date(iso);

  if (Number.isNaN(at.getTime())) {
    return iso;
  }

  return `${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
};

export interface DetailRow {
  label: string;
  value: string;
}

const serverMessageOf = (error: ApiError): string | null => {
  switch (error.kind) {
    case 'conflict':
      return error.message || null;
    case 'validation':
    case 'stateLocked':
      return (
        error.errors
          .map((item) => item.message)
          .join(' ')
          .trim() || null
      );
    case 'http':
      return error.message || null;
    case 'network':
      return null;
  }
};

const statusOf = (error: ApiError): number | null =>
  error.kind === 'network' ? null : (error.status ?? null);

const trimmed = (value: string | undefined): string | null => value?.trim() || null;

const culpritOf = (error: ApiError): ErrorItem | null => {
  switch (error.kind) {
    case 'validation':
    case 'stateLocked': {
      const locked =
        error.kind === 'stateLocked'
          ? error.errors.find((item) => item.code === STATE_LOCKED_CODE)
          : undefined;

      return (
        locked ?? error.errors.find((item) => item.code.trim() !== '') ?? error.errors[0] ?? null
      );
    }
    case 'http':
    case 'conflict':
    case 'network':
      return null;
  }
};

const codeOf = (error: ApiError, culprit: ErrorItem | null): string | null => {
  switch (error.kind) {
    case 'http':
    case 'conflict':
      return trimmed(error.code);
    case 'validation':
    case 'stateLocked':
      return trimmed(culprit?.code);
    case 'network':
      return null;
  }
};

const scopeOf = (culprit: ErrorItem | null): string | null => {
  if (culprit === null) {
    return null;
  }

  return trimmed(culprit.field) ?? (culprit.uniqueScope?.join(', ').trim() || null);
};

export const detailsOf = (record: RejectedRecord): DetailRow[] => {
  const error = record.error;
  const answered = statusOf(error);
  const status = answered === null || answered === NO_LEADER_STATUS ? d.none : String(answered);
  const culprit = culpritOf(error);
  const code = codeOf(error, culprit) ?? d.none;
  const scope = scopeOf(culprit);
  const message = serverMessageOf(error);

  return [
    { label: d.request, value: `${record.entry.method} ${record.entry.path}` },
    { label: d.status, value: status },
    { label: d.code, value: code },
    ...(scope === null ? [] : [{ label: d.scope, value: scope }]),
    { label: d.message, value: message === null ? d.none : translated(message) },
    { label: d.key, value: record.entry.idempotencyKey },
    { label: d.rejectedAt, value: whenOf(record.rejectedAt) },
  ];
};
