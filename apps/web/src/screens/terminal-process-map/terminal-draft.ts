import type {
  ErrorItem,
  TerminalCreateWithWarehouses,
  TerminalUpdateWithWarehouses,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { SelectOption, TerminalView } from './types';

const t = messages.terminalProcessMap;
const NEW_TERMINAL_STATUS = 'RUNNING';

export interface TerminalDraft {
  terminalCode: string;
  plant: string;
  terminalTypeCode: string;
  statusCode: string;
  equipment: string;
  warehouse: string;
  warehouses: readonly SelectOption[];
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
  warehouses: [],
  equipmentLabel: '',
  warehouseLabel: '',
};

const warehouseOptionsOf = (view: TerminalView): SelectOption[] => {
  if (view.warehouses !== null && view.warehouses.length > 0) {
    return view.warehouses.map((each) => ({
      value: String(each.warehouseId),
      label: `${each.warehouseCode} ${each.warehouseName}`,
    }));
  }

  return view.warehouseId === null
    ? []
    : [
        {
          value: String(view.warehouseId),
          label: view.warehouseName ?? String(view.warehouseId),
        },
      ];
};

export const toTerminalDraft = (view: TerminalView): TerminalDraft => ({
  terminalCode: view.terminalCode,
  plant: String(view.plantId),
  terminalTypeCode: view.terminalTypeCode,
  statusCode: view.statusCode,
  equipment: view.equipmentId === null ? '' : String(view.equipmentId),
  warehouse: view.warehouseId === null ? '' : String(view.warehouseId),
  warehouses: warehouseOptionsOf(view),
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

export const warehousesToSave = (draft: TerminalDraft): readonly SelectOption[] => {
  if (draft.warehouse === '') return [];

  return draft.warehouses.some((each) => each.value === draft.warehouse)
    ? draft.warehouses
    : [{ value: draft.warehouse, label: draft.warehouseLabel }];
};

const warehouseIdsField = (
  draft: TerminalDraft,
  takesMany: boolean,
): { warehouseIds?: number[] } =>
  takesMany ? { warehouseIds: warehousesToSave(draft).map((each) => Number(each.value)) } : {};

const WAREHOUSE_ROW_FIELD = /^warehouseIds\.(\d+)$/;

export const warehouseFieldsOf = (draft: TerminalDraft): string[] => [
  'warehouseIds',
  ...warehousesToSave(draft).map((_, index) => `warehouseIds.${String(index)}`),
];

export const nameWarehouseError = (draft: TerminalDraft, item: ErrorItem): string | undefined => {
  const index = WAREHOUSE_ROW_FIELD.exec(item.field ?? '')?.[1];
  const label = index === undefined ? undefined : warehousesToSave(draft)[Number(index)]?.label;

  return label === undefined ? undefined : `${label}: ${item.message}`;
};

export const warehouseErrorOf = (fieldErrors: Record<string, string>): string | undefined => {
  const texts = Object.entries(fieldErrors)
    .filter(([field]) => field === 'warehouseId' || field.startsWith('warehouseIds'))
    .map(([, text]) => text);

  return texts.length === 0 ? undefined : texts.join('\n');
};

export const toCreateBody = (
  draft: TerminalDraft,
  takesMany = false,
): TerminalCreateWithWarehouses => ({
  terminalCode: draft.terminalCode.trim(),
  plantId: Number(draft.plant),
  terminalTypeCode: draft.terminalTypeCode.trim(),
  statusCode: NEW_TERMINAL_STATUS,
  ...equipmentField(draft),
  ...(draft.warehouse === ''
    ? {}
    : { warehouseId: Number(draft.warehouse), ...warehouseIdsField(draft, takesMany) }),
});

export const toUpdateBody = (
  draft: TerminalDraft,
  takesMany = false,
): TerminalUpdateWithWarehouses => ({
  plantId: Number(draft.plant),
  terminalTypeCode: draft.terminalTypeCode.trim(),
  statusCode: draft.statusCode.trim(),
  ...equipmentField(draft),
  warehouseId: draft.warehouse === '' ? null : Number(draft.warehouse),
  ...warehouseIdsField(draft, takesMany),
});
