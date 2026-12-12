import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { TerminalView } from './types';

type TerminalCreateForward = components['schemas']['TerminalCreate'];
type TerminalUpdateForward = components['schemas']['TerminalUpdate'];

const t = messages.terminalProcessMap;
const NEW_TERMINAL_STATUS = 'RUNNING';

type TerminalCreate = TerminalCreateForward;
type TerminalUpdate = TerminalUpdateForward;

export interface TerminalDraft {
  terminalCode: string;
  plant: string;
  terminalTypeCode: string;
  statusCode: string;
  equipment: string;
  warehouse: string;
  equipmentLabel: string;
  warehouseLabel: string;
}

export const EMPTY_TERMINAL: TerminalDraft = {
  terminalCode: '',
  plant: '',
  terminalTypeCode: '',
  statusCode: '',
  equipment: '',
  warehouse: '',
  equipmentLabel: '',
  warehouseLabel: '',
};

export const toTerminalDraft = (view: TerminalView): TerminalDraft => ({
  terminalCode: view.terminalCode,
  plant: String(view.plantId),
  terminalTypeCode: view.terminalTypeCode,
  statusCode: view.statusCode,
  equipment: view.equipmentId === null ? '' : String(view.equipmentId),
  warehouse: view.warehouseId === null ? '' : String(view.warehouseId),
  equipmentLabel: view.equipmentLabel ?? '',
  warehouseLabel: view.warehouseName ?? '',
});

export const POP_TYPE = 'POP';

export const equipmentLockedByWarehouse = (draft: TerminalDraft): boolean =>
  draft.terminalTypeCode === POP_TYPE && draft.warehouse !== '';

export const equipmentNeedsProcess = (draft: TerminalDraft): boolean =>
  draft.terminalTypeCode === POP_TYPE &&
  draft.equipment !== '' &&
  !equipmentLockedByWarehouse(draft);

export const processRequired = (
  draft: TerminalDraft,
  anyProcess: boolean,
  processCount: number,
): boolean => equipmentNeedsProcess(draft) && !anyProcess && processCount === 0;

const CODE_PREFIXES: Readonly<Record<string, string>> = { MOBILE: 'PDA' };

export interface CodeRule {
  prefix: string;
  digits: number;
}

export const codeUsesWarehouse = (typeCode: string): boolean =>
  typeCode === POP_TYPE || typeCode === 'MOBILE';

export const terminalCodeRule = (typeCode: string, warehouseCode = ''): CodeRule => {
  const base = CODE_PREFIXES[typeCode] ?? typeCode;
  if (!codeUsesWarehouse(typeCode) || warehouseCode === '') return { prefix: base, digits: 3 };
  return { prefix: `${base}-${warehouseCode}`, digits: 2 };
};

export const terminalCodePrefix = (typeCode: string): string => terminalCodeRule(typeCode).prefix;

export const nextTerminalCode = (
  typeCode: string,
  codes: readonly string[],
  digits = 3,
): string => {
  const pattern = new RegExp(`^${typeCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`);
  const numbers = codes
    .map((code) => pattern.exec(code)?.[1])
    .filter((value): value is string => value !== undefined)
    .map(Number);
  const next = numbers.length === 0 ? 1 : Math.max(...numbers) + 1;

  return `${typeCode}-${String(next).padStart(digits, '0')}`;
};

export type TerminalErrors = Partial<Record<keyof TerminalDraft, string>>;

export const validateTerminal = (draft: TerminalDraft, isNew: boolean): TerminalErrors => {
  const errors: TerminalErrors = {};

  if (isNew && draft.terminalCode.trim() === '') errors.terminalCode = t.terminal.requiredCode;
  if (draft.plant === '') errors.plant = t.terminal.requiredPlant;
  if (draft.terminalTypeCode.trim() === '') errors.terminalTypeCode = t.terminal.requiredType;
  if (!isNew && draft.statusCode.trim() === '') errors.statusCode = t.terminal.requiredStatus;

  return errors;
};

export const hasTerminalErrors = (errors: TerminalErrors): boolean =>
  Object.keys(errors).length > 0;

const equipmentField = (draft: TerminalDraft): { equipmentId: number | null } => ({
  equipmentId:
    draft.equipment === '' || equipmentLockedByWarehouse(draft) ? null : Number(draft.equipment),
});

export const toCreateBody = (draft: TerminalDraft): TerminalCreate => ({
  terminalCode: draft.terminalCode.trim(),
  plantId: Number(draft.plant),
  terminalTypeCode: draft.terminalTypeCode.trim(),
  statusCode: NEW_TERMINAL_STATUS,
  ...equipmentField(draft),
  ...(draft.warehouse === '' ? {} : { warehouseId: Number(draft.warehouse) }),
});

export const toUpdateBody = (draft: TerminalDraft): TerminalUpdate => ({
  plantId: Number(draft.plant),
  terminalTypeCode: draft.terminalTypeCode.trim(),
  statusCode: draft.statusCode.trim(),
  ...equipmentField(draft),
  warehouseId: draft.warehouse === '' ? null : Number(draft.warehouse),
});
