import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { workWarehouse } from './work-warehouse';

export interface Worker {
  workerNo: string;
  workerName: string;
}

export interface WorkerSession {
  worker: Worker | null;
  signIn: (worker: Worker) => void;
  signOut: () => void;
}

const WorkerSessionContext = createContext<WorkerSession | null>(null);

const RELOAD_HANDOFF_KEY = 'omf-mes:worker-through-reload';

let currentWorker: Worker | null = null;

const isWorker = (value: unknown): value is Worker =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Worker).workerNo === 'string' &&
  typeof (value as Worker).workerName === 'string';

export const keepWorkerThroughReload = () => {
  try {
    if (currentWorker === null) {
      sessionStorage.removeItem(RELOAD_HANDOFF_KEY);
    } else {
      sessionStorage.setItem(RELOAD_HANDOFF_KEY, JSON.stringify(currentWorker));
    }
  } catch {
    return;
  }
};

export const takeWorkerFromReload = (): Worker | null => {
  try {
    const raw = sessionStorage.getItem(RELOAD_HANDOFF_KEY);
    sessionStorage.removeItem(RELOAD_HANDOFF_KEY);

    if (raw === null) {
      return null;
    }

    const parsed: unknown = JSON.parse(raw);

    return isWorker(parsed) ? { workerNo: parsed.workerNo, workerName: parsed.workerName } : null;
  } catch {
    return null;
  }
};

let workerAfterReload = takeWorkerFromReload();

export const WorkerSessionProvider = ({ children }: { children: ReactNode }) => {
  const [worker, setWorker] = useState<Worker | null>(() => workerAfterReload);

  useEffect(() => {
    currentWorker = worker;
    workerAfterReload = null;
  }, [worker]);

  const signIn = useCallback((next: Worker) => {
    workWarehouse.startFor(next.workerNo);
    setWorker(next);
  }, []);

  const signOut = useCallback(() => {
    setWorker(null);
  }, []);

  const value = useMemo(() => ({ worker, signIn, signOut }), [signIn, signOut, worker]);

  return <WorkerSessionContext value={value}>{children}</WorkerSessionContext>;
};

export const useWorkerSession = (): WorkerSession => {
  const session = use(WorkerSessionContext);

  if (session === null) {
    throw new Error('useWorkerSession은 WorkerSessionProvider 안에서만 쓸 수 있습니다.');
  }

  return session;
};
