import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { formatPlantDateTime } from '../../patterns/plant-time';
import type { StatusWords } from '../../patterns/status-words';

const t = messages.equipmentFailure;

type Breakdown = components['schemas']['Breakdown'];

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

export const RECEIVED_STATUS = 'RECEIVED';
export const HANDLING_STATUS = 'HANDLING';
export const DONE_STATUS = 'DONE';

export const STOPPED_STATE = 'STOPPED';
export const ABNORMAL_STATE = 'ABNORMAL';

export const statusLabel = (code: string): string => {
  switch (code) {
    case RECEIVED_STATUS:
      return t.status.received;
    case HANDLING_STATUS:
      return t.status.handling;
    case DONE_STATUS:
      return t.status.done;
    default:
      return code;
  }
};

export const STATUS_WORDS = {
  [RECEIVED_STATUS]: 'Received',
  [HANDLING_STATUS]: 'Active',
  [DONE_STATUS]: 'Done',
} as const satisfies StatusWords;

export const OCCURRENCE_WORDS = {
  [STOPPED_STATE]: 'Stopped',
  [ABNORMAL_STATE]: 'Abnormal',
} as const satisfies StatusWords;

export const occurrenceLabel = (code: string): string => {
  switch (code) {
    case STOPPED_STATE:
      return t.occurrence.stopped;
    case ABNORMAL_STATE:
      return t.occurrence.abnormal;
    default:
      return code;
  }
};

export interface BreakdownReportView {
  breakdownId: number;
  breakdownNo: string | null;
  equipmentId: number;
  equipmentCode: string | null;
  symptom: string;
  occurrenceStateCode: string;
  stoppedAt: string | null;
  reportedAt: string;
  reporterWorkerNo: string;
  statusCode: string;
}

export interface BreakdownHandlingView {
  causeCode: string | null;
  handlingNote: string | null;
  handledAt: string | null;
  maintenanceOrderId: number | null;
}

export interface BreakdownDetailView extends BreakdownReportView {
  handling: BreakdownHandlingView;
  linkedDowntimeCount: number;
  linkedDowntimeMinutes: number | null;
  openLinkedDowntimeCount: number;
  attachmentCount: number;
}

export interface BreakdownListResult {
  items: BreakdownReportView[];
  page: PageMeta;
}

const nullable = <T>(value: T | null | undefined): T | null => value ?? null;

export const toReportView = (source: Breakdown): BreakdownReportView => ({
  breakdownId: source.breakdownId,
  breakdownNo: nullable(source.breakdownNo),
  equipmentId: source.equipmentId,
  equipmentCode: nullable(source.equipmentCode),
  symptom: source.symptom,
  occurrenceStateCode: source.occurrenceStateCode,
  stoppedAt: nullable(source.stoppedAt),
  reportedAt: source.reportedAt,
  reporterWorkerNo: source.reporterWorkerNo,
  statusCode: source.statusCode,
});

export const toDetailView = (source: Breakdown): BreakdownDetailView => ({
  ...toReportView(source),
  handling: {
    causeCode: nullable(source.handling?.causeCode),
    handlingNote: nullable(source.handling?.handlingNote),
    handledAt: nullable(source.handling?.handledAt),
    maintenanceOrderId: nullable(source.handling?.maintenanceOrderId),
  },
  linkedDowntimeCount: source.linkedDowntimeCount ?? 0,
  linkedDowntimeMinutes: nullable(source.linkedDowntimeMinutes),
  openLinkedDowntimeCount: source.openLinkedDowntimeCount ?? 0,
  attachmentCount: source.attachments?.length ?? 0,
});

export const formatMoment = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
