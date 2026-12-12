import { messages } from '@omf-mes/i18n';

const t = messages.equipmentFailure;

export interface CodeOption {
  value: string;
  label: string;
}

export const PLACEHOLDER_CAUSE_CODES: readonly CodeOption[] = [];

export const causeNote = (): string =>
  PLACEHOLDER_CAUSE_CODES.length === 0 ? t.codes.causeEmpty : t.codes.provisional;

export const codeLabel = (code: string): string =>
  PLACEHOLDER_CAUSE_CODES.find((option) => option.value === code)?.label ?? code;
