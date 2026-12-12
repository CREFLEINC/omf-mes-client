import type { ChannelFilters, EquipmentFilters } from './types';

export interface CodeOption {
  value: string;
  label: string;
}

export const defaultEquipmentFilters: EquipmentFilters = { q: '', plantId: '' };

export const defaultChannelFilters: ChannelFilters = {
  includeInactive: false,
  unmappedOnly: false,
};

export const codeLabel = (code: string, options: readonly CodeOption[]): string =>
  options.find((option) => option.value === code)?.label ?? code;
