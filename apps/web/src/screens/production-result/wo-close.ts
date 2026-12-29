import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest, runRequestWithResponse } from '../../patterns/request';
import { RUNNING_STATUS_CODE } from '../work-hold-register/types';
import { workStartKeys } from '../work-start/queries';
import { buildSessionEnd } from './session';

type WorkOrder = components['schemas']['WorkOrder'];
type WorkSession = components['schemas']['WorkSession'];

type WorkOrderClose = components['schemas']['WorkOrderClose'];
type WorkSessionEnd = components['schemas']['WorkSessionEnd'];
type IssuedLotRow = components['schemas']['IssuedLotRow'];

export const CLOSABLE_STATUSES: readonly string[] = ['IN_PROGRESS', 'SUSPENDED', 'COMPLETED'];

const closeKeys = {
  target: (workOrderId: number) => ['production-flow', 'close-target', workOrderId] as const,
  openLots: (workOrderId: number) => ['production-flow', 'close-open-lots', workOrderId] as const,
  sessions: (workOrderId: number) => ['production-flow', 'close-sessions', workOrderId] as const,
  issuedLots: (workOrderId: number) =>
    ['production-flow', 'close-issued-lots', workOrderId] as const,
};

export interface UninputItem {
  itemId: number;
  itemCode: string;
  itemName: string;
}

export const uninputItemsOf = (rows: readonly IssuedLotRow[]): UninputItem[] => {
  const byItem = new Map<number, IssuedLotRow[]>();
  for (const row of rows) byItem.set(row.itemId, [...(byItem.get(row.itemId) ?? []), row]);

  return [...byItem.values()].flatMap((lots) => {
    const [first] = lots;
    if (first === undefined) return [];
    const untouched =
      lots.some((lot) => lot.inputRequired) && lots.every((lot) => lot.inputState === 'NONE');

    return untouched
      ? [{ itemId: first.itemId, itemCode: first.itemCode, itemName: first.itemName }]
      : [];
  });
};

export const useCloseUninputItems = (
  workOrderId: number,
  enabled: boolean,
): UseQueryResult<UninputItem[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: closeKeys.issuedLots(workOrderId),
    enabled,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/issued-lots', {
          params: { path: { workOrderId } },
          signal,
        }),
      );

      return uninputItemsOf(data.items);
    },
  });
};

export interface CloseTarget {
  workOrder: WorkOrder;
  etag: string | null;
}

export const useCloseTarget = (
  workOrderId: number,
  enabled: boolean,
): UseQueryResult<CloseTarget> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: closeKeys.target(workOrderId),
    enabled,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const { data, response } = await runRequestWithResponse(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: {
            path: { workOrderId },
            query: { withProgress: true, withPreIssuedLots: true, withWipReconcile: true },
          },
          signal,
        }),
      );

      return { workOrder: data as WorkOrder, etag: response.headers.get('ETag') };
    },
  });
};

const OPEN_LOT_PAGE_SIZE = 100;

export interface CloseOpenLots {
  lotNos: string[];
  voidLotNos: string[];
  uncheckedCount: number;
}

export const useCloseOpenLots = (
  workOrderId: number,
  enabled: boolean,
): UseQueryResult<CloseOpenLots> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: closeKeys.openLots(workOrderId),
    enabled,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/trace/lots', {
          params: {
            query: { workOrderId, completed: false, page: 1, size: OPEN_LOT_PAGE_SIZE },
          },
          signal,
        }),
      );

      return {
        lotNos: data.items
          .filter((lot) => lot.lifecycleStatusCode === 'ACTIVE')
          .map((lot) => lot.lotNo),
        voidLotNos: data.items
          .filter((lot) => lot.lifecycleStatusCode === 'WAITING')
          .map((lot) => lot.lotNo),
        uncheckedCount: Math.max(0, data.page.total - data.items.length),
      };
    },
  });
};

export interface CloseAttempt {
  body: WorkOrderClose;
  etag: string;
}

export const useWorkOrderCloseWrite = ({
  workOrderId,
  workerNo,
  onSuccess,
}: {
  workOrderId: number;
  workerNo: string;
  onSuccess: () => void;
}): MasterWriteResult<CloseAttempt> => {
  const { client } = useApiClient();

  return useMasterWrite<CloseAttempt, components['schemas']['WorkOrder']>({
    request: (variables, headers) =>
      client.POST('/production/work-orders/{workOrderId}:close', {
        params: {
          path: { workOrderId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': variables.etag,
            'X-Worker-No': workerNo,
          },
        },
        body: variables.body,
      }),
    etagPath: null,
    // 마감한 W/O 가 POP 작업지시 목록에 「진행」으로 남지 않게 목록도 다시 받는다(omf-all-around#500).
    invalidateKeys: [['production-flow'], ['production-result'], workStartKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

export interface CloseSessionView {
  workSessionId: number;
  terminalId: number;
  terminalCode: string | null;
  workerName: string | null;
  workerNo: string | null;
  isRunning: boolean;
  equipmentId?: number;
  moldId?: number;
}

const OPEN_SESSION_PAGE_SIZE = 50;

export const useCloseSessions = (
  workOrderId: number,
  enabled: boolean,
): UseQueryResult<CloseSessionView[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: closeKeys.sessions(workOrderId),
    enabled,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/production/work-sessions', {
          params: {
            query: { open: true, workOrderId, page: 1, size: OPEN_SESSION_PAGE_SIZE },
          },
          signal,
        }),
      );

      return (data.items as WorkSession[])
        .filter((session) => (session.endedAt ?? '') === '')
        .map((session) => ({
          workSessionId: session.workSessionId,
          terminalId: session.terminalId,
          terminalCode: session.terminalCode ?? null,
          workerName: session.workerName ?? null,
          workerNo: session.workerNo ?? null,
          isRunning: session.statusCode === RUNNING_STATUS_CODE,
          ...(session.equipmentId == null ? {} : { equipmentId: session.equipmentId }),
          ...(session.moldId == null ? {} : { moldId: session.moldId }),
        }));
    },
  });
};

