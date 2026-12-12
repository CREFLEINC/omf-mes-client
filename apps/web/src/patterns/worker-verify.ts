import type { components } from '@omf-mes/api-client';

type Worker = components['schemas']['Worker'];

export type VerifyResult =
  | { kind: 'unknown' }
  | { kind: 'inactive' }
  | {
      kind: 'ok';
      worker: Worker;
      isOtherPlant: boolean;
    };

export const pickExact = (items: readonly Worker[], workerNo: string): Worker | undefined =>
  items.find((item) => item.workerNo === workerNo.trim());

export const verifyWorker = (
  items: readonly Worker[],
  workerNo: string,
  homePlantId: number | null,
): VerifyResult => {
  const found = pickExact(items, workerNo);

  if (found === undefined) return { kind: 'unknown' };
  if (!found.isActive) return { kind: 'inactive' };

  return {
    kind: 'ok',
    worker: found,
    isOtherPlant: homePlantId !== null && found.plantId !== homePlantId,
  };
};
