import { useSearchParams } from 'react-router';

import { usePopIdentity } from '../../patterns/pop-identity';
import { useWorkerSession } from '../../patterns/worker-session';

export interface WorkHoldEntry {
  workOrderId: number | null;
  workerNo: string | null;
}

export const parseWorkOrderId = (value: string | null): number | null => {
  if (value === null || !/^\d+$/.test(value)) return null;

  const parsed = Number(value);

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

export const parseWorkerNo = (value: string | null): string | null => {
  if (value === null) return null;

  const trimmed = value.trim();

  return trimmed === '' ? null : trimmed;
};

export const useWorkHoldEntry = (): WorkHoldEntry => {
  const [searchParams] = useSearchParams();
  const { workerNo: identityWorkerNo } = usePopIdentity();
  const workerSession = useWorkerSession();

  return {
    workOrderId: parseWorkOrderId(searchParams.get('workOrderId')),
    workerNo:
      parseWorkerNo(identityWorkerNo) ??
      parseWorkerNo(workerSession?.worker.workerNo ?? null) ??
      parseWorkerNo(searchParams.get('workerNo')),
  };
};
