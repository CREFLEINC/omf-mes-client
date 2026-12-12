import type { components } from '@omf-mes/api-client';

import { withLeadingZero } from '../parts-iqc-inspection/form-state';
import { judgeAutomatically } from './auto-judgment';
import type { MeasurementRow } from './measurement-rows';

export type InspectionMeasurementInput = components['schemas']['InspectionMeasurementInput'];

export const DATA_TYPES = {
  numeric: 'NUMERIC',
  text: 'TEXT',
  boolean: 'BOOLEAN',
} as const;

export interface MeasurementDraft {
  judgment: string;
  value: string;
  judgmentByPerson: boolean;
}

export const EMPTY_MEASUREMENT_DRAFT: MeasurementDraft = {
  judgment: '',
  value: '',
  judgmentByPerson: false,
};

export type MeasurementDrafts = Record<string, MeasurementDraft>;

const NUMBER_PATTERN = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/;

export const toMeasurementDrafts = (rows: readonly MeasurementRow[]): MeasurementDrafts => {
  const drafts: MeasurementDrafts = {};

  for (const row of rows) {
    const stored = row.measured === null ? '' : row.measured.judgmentCode;

    drafts[row.key] = {
      judgment: stored === '' ? (judgeAutomatically(row) ?? '') : stored,
      value: storedValueOf(row),
      judgmentByPerson: stored !== '',
    };
  }

  return drafts;
};

const storedValueOf = (row: MeasurementRow): string => {
  const measured = row.measured;

  if (measured === null) return '';
  if (measured.numericValue !== null) return String(measured.numericValue);
  if (measured.textValue !== null) return measured.textValue;
  if (measured.booleanValue !== null) return String(measured.booleanValue);

  return '';
};

export const toProbe = (raw: string): MeasurementRow['measured'] => {
  const trimmed = raw.trim();
  const numeric = Number(trimmed);

  if (trimmed === '' || Number.isNaN(numeric)) return null;

  return {
    numericValue: numeric,
    textValue: null,
    booleanValue: null,
    judgmentCode: '',
    measuredAt: '',
    inspectionEquipmentId: null,
    calibrationExpired: false,
  };
};

export const withMeasuredValue = (
  row: MeasurementRow | undefined,
  draft: MeasurementDraft,
  typed: string,
): MeasurementDraft => {
  const value = row?.dataTypeCode === DATA_TYPES.numeric ? withLeadingZero(typed) : typed;
  if (draft.judgmentByPerson || row === undefined) return { ...draft, value };

  return {
    ...draft,
    value,
    judgment: judgeAutomatically({ ...row, measured: toProbe(value) }) ?? '',
  };
};

export const withJudgment = (
  row: MeasurementRow | undefined,
  draft: MeasurementDraft,
  judgment: string,
): MeasurementDraft => {
  if (judgment !== '') return { ...draft, judgment, judgmentByPerson: true };

  return withMeasuredValue(row, { ...draft, judgment: '', judgmentByPerson: false }, draft.value);
};

export const isValueInvalid = (row: MeasurementRow, draft: MeasurementDraft): boolean => {
  if (row.dataTypeCode !== DATA_TYPES.numeric) return false;

  const raw = draft.value.trim();

  return raw !== '' && !NUMBER_PATTERN.test(raw);
};

export const hasValueError = (
  rows: readonly MeasurementRow[],
  drafts: MeasurementDrafts,
): boolean => rows.some((row) => isValueInvalid(row, drafts[row.key] ?? EMPTY_MEASUREMENT_DRAFT));

export const judgedCount = (rows: readonly MeasurementRow[], drafts: MeasurementDrafts): number =>
  rows.filter((row) => (drafts[row.key] ?? EMPTY_MEASUREMENT_DRAFT).judgment !== '').length;

export const isAllJudged = (rows: readonly MeasurementRow[], drafts: MeasurementDrafts): boolean =>
  judgedCount(rows, drafts) === rows.length;

export const toMeasurementInputs = (
  rows: readonly MeasurementRow[],
  drafts: MeasurementDrafts,
  measuredAt: string,
): InspectionMeasurementInput[] =>
  rows.flatMap((row) => {
    const draft = drafts[row.key] ?? EMPTY_MEASUREMENT_DRAFT;

    if (draft.judgment === '') return [];

    return [
      {
        inspectionItemSpecId: row.inspectionItemSpecId,
        sampleNo: row.sampleNo,
        judgmentCode: draft.judgment,
        measuredAt,
        ...valueOf(row, draft),
      },
    ];
  });

const valueOf = (
  row: MeasurementRow,
  draft: MeasurementDraft,
): Partial<Pick<InspectionMeasurementInput, 'numericValue' | 'textValue' | 'booleanValue'>> => {
  const raw = draft.value.trim();

  if (raw === '') return {};

  if (row.dataTypeCode === DATA_TYPES.numeric) {
    return NUMBER_PATTERN.test(raw) ? { numericValue: Number(raw) } : {};
  }

  if (row.dataTypeCode === DATA_TYPES.boolean) {
    return raw === 'true' || raw === 'false' ? { booleanValue: raw === 'true' } : {};
  }

  return { textValue: raw };
};
