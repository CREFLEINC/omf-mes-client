import { messages } from '@omf-mes/i18n';

import { createIdempotencyKey, type OutboxDraft } from '../../patterns/outbox';
import type { InspectionItem } from './queries';

export const DAILY = 'DAILY';
export const MONTHLY = 'MONTHLY';

export const OK = 'OK';
export const NG = 'NG';

export const MEASUREMENT = 'MEASUREMENT';

export type InspectionType = typeof DAILY | typeof MONTHLY;
export type Result = typeof OK | typeof NG;

export interface Entry {
  measured?: string;
  judged?: Result;
  remarks?: string;
}

export const isMeasurement = (item: InspectionItem): boolean =>
  item.judgmentMethodCode === MEASUREMENT;

export const hasRange = (item: InspectionItem): boolean =>
  isMeasurement(item) && item.lowerLimit != null && item.upperLimit != null;

export const judgeMeasured = (item: InspectionItem, measured: string): Result | null => {
  const value = Number(measured);

  if (measured.trim() === '' || Number.isNaN(value)) {
    return null;
  }

  if (!hasRange(item)) {
    return null;
  }

  return value >= (item.lowerLimit ?? 0) && value <= (item.upperLimit ?? 0) ? OK : NG;
};

export const resultOf = (item: InspectionItem, entry: Entry | undefined): Result | null => {
  if (entry === undefined) {
    return null;
  }

  return hasRange(item) ? judgeMeasured(item, entry.measured ?? '') : (entry.judged ?? null);
};

export const itemsOfType = (items: InspectionItem[], type: InspectionType): InspectionItem[] =>
  items
    .filter((item) => item.inspectionTypeCode === type)
    .sort((left, right) => left.sequenceNo - right.sequenceNo);

export const missingRequired = (
  items: InspectionItem[],
  entries: Record<number, Entry>,
): InspectionItem | null =>
  items.find(
    (item) => item.requiredFlag && resultOf(item, entries[item.equipmentInspectionItemId]) === null,
  ) ?? null;

export interface Tally {
  ok: number;
  ng: number;
  judged: number;
}

export const tally = (items: InspectionItem[], entries: Record<number, Entry>): Tally =>
  items.reduce<Tally>(
    (total, item) => {
      const result = resultOf(item, entries[item.equipmentInspectionItemId]);

      if (result === null) {
        return total;
      }

      return {
        ok: total.ok + (result === OK ? 1 : 0),
        ng: total.ng + (result === NG ? 1 : 0),
        judged: total.judged + 1,
      };
    },
    { ok: 0, ng: 0, judged: 0 },
  );

export const needsRemarks = (counts: Tally): boolean => counts.ng > 0;

const measuredValueOf = (entry: Entry | undefined): number | null => {
  const measured = entry?.measured?.trim() ?? '';

  return measured === '' || Number.isNaN(Number(measured)) ? null : Number(measured);
};

export interface Submission {
  equipmentId: number;
  type: InspectionType;
  items: InspectionItem[];
  entries: Record<number, Entry>;
  remarks: string;
}

export const canSubmit = (submission: Submission, hasWorker: boolean): boolean => {
  if (!hasWorker || submission.items.length === 0) {
    return false;
  }

  if (missingRequired(submission.items, submission.entries) !== null) {
    return false;
  }

  return (
    !needsRemarks(tally(submission.items, submission.entries)) || submission.remarks.trim() !== ''
  );
};

export const toOutboxDraft = (
  submission: Submission,
  occurredAt: string,
  workerNo: string,
): OutboxDraft => ({
  label: messages.equipmentInspection.record,
  workerNo,
  idempotencyKey: createIdempotencyKey(),
  method: 'POST',
  path: '/maintenance/inspections',
  body: {
    equipmentId: submission.equipmentId,
    inspectionTypeCode: submission.type,
    inspectedAt: occurredAt,
    remarks: submission.remarks.trim() === '' ? null : submission.remarks.trim(),
    lines: submission.items.flatMap((item) => {
      const entry = submission.entries[item.equipmentInspectionItemId];
      const result = resultOf(item, entry);

      if (result === null) {
        return [];
      }

      return [
        {
          inspectionItemId: item.equipmentInspectionItemId,
          resultCode: result,
          measuredValue: measuredValueOf(entry),
          remarks: entry?.remarks?.trim() === '' ? null : (entry?.remarks ?? null),
        },
      ];
    }),
  },
  occurredAt,
  confirmation: 'pending',
});
