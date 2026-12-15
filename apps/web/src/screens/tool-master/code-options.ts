import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import {
  lookupDisplayLabel,
  type LookupEntry,
  type LookupSource,
  selectableLookupOptions,
} from '../../patterns/lookup-display';
import type { ToolFilters, ToolSort } from './types';
import { localName } from '../../patterns/master-name';

export type CodeValue = components['schemas']['CodeValue'];

export interface CodeOption {
  value: string;
  label: string;
}

export const CODE_GROUPS = {
  assetStatus: 'EQUIPMENT_STATUS',
  toolType: 'TOOL_TYPE',
} as const;

export const DISPOSED_STATUS_CODE = 'DISPOSED';

export const MOLD_TOOL_TYPE_CODE = 'MOLD';

export const PM_TRIGGER = {
  shot: 'SHOT',
  date: 'DATE',
  both: 'BOTH',
  none: 'NONE',
} as const;

export const PM_AXIS = {
  shot: 'SHOT',
  date: 'DATE',
} as const;

export const defaultToolFilters: ToolFilters = {
  q: '',
  plantId: '',
  toolTypeCode: '',
  guaranteedShotCountMissing: false,
  pmDueOnly: false,
  sort: 'CODE',
  includeInactive: false,
};

export const toCodeLabels = (values: readonly CodeValue[]): CodeOption[] =>
  values.map((value) => ({
    value: value.code,
    label: value.codeName.trim() === '' ? value.code : localName(value.codeName, value.nameVi),
  }));

export const toLookupEntries = (values: readonly CodeValue[]): LookupEntry[] =>
  values.map((value) => ({
    value: value.code,
    label: value.codeName.trim() === '' ? value.code : localName(value.codeName, value.nameVi),
    isActive: value.isActive,
  }));

export const codeOptionsNote = (
  source: Pick<LookupSource, 'isError' | 'isLoading'> & { entries: readonly unknown[] },
  empty: string,
  failed: string,
): string | undefined => {
  if (source.isError) return failed;
  if (source.isLoading) return undefined;

  return source.entries.length === 0 ? empty : undefined;
};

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

export const SORT_OPTIONS: readonly { value: ToolSort; label: string }[] = [
  { value: 'SHOT_USAGE_DESC', label: messages.toolMaster.filters.sort.shotUsageDesc },
  { value: 'NEXT_PM_ASC', label: messages.toolMaster.filters.sort.nextPmAsc },
  { value: 'CODE', label: messages.toolMaster.filters.sort.code },
];

export const toToolSort = (value: string): ToolSort =>
  SORT_OPTIONS.find((option) => option.value === value)?.value ?? defaultToolFilters.sort;

export const PM_TRIGGER_OPTIONS: readonly CodeOption[] = [
  { value: PM_TRIGGER.none, label: messages.toolMaster.pmTrigger.none },
  { value: PM_TRIGGER.shot, label: messages.toolMaster.pmTrigger.shot },
  { value: PM_TRIGGER.date, label: messages.toolMaster.pmTrigger.date },
  { value: PM_TRIGGER.both, label: messages.toolMaster.pmTrigger.both },
];

export const PM_CYCLE_UNIT_OPTIONS: readonly CodeOption[] = [
  { value: 'DAY', label: messages.toolMaster.pmCycleUnit.day },
  { value: 'MONTH', label: messages.toolMaster.pmCycleUnit.month },
];

export const usesDateAxis = (pmTriggerTypeCode: string): boolean =>
  pmTriggerTypeCode === PM_TRIGGER.date || pmTriggerTypeCode === PM_TRIGGER.both;

export const usesShotAxis = (pmTriggerTypeCode: string): boolean =>
  pmTriggerTypeCode === PM_TRIGGER.shot || pmTriggerTypeCode === PM_TRIGGER.both;
