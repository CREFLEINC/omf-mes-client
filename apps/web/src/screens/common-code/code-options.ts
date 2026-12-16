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
  source: LookupSource<LookupEntry>,
  id: number | null | undefined,
): string => lookupDisplayLabel(source, id);
