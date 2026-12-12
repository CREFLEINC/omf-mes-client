import { messages } from '@omf-mes/i18n';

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
): SelectOption[] => selectableLookupOptions(source, selected);

export const lookupLabel = (
  source: LookupSource<LookupEntry>,
  id: string | number | null | undefined,
): string => lookupDisplayLabel(source, id);

export const pendingCodeOptions = (current: string): SelectOption[] =>
  ensureOption([{ value: '', label: messages.pendingCode.placeholder }], current);
