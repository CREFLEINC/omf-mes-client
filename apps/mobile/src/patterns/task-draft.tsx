import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useWorkWarehouseId } from './work-warehouse';
import { useWorkerSession } from './worker-session';

export interface ResumableTask {
  to: string;
  title: string;
  summary: string;
}

interface DraftEntry {
  value: unknown;
  resume: ResumableTask | null;
  warehouseId: number | null;
}

interface TaskDrafts {
  read: (key: string) => DraftEntry | undefined;
  write: (key: string, entry: DraftEntry) => void;
  clear: (key: string) => void;
  resumable: ResumableTask[];
  workerNo: string | null;
  warehouseId: number | null;
}

const TaskDraftContext = createContext<TaskDrafts | null>(null);

export const TaskDraftProvider = ({ children }: { children: ReactNode }) => {
  const { worker } = useWorkerSession();
  const workerNo = worker?.workerNo ?? null;
  const warehouseId = useWorkWarehouseId();
  const [drafts, setDrafts] = useState<Map<string, DraftEntry>>(() => new Map());
  const owner = useRef(workerNo);

  useEffect(() => {
    if (owner.current !== workerNo) {
      owner.current = workerNo;
      setDrafts(new Map());
    }
  }, [workerNo]);

  const read = useCallback((key: string) => drafts.get(key), [drafts]);

  const write = useCallback((key: string, entry: DraftEntry) => {
    setDrafts((current) => new Map(current).set(key, entry));
  }, []);

  const clear = useCallback((key: string) => {
    setDrafts((current) => {
      if (!current.has(key)) {
        return current;
      }

      const next = new Map(current);
      next.delete(key);
      return next;
    });
  }, []);

  const resumable = useMemo(
    () =>
      [...drafts.values()]
        .filter((entry) => entry.warehouseId === warehouseId)
        .map((entry) => entry.resume)
        .filter((resume): resume is ResumableTask => resume !== null),
    [drafts, warehouseId],
  );

  const value = useMemo(
    () => ({ read, write, clear, resumable, workerNo, warehouseId }),
    [clear, read, resumable, warehouseId, workerNo, write],
  );

  return <TaskDraftContext value={value}>{children}</TaskDraftContext>;
};

const useTaskDrafts = (): TaskDrafts => {
  const drafts = use(TaskDraftContext);

  if (drafts === null) {
    throw new Error('useTaskDraft는 TaskDraftProvider 안에서만 쓸 수 있습니다.');
  }

  return drafts;
};

export interface TaskDraftOptions<T> {
  to: string;
  title: string;
  summarize: (draft: T) => string | null;
}

export const useTaskDraft = <T,>(
  key: string,
  initial: T,
  options: TaskDraftOptions<T>,
): [T, (next: T | ((current: T) => T)) => void, () => void] => {
  const { read, write, clear, workerNo, warehouseId } = useTaskDrafts();
  const slot = `${workerNo ?? ''}:${String(warehouseId ?? '')}:${key}`;
  const stored = read(slot);
  const draft = stored === undefined ? initial : (stored.value as T);

  const latest = useRef(draft);
  latest.current = draft;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const initialRef = useRef(initial);

  const set = useCallback(
    (next: T | ((current: T) => T)) => {
      const value = typeof next === 'function' ? (next as (current: T) => T)(latest.current) : next;
      latest.current = value;

      const { to, title, summarize } = optionsRef.current;
      const summary = summarize(value);

      write(slot, {
        value,
        resume: summary === null ? null : { to, title, summary },
        warehouseId,
      });
    },
    [slot, warehouseId, write],
  );

  const discard = useCallback(() => {
    latest.current = initialRef.current;
    clear(slot);
  }, [clear, slot]);

  return [draft, set, discard];
};

export const useResumableTasks = (): ResumableTask[] => useTaskDrafts().resumable;
