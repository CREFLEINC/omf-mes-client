import { messages } from '@omf-mes/i18n';

import { toPlantDateTimeParts } from '../../patterns/plant-time';
import type { StatusWord, StatusWords } from '../../patterns/status-words';
import type {
  MaterialIssueDisplayStatus,
  MaterialIssueRequestHistoryItem,
  MaterialIssueRequestLineView,
  MaterialIssueRequestView,
} from './api-types';

const t = messages.materialIssueStatus;

export const DISPLAY_STATUSES: readonly MaterialIssueDisplayStatus[] = [
  'WAITING',
  'RELEASED',
  'IN_PROGRESS',
  'DONE',
  'CANCELLED',
];

export const STATUS_TONE: Record<
  MaterialIssueDisplayStatus,
  'info' | 'success' | 'warning' | 'idle' | 'error'
> = {
  WAITING: 'info',
  RELEASED: 'info',
  IN_PROGRESS: 'warning',
  DONE: 'success',
  CANCELLED: 'idle',
};

export const statusLabel = (
  request: Pick<MaterialIssueRequestView, 'displayStatus' | 'closeReasonCode'>,
): string => {
  const label = t.status[request.displayStatus];
  const reason =
    request.closeReasonCode === null || request.closeReasonCode === undefined
      ? undefined
      : t.closeReasons[request.closeReasonCode];
  return reason === undefined ? label : t.statusWithReason(label, reason);
};

export const STATUS_WORDS: Record<MaterialIssueDisplayStatus, StatusWord> = {
  WAITING: 'Wait',
  RELEASED: 'Released',
  IN_PROGRESS: 'Active',
  DONE: 'Done',
  CANCELLED: 'Canceled',
};

export const CLOSE_REASON_WORDS: StatusWords = {
  WO_CANCELLED: 'Canceled',
  WO_CLOSED: 'Closed',
};

export const RELEASE_FAILED_WORD: StatusWord = 'Failed';

export const SHORTAGE_WORD: StatusWord = 'Short';

export const statusWordOf = (
  request: Pick<MaterialIssueRequestView, 'displayStatus' | 'closeReasonCode'>,
): string => {
  const word = STATUS_WORDS[request.displayStatus];
  const reason =
    request.closeReasonCode === null || request.closeReasonCode === undefined
      ? undefined
      : CLOSE_REASON_WORDS[request.closeReasonCode];
  return reason === undefined ? word : t.statusWithReason(word, reason);
};

export const isReleaseFailed = (request: MaterialIssueRequestView): boolean =>
  request.displayStatus === 'WAITING' &&
  request.releaseErrorText !== null &&
  request.releaseErrorText !== undefined &&
  request.releaseErrorText !== '';

export type EditScope = 'all' | 'quantity' | 'none';

export const editScope = (request: MaterialIssueRequestView): EditScope => {
  if (request.sourceWarehouseId === null || request.sourceWarehouseId === undefined) return 'none';
  switch (request.displayStatus) {
    case 'WAITING':
    case 'RELEASED':
      return 'all';
    case 'IN_PROGRESS':
      return 'quantity';
    default:
      return 'none';
  }
};

export const lineShortage = (line: MaterialIssueRequestLineView): number =>
  (line.shortageQty ?? 0) + (line.dynamicShortageQty ?? 0);

export const requestShortage = (
  request: Pick<MaterialIssueRequestView, 'shortageQtyTotal' | 'dynamicShortageQtyTotal'>,
): number => request.shortageQtyTotal + request.dynamicShortageQtyTotal;

export const quantityError = (
  lines: readonly MaterialIssueRequestLineView[],
  drafts: ReadonlyMap<number, string>,
  itemText: (line: MaterialIssueRequestLineView) => string,
): string | null => {
  for (const line of lines) {
    const draft = drafts.get(line.materialIssueRequestLineId);
    if (draft === undefined) continue;
    const value = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(value) || value < line.issuedQty) {
      return t.detail.lines.belowIssued(itemText(line), formatQty(line.issuedQty));
    }
  }
  return null;
};

export const formatQty = (value: number): string => value.toLocaleString('ko-KR');

export const formatDay = (iso: string | null | undefined): string => {
  if (iso === null || iso === undefined || iso === '') return '—';
  const day = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return `${iso.slice(5)}(${messages.plantWorkingDays.weekdays[day] ?? ''})`;
};

export const plantMinute = (value: string): string => {
  const parts = toPlantDateTimeParts(value);
  return parts === null ? value : `${parts.date.slice(5)} ${parts.time}`;
};

export const historyKind = (entry: MaterialIssueRequestHistoryItem): string =>
  t.detail.eventKinds[entry.eventCode];

export const historyDetail = (
  entry: MaterialIssueRequestHistoryItem,
  reasonName: (code: string) => string = (code) => code,
): string => {
  const d = entry.detail;
  const text = (value: unknown): string =>
    typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const dayOrText = (value: unknown): string => {
    const raw = text(value);
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? formatDay(raw) : raw;
  };
  const change = (before: string, after: string): string => `${before} → ${after}`;
  switch (entry.eventCode) {
    case 'RELEASE_FAILED':
      return d.errorText ?? '';
    case 'REVERTED_TO_WAITING':
      return t.detail.revertedDetail;
    case 'ISSUE_DATE_CHANGED':
      return change(dayOrText(d.before), dayOrText(d.after));
    case 'SOURCE_CHANGED':
    case 'DESTINATION_CHANGED':
      return change(text(d.before), text(d.after));
    case 'QTY_CHANGED': {
      const qty = `${d.itemCode ?? ''} ${change(text(d.before), text(d.after))}`.trim();
      return d.shortageBefore === undefined || d.shortageAfter === undefined
        ? qty
        : `${qty}, ${t.detail.shortageDetail(String(d.shortageBefore), String(d.shortageAfter))}`;
    }
    case 'CANCELLED':
      return d.reason ?? '';
    case 'CLOSED':
      return d.reason === undefined || d.reason === null
        ? ''
        : (t.closeReasons[d.reason] ?? d.reason);
    case 'PLANNED_OVERRIDE':
      return d.reason === undefined || d.reason === null
        ? t.detail.overrideDetailNoReason
        : t.detail.overrideDetail(reasonName(d.reason));
    default:
      return '';
  }
};

export const dateEffect = (
  next: string,
  today: string,
  displayStatus: MaterialIssueDisplayStatus,
): string => {
  if (next === '') return t.dateDialog.pickFirst;
  if (next <= today) return t.dateDialog.releaseNow;
  if (displayStatus === 'RELEASED') return t.dateDialog.backToWaiting(formatDay(next));
  return t.dateDialog.scheduled(formatDay(next));
};
