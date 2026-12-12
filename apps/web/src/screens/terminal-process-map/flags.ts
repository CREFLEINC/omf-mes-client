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
