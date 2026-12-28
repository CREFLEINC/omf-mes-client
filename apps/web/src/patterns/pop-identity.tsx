import type { ManagedWarehouse } from '@omf-mes/api-client';
import { createContext, useContext, type ReactNode } from 'react';

import type { TerminalProcessRow } from './pop-registration';

export interface PopIdentity {
  terminalId: number | null;
  processes: readonly TerminalProcessRow[] | null;
  equipment: PopEquipment | null;
  workerNo: string | null;
  plantId?: number | null;
  warehouseId?: number | null;
  defaultWarehouseId?: number | null;
  warehouses?: readonly ManagedWarehouse[];
  terminalCode?: string | null;
}

export interface PopEquipment {
  equipmentId: number;
  equipmentCode: string | null;
  equipmentName: string | null;
}

export const UNKNOWN_POP_IDENTITY: PopIdentity = {
  terminalId: null,
  processes: null,
  equipment: null,
  workerNo: null,
  plantId: null,
  warehouseId: null,
  terminalCode: null,
};

export const soleProcessIdOf = (processes: readonly TerminalProcessRow[] | null): number | null => {
  if (processes === null || processes.length !== 1) return null;

  return processes[0]?.processId ?? null;
};

export const usePopProcessId = (): number | null => soleProcessIdOf(usePopIdentity().processes);

export const processRowOf = (
  processes: readonly TerminalProcessRow[] | null,
  processId: number | null,
): TerminalProcessRow | null => {
  if (processes === null || processId === null) return null;

  return processes.find((row) => row.processId === processId) ?? null;
};

const PopIdentityContext = createContext<PopIdentity>(UNKNOWN_POP_IDENTITY);

export interface PopIdentityProviderProps {
  value: PopIdentity;
  children: ReactNode;
}

export const PopIdentityProvider = ({ value, children }: PopIdentityProviderProps) => (
  <PopIdentityContext.Provider value={value}>{children}</PopIdentityContext.Provider>
);

export const usePopIdentity = (): PopIdentity => useContext(PopIdentityContext);
