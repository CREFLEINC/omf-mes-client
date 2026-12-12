import type { components } from '@omf-mes/api-client';
import { formatPlantDateTime } from '../../patterns/plant-time';

type Notice = components['schemas']['Notice'];
type NoticeAcknowledgement = components['schemas']['NoticeAcknowledgement'];

export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface NoticeView {
  noticeId: number;
  title: string;
  body: string;
  statusCode: string;
  scopeCode: string;
  startDate: string;
  endDate: string | null;
  acknowledgeRequired: boolean;
  acknowledgedCount: number;
  targetCount: number | null;
  publishedAt: string | null;
  targetWorkOrderId: number | null;
  targetWorkOrderNo: string | null;
}

export interface NoticeListResult {
  items: NoticeView[];
  page: PageMeta;
}

export type AckState = 'done' | 'opened' | 'pending';

export interface AckView {
  key: string;
  who: string;
  state: AckState;
  at: string | null;
  isWorker: boolean;
}

export interface AckListResult {
  items: AckView[];
  page: PageMeta;
}

const nullable = <T>(value: T | null | undefined): T | null => value ?? null;

export const toNoticeView = (source: Notice): NoticeView => ({
  noticeId: source.noticeId,
  title: source.title,
  body: source.body ?? '',
  statusCode: source.statusCode,
  scopeCode: source.scopeCode,
  startDate: source.startDate,
  endDate: nullable(source.endDate),
  acknowledgeRequired: source.acknowledgeRequired ?? false,
  acknowledgedCount: source.acknowledgedCount ?? 0,
  targetCount: nullable(source.targetCount),
  publishedAt: nullable(source.publishedAt),
  targetWorkOrderId: nullable(source.targetWorkOrderId),
  targetWorkOrderNo: nullable(source.targetWorkOrderNo),
});

export const toAckState = (source: NoticeAcknowledgement): AckState => {
  if (source.acknowledged) return 'done';

  return (source.acknowledgedAt ?? null) === null ? 'pending' : 'opened';
};

export const toAckView = (source: NoticeAcknowledgement): AckView => {
  const workerNo = nullable(source.workerNo);
  const workerName = nullable(source.workerName);
  const isWorker = workerNo !== null;

  return {
    key: isWorker ? `w:${workerNo ?? ''}` : `u:${String(source.userId)}`,
    who: isWorker ? (workerName ?? workerNo ?? '') : source.userName,
    state: toAckState(source),
    at: nullable(source.acknowledgedAt),
    isWorker,
  };
};

export const formatMoment = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};

export const formatPeriod = (start: string, end: string | null, noEnd: string): string =>
  end === null ? `${start} ~ ${noEnd}` : `${start} ~ ${end}`;
