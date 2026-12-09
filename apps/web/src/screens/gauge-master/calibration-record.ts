import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

type CalibrationCreate = components['schemas']['CalibrationCreate'];

const t = messages.gaugeMaster.validation;

/** 서버가 마스터의 최종 · 차기 날짜를 바꾸는 구분 — 그 밖(점검)은 이력만 남는다. */
export const CALIBRATION_HISTORY_TYPE = 'CALIBRATION';

/** 부적합 — 저장 뒤 사용 중지를 권한다. */
export const FAIL_RESULT_CODE = 'FAIL';

/**
 * 상세에서 바로 남기는 검교정 기록(2026-12-09 사용자 결정 안 B).
 * W-05-10 화면 폼에서 화면이 쓰는 칸만 옮겼다 — 기관 구분 · 허용 오차 · 사용 금지는 두지 않는다.
 */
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

/**
 * 날짜 + 주기. 달 · 해는 달력으로 더하고, 그달에 없는 날(1-31 + 1개월)은 그달 말일로 맞춘다.
 * 하루를 빼지 않는다 — 차기 예정일은 「이날까지 다시 검교정」이고 사용자가 고칠 수 있다.
 */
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

/** 기관 · 성적서 · 차기 예정일은 교정에만 싣는다 — 점검은 이력만 남는다(서버 규칙). */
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
