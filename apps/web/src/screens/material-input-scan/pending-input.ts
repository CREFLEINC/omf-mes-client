import type { ScannedMaterial } from './scan';

export interface PendingInput {
  workOrderId: number;
  material: ScannedMaterial;
  qty: string;
  failReason?: string;
}

const PENDING_KEY = 'omf-mes.material-input-scan.pending';

const isPendingInput = (value: unknown): value is PendingInput => {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  const material = item.material as Record<string, unknown> | null | undefined;

  return (
    typeof item.workOrderId === 'number' &&
    typeof item.qty === 'string' &&
    typeof material === 'object' &&
    material !== null &&
    typeof material.lotId === 'number' &&
    typeof material.itemId === 'number' &&
    typeof material.uomId === 'number' &&
    typeof material.lotNo === 'string'
  );
};

const readPendingInputs = (): PendingInput[] => {
  try {
    const raw = globalThis.localStorage.getItem(PENDING_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) ? parsed.filter(isPendingInput) : [];
  } catch {
    return [];
  }
};

export const pendingInputsOf = (workOrderId: number | null): PendingInput[] =>
  readPendingInputs().filter((one) => one.workOrderId === workOrderId);

export const writePendingInputsOf = (workOrderId: number, items: readonly PendingInput[]): void => {
  const others = readPendingInputs().filter((one) => one.workOrderId !== workOrderId);
  try {
    globalThis.localStorage.setItem(PENDING_KEY, JSON.stringify([...others, ...items]));
  } catch {}
};
