import { messages } from '@omf-mes/i18n';

import type { StatusWords } from '../../patterns/status-words';

const t = messages.gaugeCalibration;

export interface CodeOption {
  value: string;
  label: string;
}

export const CALIBRATION_TYPE_CODE = 'CALIBRATION';

export const PASS_RESULT_CODE = 'PASS';

export const PLACEHOLDER_HISTORY_TYPES: readonly CodeOption[] = [
  { value: CALIBRATION_TYPE_CODE, label: t.codes.historyType.calibration },
  { value: 'CHECK', label: t.codes.historyType.check },
];

export const PLACEHOLDER_RESULT_CODES: readonly CodeOption[] = [
  { value: PASS_RESULT_CODE, label: t.codes.result.pass },
  { value: 'FAIL', label: t.codes.result.fail },
];

export const RESULT_WORDS: StatusWords = {
  [PASS_RESULT_CODE]: 'Pass',
  FAIL: 'Fail',
};

export const PLACEHOLDER_AGENCY_TYPES: readonly CodeOption[] = [];

export const codeNote = (options: readonly CodeOption[], name: string): string | undefined =>
  options.length === 0 ? t.codes.empty(name) : t.codes.provisional;

export const codeLabel = (code: string, options: readonly CodeOption[]): string =>
  options.find((option) => option.value === code)?.label ?? code;
