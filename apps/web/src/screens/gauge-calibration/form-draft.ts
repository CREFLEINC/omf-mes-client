import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { CALIBRATION_TYPE_CODE, PASS_RESULT_CODE } from './code-options';
import { isCalendarDate } from './filters';

const t = messages.gaugeCalibration;

type CalibrationCreate = components['schemas']['CalibrationCreate'];

export interface CalibrationDraft {
  equipment: string;
  historyTypeCode: string;
  performedOn: string;
  resultCode: string;
  certificateNo: string;
  agencyTypeCode: string;
  agencyName: string;
  nextDueOn: string;
  toleranceNote: string;
  remarks: string;
  blocksUse: boolean;
}

export const EMPTY_DRAFT: CalibrationDraft = {
  equipment: '',
  historyTypeCode: '',
  performedOn: '',
  resultCode: '',
  certificateNo: '',
  agencyTypeCode: '',
  agencyName: '',
  nextDueOn: '',
  toleranceNote: '',
  remarks: '',
  blocksUse: false,
};

export const isCalibrationType = (draft: CalibrationDraft): boolean =>
  draft.historyTypeCode === CALIBRATION_TYPE_CODE;

export const updatesMaster = (draft: CalibrationDraft): boolean =>
  isCalibrationType(draft) && draft.resultCode === PASS_RESULT_CODE;

export type DraftErrors = Partial<Record<keyof CalibrationDraft, string>>;

export const validateDraft = (draft: CalibrationDraft): DraftErrors => {
  const errors: DraftErrors = {};

  if (draft.equipment === '') errors.equipment = t.form.requiredEquipment;
  if (draft.historyTypeCode === '') errors.historyTypeCode = t.form.requiredHistoryType;
  if (draft.resultCode === '') errors.resultCode = t.form.requiredResult;

  if (draft.performedOn === '') {
    errors.performedOn = t.form.requiredPerformedOn;
  } else if (!isCalendarDate(draft.performedOn)) {
    errors.performedOn = t.form.invalidPerformedOn;
  }

  if (draft.nextDueOn !== '') {
    if (!isCalendarDate(draft.nextDueOn)) {
      errors.nextDueOn = t.form.invalidNextDueOn;
    } else if (draft.performedOn !== '' && draft.nextDueOn < draft.performedOn) {
      errors.nextDueOn = t.form.nextDueBeforePerformed;
    }
  }

  return errors;
};

export const hasErrors = (errors: DraftErrors): boolean => Object.keys(errors).length > 0;

const optionalText = (value: string): string | undefined => {
  const trimmed = value.trim();

  return trimmed === '' ? undefined : trimmed;
};

export const toCreateBody = (draft: CalibrationDraft): CalibrationCreate => {
  const calibrationOnly = isCalibrationType(draft);

  return {
    equipmentId: Number(draft.equipment),
    historyTypeCode: draft.historyTypeCode,
    performedOn: draft.performedOn,
    resultCode: draft.resultCode,
    ...(calibrationOnly
      ? {
          ...(optionalText(draft.certificateNo) === undefined
            ? {}
            : { certificateNo: optionalText(draft.certificateNo) }),
          ...(optionalText(draft.agencyTypeCode) === undefined
            ? {}
            : { agencyTypeCode: optionalText(draft.agencyTypeCode) }),
          ...(optionalText(draft.agencyName) === undefined
            ? {}
            : { agencyName: optionalText(draft.agencyName) }),
          ...(draft.nextDueOn === '' ? {} : { nextDueOn: draft.nextDueOn }),
          ...(optionalText(draft.toleranceNote) === undefined
            ? {}
            : { toleranceNote: optionalText(draft.toleranceNote) }),
        }
      : {}),
    ...(optionalText(draft.remarks) === undefined ? {} : { remarks: optionalText(draft.remarks) }),
    blocksUse: draft.blocksUse,
  };
};
