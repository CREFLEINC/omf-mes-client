import { type LookupSource, selectableLookupOptions } from '../../patterns/lookup-display';
import type { LookupEntry } from './types';

export interface CodeOption {
  value: string;
  label: string;
}

export { defaultWarehouseFilters } from '../../patterns/warehouse-filter-bar';

export const CODE_GROUPS = {
  warehouseType: 'WAREHOUSE_TYPE',
  reissueReason: 'REISSUE_REASON',
} as const;

export const codeLabel = (code: string, options: readonly CodeOption[]): string =>
  options.find((option) => option.value === code)?.label ?? code;

export const ensureOption = (options: CodeOption[], value: string): CodeOption[] =>
  value === '' || options.some((option) => option.value === value)
    ? options
    : [...options, { value, label: value }];

export const selectableOptions = (
  source: LookupSource<LookupEntry>,
  selected: string,
): CodeOption[] => selectableLookupOptions(source, selected);
