import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

type CalibrationCreate = components['schemas']['CalibrationCreate'];

const t = messages.gaugeMaster.validation;

export const CALIBRATION_HISTORY_TYPE = 'CALIBRATION';

export const FAIL_RESULT_CODE = 'FAIL';

export interface CalibrationRecordDraft {
  performedOn: string;
  historyTypeCode: string;
  resultCode: string;
  nextDueOn: string;
  agencyName: string;
  certificateNo: string;
  remarks: string;
}

export type RecordErrors = Partial<Record<keyof CalibrationRecordDraft, string>>;

export const emptyRecordDraft = (today: string): CalibrationRecordDraft => ({
  performedOn: today,
  historyTypeCode: CALIBRATION_HISTORY_TYPE,
  resultCode: '',
  nextDueOn: '',
  agencyName: '',
  certificateNo: '',
  remarks: '',
});

const pad = (value: number): string => String(value).padStart(2, '0');

export const addCycle = (
  isoDate: string,
  interval: number | null | undefined,
  unitCode: string | null | undefined,
): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (match === null || interval == null || interval <= 0 || unitCode == null) return '';

  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];

  if (unitCode === 'DAY' || unitCode === 'WEEK') {
    const date = new Date(Date.UTC(year, month, day + interval * (unitCode === 'WEEK' ? 7 : 1)));
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  }

  const months = unitCode === 'MONTH' ? interval : unitCode === 'YEAR' ? interval * 12 : null;
  if (months === null) return '';

  const target = new Date(Date.UTC(year, month + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();

  return `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(Math.min(day, lastDay))}`;
};

export const validateRecord = (draft: CalibrationRecordDraft): RecordErrors => {
  const errors: RecordErrors = {};

  if (draft.performedOn === '') errors.performedOn = t.performedOnRequired;
  if (draft.historyTypeCode === '') errors.historyTypeCode = t.historyTypeRequired;
  if (draft.resultCode === '') errors.resultCode = t.resultRequired;
  if (draft.nextDueOn !== '' && draft.performedOn !== '' && draft.nextDueOn < draft.performedOn) {
    errors.nextDueOn = t.nextDueBeforePerformed;
  }

  return errors;
};

const optional = (value: string): string | undefined => {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export const toRecordBody = (
  equipmentId: number,
  draft: CalibrationRecordDraft,
): CalibrationCreate => {
  const isCalibration = draft.historyTypeCode === CALIBRATION_HISTORY_TYPE;
  const agencyName = optional(draft.agencyName);
  const certificateNo = optional(draft.certificateNo);
  const remarks = optional(draft.remarks);

  return {
    equipmentId,
    historyTypeCode: draft.historyTypeCode,
    performedOn: draft.performedOn,
    resultCode: draft.resultCode,
    ...(isCalibration && agencyName !== undefined ? { agencyName } : {}),
    ...(isCalibration && certificateNo !== undefined ? { certificateNo } : {}),
    ...(isCalibration && draft.nextDueOn !== '' ? { nextDueOn: draft.nextDueOn } : {}),
    ...(remarks === undefined ? {} : { remarks }),
    blocksUse: false,
  };
};
