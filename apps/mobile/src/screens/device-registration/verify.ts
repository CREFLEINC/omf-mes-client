import type { Worker } from '../../patterns/worker-session';
import type { WorkerEntry } from './directory';

export type SignInResult =
  { kind: 'ok'; worker: Worker } | { kind: 'unknown' } | { kind: 'no-directory' };

export const verifyWorkerNo = (directory: WorkerEntry[] | null, workerNo: string): SignInResult => {
  if (directory === null) {
    return { kind: 'no-directory' };
  }

  const found = directory.find((entry) => entry.workerNo === workerNo);

  return found === undefined ? { kind: 'unknown' } : { kind: 'ok', worker: found };
};

export const autoSignInOf = (directory: WorkerEntry[] | null, workerNo: string): Worker | null => {
  if (directory === null || workerNo === '') {
    return null;
  }

  const found = directory.find((entry) => entry.workerNo === workerNo);

  if (found === undefined) {
    return null;
  }

  const longer = directory.some(
    (entry) => entry.workerNo !== workerNo && entry.workerNo.startsWith(workerNo),
  );

  return longer ? null : found;
};

export const isDeadEnd = (directory: WorkerEntry[] | null, workerNo: string): boolean => {
  if (directory === null || directory.length === 0 || workerNo === '') {
    return false;
  }

  const shortest = Math.min(...directory.map((entry) => entry.workerNo.length));

  return (
    workerNo.length >= shortest && !directory.some((entry) => entry.workerNo.startsWith(workerNo))
  );
};
