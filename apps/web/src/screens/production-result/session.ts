import type { ApiClient, ApiError, components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { RUNNING_STATUS_CODE } from '../work-hold-register/types';

type Client = ApiClient['client'];
type WorkSession = components['schemas']['WorkSession'];
type WorkSessionEnd = components['schemas']['WorkSessionEnd'];

export const workSessionKeys = {
  open: (workOrderId: number, terminalId: number) =>
    ['production-flow', 'work-session', workOrderId, terminalId] as const,
};

export const OPEN_SESSION_REFRESH_MS = 10_000;

export type EndVerdict = 'wait' | 'send' | 'denied' | 'unknown' | 'none';

export interface EndDecision {
  triggered: boolean;
  isFetching: boolean;
  hasLot: boolean;
  gate: 'allowed' | 'denied' | 'unavailable' | 'unidentified' | 'checking';
  hasSession: boolean;
  isSessionAbsent: boolean;
  isSessionPending: boolean;
  hasWorkerNo: boolean;
}

export const judgeSessionEnd = (decision: EndDecision): EndVerdict => {
  if (!decision.triggered || decision.isFetching || decision.hasLot) return 'wait';

  if (decision.gate === 'denied') return 'denied';
  if (decision.gate === 'checking') return 'wait';
  if (decision.gate !== 'allowed') return 'unknown';

  if (decision.isSessionPending) return 'wait';

  if (!decision.hasSession && decision.isSessionAbsent) return 'none';

  return decision.hasSession && decision.hasWorkerNo ? 'send' : 'unknown';
};

const isOpen = (session: WorkSession): boolean =>
  session.endedAt === undefined || session.endedAt === null || session.endedAt === '';

const isRunning = (session: WorkSession): boolean => session.statusCode === RUNNING_STATUS_CODE;

export const pickOwnOpenSession = (
  items: readonly WorkSession[],
  terminalId: number,
): WorkSession | null => {
  const mine = items.filter(
    (session) => isOpen(session) && isRunning(session) && session.terminalId === terminalId,
  );

  return (
    [...mine].sort((left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt))[0] ??
    null
  );
};

const sharesEquipment = (session: WorkSession, equipmentId: number | null): boolean =>
  session.equipmentId === undefined ||
  session.equipmentId === null ||
  session.equipmentId === equipmentId;

export const pickAttachableSession = (
  items: readonly WorkSession[],
  terminalId: number,
  equipmentId: number | null,
): WorkSession | null => {
  const own = pickOwnOpenSession(items, terminalId);
  if (own !== null) return own;

  const shared = items.filter(
    (session) => isOpen(session) && isRunning(session) && sharesEquipment(session, equipmentId),
  );

  return (
    [...shared].sort(
      (left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt),
    )[0] ?? null
  );
};

export const pickSessionToEnd = (
  items: readonly WorkSession[],
  terminalId: number,
): WorkSession | null => {
  const own = pickOwnOpenSession(items, terminalId);
  if (own !== null) return own;

  const running = items.filter((session) => isOpen(session) && isRunning(session));

  return (
    [...running].sort(
      (left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt),
    )[0] ?? null
  );
};

interface OpenSessionAnswer {
  session: WorkSession | null;
  endTarget: WorkSession | null;
  isAbsent: boolean;
}

export const fetchOpenSession = async (
  client: Client,
  workOrderId: number,
  terminalId: number,
  equipmentId: number | null,
): Promise<OpenSessionAnswer> => {
  const data = await runRequest(() =>
    client.GET('/production/work-sessions', {
      params: { query: { workOrderId, open: true, size: 100 } },
    }),
  );

  return {
    session: pickAttachableSession(data.items, terminalId, equipmentId),
    endTarget: pickSessionToEnd(data.items, terminalId),
    isAbsent: !data.items.some(isOpen),
  };
};

export interface OpenWorkSession {
  session: WorkSession | null;
  endTarget: WorkSession | null;
  isAbsent: boolean;
  isPending: boolean;
  refetch: () => void;
}

export const useOpenWorkSession = (
  workOrderId: number | null,
  terminalId: number | null,
  equipmentId: number | null,
): OpenWorkSession => {
  const { client } = useApiClient();

  const isEnabled = workOrderId !== null && terminalId !== null;

  const query = useQuery({
    queryKey: workSessionKeys.open(workOrderId ?? 0, terminalId ?? 0),
    enabled: isEnabled,
    queryFn: () => {
      if (workOrderId === null || terminalId === null) {
        throw new Error('작업지시와 단말을 모르면 세션을 조회하지 않습니다.');
      }

      return fetchOpenSession(client, workOrderId, terminalId, equipmentId);
    },
    refetchInterval: OPEN_SESSION_REFRESH_MS,
  });

  return {
    session: query.data?.session ?? null,
    endTarget: query.data?.endTarget ?? null,
    isAbsent: query.isSuccess && query.data.isAbsent,
    isPending: isEnabled && (query.isPending || query.isFetching),
    refetch: () => {
      void query.refetch();
    },
  };
};

export const buildSessionEnd = (at: Date): WorkSessionEnd => ({
  endedAt: at.toISOString(),
});

export const useWorkSessionEnd = ({
  workSessionId,
  workerNo,
  onSuccess,
}: {
  workSessionId: number | null;
  workerNo: string;
  onSuccess: () => void;
}): MasterWriteResult<WorkSessionEnd> => {
  const { client } = useApiClient();

  return useMasterWrite<WorkSessionEnd, WorkSession>({
    request: (body, headers) => {
      if (workSessionId === null) throw new Error('세션이 없으면 종료를 보내지 않습니다.');

      return client.POST('/production/work-sessions/{workSessionId}:end', {
        params: {
          path: { workSessionId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'X-Worker-No': workerNo,
          },
        },
        body,
      });
    },
    etagPath: null,
    invalidateKeys: [['production-flow', 'work-session']],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

export const isRetryableEndFailure = (error: ApiError | null): boolean => {
  if (error === null) return false;
  if (error.kind === 'network') return true;

  return error.kind === 'http' && error.status >= 500;
};
