import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import {
  lookupDisplayLabel,
  type LookupSource,
  selectableLookupOptions,
} from '../../patterns/lookup-display';
import type { GaugeFilters } from './types';
import { localName } from '../../patterns/master-name';

export type CodeValue = components['schemas']['CodeValue'];

export interface CodeOption {
  value: string;
  label: string;
}

export const CODE_GROUPS = {
  cycleType: 'CYCLE_TYPE',
  calibrationHistoryType: 'CALIBRATION_HISTORY_TYPE',
  calibrationResult: 'CALIBRATION_RESULT',
  equipmentStatus: 'EQUIPMENT_STATUS',
  instrumentType: 'INSTRUMENT_TYPE',
} as const;

export const IN_SERVICE_STATUS_CODE = 'IN_SERVICE';

export const DISPOSED_STATUS_CODE = 'DISPOSED';

export const defaultGaugeFilters: GaugeFilters = {
  q: '',
  plantId: '',
  equipmentTypeCode: '',
  overdueOnly: false,
  status: 'active',
};

export const toCodeLabels = (values: readonly CodeValue[]): CodeOption[] =>
  values.map((value) => ({
    value: value.code,
    label: value.codeName.trim() === '' ? value.code : localName(value.codeName, value.nameVi),
  }));

export const ensureOption = (options: CodeOption[], value: string): CodeOption[] =>
  value === '' || options.some((option) => option.value === value)
    ? options
    : [...options, { value, label: value }];

export const codeLabel = (code: string, options: readonly CodeOption[]): string =>
  options.find((option) => option.value === code)?.label ?? code;

export const lookupLabel = (source: LookupSource, value: string): string =>
  lookupDisplayLabel(source, value);

export const selectableOptions = (source: LookupSource, selected: string): CodeOption[] =>
  selectableLookupOptions(source, selected);
