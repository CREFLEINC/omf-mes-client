import type { components } from '@omf-mes/api-client';
import { localName } from '../../patterns/master-name';

export type CodeValueResponse = components['schemas']['CodeValue'];

export const CODE_GROUPS = {
  overallJudgment: 'INSPECTION_RESULT_OVERALL_JUDGMENT',
  measurementJudgment: 'INSPECTION_MEASUREMENT_JUDGMENT',
  itemDataType: 'INSPECTION_ITEM_SPEC_DATA_TYPE',
  fourMChangeType: 'FOUR_M_CHANGE_TYPE',
} as const;

export interface CodeOption {
  value: string;
  label: string;
}

export const toCodeOptions = (values: readonly CodeValueResponse[]): CodeOption[] =>
  values
    .filter((value) => value.isActive)
    .slice()
    .sort((left, right) => left.displayOrder - right.displayOrder)
    .map((value) => ({
      value: value.code,
      label: value.codeName.trim() === '' ? value.code : localName(value.codeName, value.nameVi),
    }));

export const isKnownCode = (options: readonly CodeOption[], code: string): boolean =>
  code === '' || options.some((option) => option.value === code);
