import type { components } from '@omf-mes/api-client';

export type WorkerResponse = components['schemas']['Worker'];

export type VerifyResult =
  | { kind: 'unknown' }
  | { kind: 'inactive'; worker: WorkerResponse }
  | { kind: 'ok'; worker: WorkerResponse; isOtherPlant: boolean };

export const verifyWorker = (
  found: WorkerResponse | undefined,
  homePlantId: number | null,
): VerifyResult => {
  if (found === undefined) return { kind: 'unknown' };
  if (!found.isActive) return { kind: 'inactive', worker: found };

  return {
    kind: 'ok',
    worker: found,
    isOtherPlant: homePlantId !== null && found.plantId !== homePlantId,
  };
};

export const pickExact = (
  items: readonly WorkerResponse[],
  workerNo: string,
): WorkerResponse | undefined => items.find((item) => item.workerNo === workerNo.trim());
