import { messages } from '@omf-mes/i18n';

import { type LookupSource, selectableLookupOptions } from '../../patterns/lookup-display';
import type { LookupEntry, PlanFilters, SelectOption } from './types';

export const DEFAULT_PLAN_FILTERS: PlanFilters = {
  q: '',
  inspectionTypeCode: '',
  itemId: '',
  includeInactive: false,
  inactiveOnly: false,
  versionStatus: '',
};

export const INSPECTION_TYPE_OPTIONS: SelectOption[] = [
  { value: 'IQC', label: messages.inspectionStandard.values.inspectionTypes.iqc },
  { value: 'PQC', label: messages.inspectionStandard.values.inspectionTypes.pqc },
  { value: 'OQC', label: messages.inspectionStandard.values.inspectionTypes.oqc },
];

export const FULL_INSPECTION = 'FULL_INSPECTION';

export const AQL_SAMPLING = 'AQL';

export const SAMPLING_METHOD_OPTIONS: SelectOption[] = [
  {
    value: FULL_INSPECTION,
    label: messages.inspectionStandard.values.samplingMethods.fullInspection,
  },
  {
    value: 'SAMPLE_BY_UNIT',
    label: messages.inspectionStandard.values.samplingMethods.sampleByUnit,
  },
  { value: 'SAMPLE_BY_LOT', label: messages.inspectionStandard.values.samplingMethods.sampleByLot },
  { value: AQL_SAMPLING, label: messages.inspectionStandard.values.samplingMethods.aql },
];

export const AQL_VALUE_OPTIONS: SelectOption[] = [
  '0.01',
  '0.015',
  '0.025',
  '0.04',
  '0.065',
  '0.1',
  '0.15',
  '0.25',
  '0.4',
  '0.65',
  '1',
  '1.5',
  '2.5',
  '4',
  '6.5',
  '10',
].map((value) => ({ value, label: value }));

export const DEFAULT_AQL_LEVEL = 'G-II';
export const AQL_LEVEL_OPTIONS: SelectOption[] = [
  'G-I',
  'G-II',
  'G-III',
  'S-1',
  'S-2',
  'S-3',
  'S-4',
].map((value) => ({ value, label: messages.inspectionStandard.values.aqlLevels[value] ?? value }));

export const INSPECTION_FREQUENCY_CODE_GROUP = 'INSPECTION_FREQUENCY';

export const FREQUENCY_INTERVAL_UOM_CODE_GROUP = 'INSPECTION_FREQUENCY_INTERVAL_UOM';

export const BOOLEAN_DATA_TYPE = 'BOOLEAN';

export const DATA_TYPE_CODE_GROUP = 'INSPECTION_ITEM_SPEC_DATA_TYPE';

export const INSPECTION_METHOD_CODE_GROUP = 'INSPECTION_ITEM_SPEC_METHOD';

export const INSTRUMENT_TYPE_CODE_GROUP = 'INSTRUMENT_TYPE';

export const PACKAGING_UOM_CODES: ReadonlySet<string> = new Set(['BAG', 'BOX', 'PLT']);

export const inspectionTypeLabel = (code: string): string =>
  INSPECTION_TYPE_OPTIONS.find((option) => option.value === code)?.label ?? code;

export const ensureOption = (options: SelectOption[], value: string): SelectOption[] =>
  value === '' || options.some((option) => option.value === value)
    ? options
    : [...options, { value, label: value }];

export const selectableOptions = (
  source: LookupSource<LookupEntry>,
  selected: string,
): SelectOption[] => selectableLookupOptions(source, selected);
