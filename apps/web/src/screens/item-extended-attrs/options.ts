import {
  lookupDisplayLabel,
  type LookupSource,
  selectableLookupOptions,
} from '../../patterns/lookup-display';
import type { LookupEntry, SelectOption } from './types';

export const ensureOption = (options: SelectOption[], value: string): SelectOption[] =>
  value === '' || options.some((option) => option.value === value)
    ? options
    : [...options, { value, label: value }];

export const selectableOptions = (
  source: LookupSource<LookupEntry>,
  selected: string,
  include?: (entry: LookupEntry) => boolean,
): SelectOption[] => selectableLookupOptions(source, selected, include);

export const lookupLabel = (
  entries: LookupEntry[],
  id: number | null | undefined,
  isLoading = false,
  isError = false,
): string => lookupDisplayLabel({ entries, isLoading, isError }, id);

export interface CodeValueOption {
  code: string;
  codeName: string;
}

export const codeValueName = (
  options: readonly CodeValueOption[] | undefined,
  code: string,
): string => {
  const found = options?.find((option) => option.code === code);

  return found === undefined || found.codeName === '' ? code : found.codeName;
};
