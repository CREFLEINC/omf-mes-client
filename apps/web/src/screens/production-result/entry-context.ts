import { useSearchParams } from 'react-router';

import { usePopIdentity } from '../../patterns/pop-identity';
import { useWorkerSession } from '../../patterns/worker-session';

export interface ResultEntry {
  workOrderId: number | null;
  workerNo: string | null;
}

const POSITIVE_INTEGER = /^\d+$/;

const parseWorkOrderId = (value: string | null): number | null => {
  if (value === null || !POSITIVE_INTEGER.test(value)) return null;

  const parsed = Number(value);

  return parsed >= 1 ? parsed : null;
};

const parseWorkerNo = (value: string | null): string | null => {
  if (value === null) return null;

  const trimmed = value.trim();

  return trimmed === '' ? null : trimmed;
};

export const canWrite = (entry: ResultEntry): boolean => entry.workerNo !== null;

export const useResultEntry = (): ResultEntry => {
  const [searchParams] = useSearchParams();
  const identity = usePopIdentity();
  const session = useWorkerSession();

  return {
    workOrderId: parseWorkOrderId(searchParams.get('workOrderId')),
    workerNo:
      parseWorkerNo(identity.workerNo) ??
      parseWorkerNo(session?.worker.workerNo ?? null) ??
      parseWorkerNo(searchParams.get('workerNo')),
  };
};
