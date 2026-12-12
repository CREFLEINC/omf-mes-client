import { messages } from '@omf-mes/i18n';

import { createIdempotencyKey, type OutboxDraft } from '../../patterns/outbox';
import type { CapturedPhoto } from '../../patterns/photo-capture';

export type OccurrenceState = 'STOPPED' | 'ABNORMAL';

export const stoppedAtOf = (hourMinute: string, occurredAt: string): string | null => {
  const match = /^(\d{2}):(\d{2})$/.exec(hourMinute);

  if (match === null) {
    return null;
  }

  const reported = new Date(occurredAt);
  const at = new Date(occurredAt);
  at.setHours(Number(match[1]), Number(match[2]), 0, 0);

  if (at.getTime() > reported.getTime()) {
    at.setDate(at.getDate() - 1);
  }

  return at.toISOString();
};

export interface FailureReport {
  equipmentId: number;
  symptom: string;
  occurrenceState: OccurrenceState;
  stoppedAt: string | null;
  notifyAssignee: boolean;
}

export interface ReportValidity {
  canSubmit: boolean;
  symptomMissing: boolean;
}

export const validateReport = (draft: Partial<FailureReport>): ReportValidity => {
  const symptomMissing = (draft.symptom ?? '').trim() === '';

  return {
    symptomMissing,
    canSubmit:
      draft.equipmentId !== undefined && !symptomMissing && draft.occurrenceState !== undefined,
  };
};

export const toOutboxDraft = (
  report: FailureReport,
  occurredAt: string,
  reportId: string,
  workerNo: string,
): OutboxDraft => ({
  id: reportId,
  label: messages.equipmentFailureReport.record.report,
  batchId: reportId,
  workerNo,
  idempotencyKey: createIdempotencyKey(),
  method: 'POST',
  path: '/maintenance/breakdowns',
  body: {
    equipmentId: report.equipmentId,
    symptom: report.symptom.trim(),
    occurrenceStateCode: report.occurrenceState,
    stoppedAt: report.stoppedAt === null ? null : stoppedAtOf(report.stoppedAt, occurredAt),
    reportedAt: occurredAt,
    notifyAssignee: report.notifyAssignee,
  },
  occurredAt,
  confirmation: 'pending',
});

export const scanMissOf = (
  scanned: string | null,
  loaded: boolean,
  selectedCode: string | undefined,
): string | null => (scanned !== null && loaded && selectedCode !== scanned ? scanned : null);

export const MAX_PHOTOS = 3;

export const PHOTO_QUEUE_LIMIT_BYTES = 4 * 1024 * 1024;

export const toPhotoDrafts = (
  photos: CapturedPhoto[],
  body: OutboxDraft,
  occurredAt: string,
  reportId: string,
): OutboxDraft[] =>
  photos.map((photo, index) => ({
    id: `${reportId}-photo-${String(index)}`,
    label: messages.equipmentFailureReport.record.photo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: '/maintenance/breakdowns/:breakdownId/attachments',
    body: null,
    file: { fileName: photo.fileName, mimeType: photo.mimeType, data: photo.data },
    pathFrom: {
      entryId: reportId,
      field: 'breakdownId',
      token: ':breakdownId',
    },
    batchId: body.batchId,
    workerNo: body.workerNo,
    occurredAt,
    confirmation: 'pending',
  }));
