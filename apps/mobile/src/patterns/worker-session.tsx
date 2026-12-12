import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react';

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

export const WorkerSessionProvider = ({ children }: { children: ReactNode }) => {
  const [worker, setWorker] = useState<Worker | null>(null);

  const signIn = useCallback((next: Worker) => {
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