export interface CloseSessionPlan {
  ownSessionId: number | null;
  ownSession: CloseSessionView | null;
  blockers: CloseSessionView[];
}

export const planCloseSessions = (
  sessions: readonly CloseSessionView[],
  terminalId: number | null,
): CloseSessionPlan => {
  const own =
    sessions.find((session) => session.terminalId === terminalId && session.isRunning) ?? null;

  return {
    ownSessionId: own?.workSessionId ?? null,
    ownSession: own,
    blockers: sessions.filter((session) => session !== own),
  };
};

interface SessionEndAttempt {
  workSessionId: number;
  body: WorkSessionEnd;
}

export type CloseEndFailure = 'forbidden' | 'notFound' | 'server' | 'other';

export interface CloseSequence {
  start: (attempt: CloseAttempt, ownSessionId: number | null) => void;
  reset: () => void;
  isSaving: boolean;
  endFailure: CloseEndFailure | null;
  endError: MasterWriteResult<SessionEndAttempt>['error'];
  closeError: MasterWriteResult<CloseAttempt>['error'];
  endedButNotClosed: boolean;
}

export const useCloseSequence = ({
  workOrderId,
  workerNo,
  onClosed,
  recheckSessions,
}: {
  workOrderId: number;
  workerNo: string;
  onClosed: () => void;
  recheckSessions: () => Promise<CloseSessionPlan | null>;
}): CloseSequence => {
  const { client } = useApiClient();
  const attempt = useRef<SessionEndAttempt | null>(null);
  const pendingClose = useRef<CloseAttempt | null>(null);
  const [endedSessionId, setEndedSessionId] = useState<number | null>(null);
  const [isRechecking, setIsRechecking] = useState(false);

  const closeWrite = useWorkOrderCloseWrite({ workOrderId, workerNo, onSuccess: onClosed });
  const proceedToClose = (workSessionId: number) => {
    setEndedSessionId(workSessionId);
    if (pendingClose.current !== null) closeWrite.write(pendingClose.current);
  };
  const endWrite = useMasterWrite<SessionEndAttempt, components['schemas']['WorkSession']>({
    request: (variables, headers) =>
      client.POST('/production/work-sessions/{workSessionId}:end', {
        params: {
          path: { workSessionId: variables.workSessionId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'], 'X-Worker-No': workerNo },
        },
        body: variables.body,
      }),
    etagPath: null,
    invalidateKeys: [['production-flow', 'work-session']],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess: (session) => proceedToClose(session.workSessionId),
  });

  const endError = endWrite.error;
  const alreadyEnded = endError?.kind === 'stateLocked';
  const handled = useRef<SessionEndAttempt | null>(null);
  const recheckRef = useRef(recheckSessions);
  recheckRef.current = recheckSessions;
  const proceedRef = useRef(proceedToClose);
  proceedRef.current = proceedToClose;
  useEffect(() => {
    const current = attempt.current;
    if (!alreadyEnded || current === null || handled.current === current) return;
    handled.current = current;
    setIsRechecking(true);
    void recheckRef.current().then((plan) => {
      setIsRechecking(false);
      if (plan !== null && plan.blockers.length === 0) proceedRef.current(current.workSessionId);
    });
  }, [alreadyEnded]);

  const start = (next: CloseAttempt, ownSessionId: number | null) => {
    pendingClose.current = next;
    if (ownSessionId === null || ownSessionId === endedSessionId) {
      closeWrite.write(next);
      return;
    }
    if (attempt.current?.workSessionId !== ownSessionId) {
      attempt.current = { workSessionId: ownSessionId, body: buildSessionEnd(new Date()) };
    }
    endWrite.write(attempt.current);
  };

  const endStatus = endError !== null && 'status' in endError ? endError.status : undefined;
  const endFailure: CloseEndFailure | null =
    endError === null || alreadyEnded
      ? null
      : endStatus === 403
        ? 'forbidden'
        : endStatus === 404
          ? 'notFound'
          : endError.kind === 'validation'
            ? 'server'
            : 'other';

  return {
    start,
    reset: () => {
      attempt.current = null;
      pendingClose.current = null;
      handled.current = null;
      setEndedSessionId(null);
      setIsRechecking(false);
      endWrite.reset();
      closeWrite.reset();
    },
    isSaving: endWrite.isSaving || closeWrite.isSaving || isRechecking,
    endFailure,
    endError: endFailure === 'server' ? endError : null,
    closeError: closeWrite.error,
    endedButNotClosed: endedSessionId !== null && closeWrite.error !== null,
  };
};
