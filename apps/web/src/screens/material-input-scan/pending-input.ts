import type { components } from '@omf-mes/api-client';

import { toMaterialConsumption } from './post-request';
import type { ScannedMaterial } from './scan';

type MaterialConsumptionCreate = components['schemas']['MaterialConsumptionCreate'];

export interface PendingInput {
  id: string;
  workOrderId: number;
  workerNo: string;
  workSessionId: number | null;
  material: ScannedMaterial;
  qty: string;
  scannedAt: string;
}

const PENDING_KEY = 'omf-mes.material-input-scan.pending';

const isPendingInput = (value: unknown): value is PendingInput => {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  const material = item.material as Record<string, unknown> | null | undefined;

  return (
    typeof item.id === 'string' &&
    typeof item.workOrderId === 'number' &&
    typeof item.workerNo === 'string' &&
    item.workerNo !== '' &&
    typeof item.qty === 'string' &&
    typeof item.scannedAt === 'string' &&
    typeof material === 'object' &&
    material !== null &&
    typeof material.lotId === 'number' &&
    typeof material.itemId === 'number' &&
    typeof material.uomId === 'number' &&
    typeof material.lotNo === 'string'
  );
};

export const readPendingInputs = (): PendingInput[] => {
  try {
    const raw = globalThis.localStorage.getItem(PENDING_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) ? parsed.filter(isPendingInput) : [];
  } catch {
    return [];
  }
};

const writePendingInputs = (items: readonly PendingInput[]): void => {
  try {
    globalThis.localStorage.setItem(PENDING_KEY, JSON.stringify(items));
  } catch {
  }
};

export const savePendingInput = (item: PendingInput): void => {
  writePendingInputs([...readPendingInputs().filter((one) => one.id !== item.id), item]);
};

export const removePendingInput = (id: string): void => {
  writePendingInputs(readPendingInputs().filter((one) => one.id !== id));
};

export const toPendingBody = (item: PendingInput): MaterialConsumptionCreate | null =>
  toMaterialConsumption(
    item.workOrderId,
    item.material,
    { [item.material.lotId]: item.qty },
    new Date(item.scannedAt),
    item.workSessionId,
  );

let counter = 0;

export const newPendingId = (): string => {
  counter += 1;

  return `${String(Date.now())}-${String(counter)}`;
};
