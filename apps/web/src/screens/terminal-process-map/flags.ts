import { messages } from '@omf-mes/i18n';

const t = messages.terminalProcessMap;

export const FLAG_KEYS = [
  'canStartWork',
  'canCompleteWork',
  'canCloseWorkOrder',
  'canInputMaterial',
  'canInputResult',
  'canInputInspection',
  'canPrintLabel',
  'canCancelInput',
  'canReturnMaterial',
] as const;

export type FlagKey = (typeof FLAG_KEYS)[number];

export const flagLabel = (key: FlagKey): string => t.flags[key];

export const ALL_CLOSED: Record<FlagKey, boolean> = {
  canStartWork: false,
  canCompleteWork: false,
  canCloseWorkOrder: false,
  canInputMaterial: false,
  canInputResult: false,
  canInputInspection: false,
  canPrintLabel: false,
  canCancelInput: false,
  canReturnMaterial: false,
};

export const OPEN_BY_DEFAULT: readonly FlagKey[] = ['canCloseWorkOrder'];

export type FlagBundle = 'all' | 'input' | 'noInput' | 'custom';

const INPUT_FLAG_KEYS: readonly FlagKey[] = ['canInputMaterial', 'canCancelInput'];

export const BUNDLE_FLAGS: Record<Exclude<FlagBundle, 'custom'>, readonly FlagKey[]> = {
  all: FLAG_KEYS,
  input: INPUT_FLAG_KEYS,
  noInput: FLAG_KEYS.filter((key) => !INPUT_FLAG_KEYS.includes(key)),
};

export const FLAG_BUNDLES: readonly FlagBundle[] = ['all', 'input', 'noInput', 'custom'];

export const bundleOf = (flags: Record<FlagKey, boolean>): FlagBundle => {
  const matched = (['all', 'input', 'noInput'] as const).find((bundle) =>
    FLAG_KEYS.every((key) => flags[key] === BUNDLE_FLAGS[bundle].includes(key)),
  );
  return matched ?? 'custom';
};
