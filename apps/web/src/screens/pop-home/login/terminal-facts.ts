import { messages, named } from '@omf-mes/i18n';

import type { VerifiedTerminal, VerifiedWarehouse } from '../../../patterns/pop-registration';

const t = messages.workerAssignment.registration;

export const equipmentText = (terminal: VerifiedTerminal): string =>
  terminal.equipmentName ??
  terminal.equipmentCode ??
  (terminal.equipmentId === null ? t.unassigned : String(terminal.equipmentId));

export const processText = (names: readonly string[] | null): string =>
  names === null ? t.processUnknown : names.length === 0 ? t.unassigned : names.join(', ');

export const warehouseText = (warehouse: VerifiedWarehouse | null): string =>
  warehouse === null || warehouse.kind === 'unknown'
    ? t.processUnknown
    : warehouse.kind === 'unset'
      ? t.unassigned
      : named(warehouse.name, warehouse.code);
