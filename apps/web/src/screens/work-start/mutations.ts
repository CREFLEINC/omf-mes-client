import { messages } from '@omf-mes/i18n';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { ApiRequestError } from '../../patterns/request';
import { workStartKeys } from './queries';
import type {
  WorkSession,
  WorkSessionCreate,
  WorkSessionEventCreate,
  WorkSessionWorker,
} from './types';

const RESUME_EVENT_TYPE_CODE = 'RESUME';

const KNOWN_FIELDS: readonly string[] = [];

export interface StartWorkOptions {
  workerNo: string;
  onSuccess: (session: WorkSession) => void;
}

export const useStartWork = ({
  workerNo,
  onSuccess,
}: StartWorkOptions): MasterWriteResult<WorkSessionCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<WorkSessionCreate, WorkSession>({
    request: (body, headers) =>
      client.POST('/production/work-sessions', {
        params: {
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'X-Worker-No': workerNo,
          },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [workStartKeys.all],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

export interface ResumeWorkOptions {
  workSessionId: number | null;
  workerNo: string;
  onSuccess: () => void;
}

export const useResumeWork = ({
  workSessionId,
  workerNo,
  onSuccess,
}: ResumeWorkOptions): MasterWriteResult<WorkSessionEventCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<WorkSessionEventCreate, unknown>({
    request: (body, headers) => {
      if (workSessionId === null) {
        throw new ApiRequestError({
          kind: 'validation',
          errors: [
            {
              scope: 'screen',
              code: 'RESUME_SESSION_UNKNOWN',
              message: messages.workStart.resume.sessionNotFound,
            },
          ],
        });
      }

      return client.POST('/production/work-sessions/{workSessionId}/events', {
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
    invalidateKeys: [workStartKeys.all],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: () => {
      onSuccess();
    },
  });
};

export const toResumeBody = (occurredAt: string): WorkSessionEventCreate => ({
  eventTypeCode: RESUME_EVENT_TYPE_CODE,
  occurredAt,
});

export interface SessionWorkerWriteOptions {
  workSessionId: number | null;
  workerNo: string;
  onSuccess: (worker: WorkSessionWorker) => void;
}

const sessionUnknown = (): ApiRequestError =>
  new ApiRequestError({
    kind: 'validation',
    errors: [
      {
        scope: 'screen',
        code: 'SESSION_UNKNOWN',
        message: messages.workStart.resume.sessionNotFound,
      },
    ],
  });

export const useJoinSession = ({
  workSessionId,
  workerNo,
  onSuccess,
}: SessionWorkerWriteOptions): MasterWriteResult<{ workerId: number; joinedAt: string }> => {
  const { client } = useApiClient();

  return useMasterWrite<{ workerId: number; joinedAt: string }, WorkSessionWorker>({
    request: (body, headers) => {
      if (workSessionId === null) throw sessionUnknown();

      return client.POST('/production/work-sessions/{workSessionId}/workers', {
        params: {
          path: { workSessionId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'], 'X-Worker-No': workerNo },
        },
        body,
      });
    },
    etagPath: null,
    invalidateKeys: [workStartKeys.all],
    knownFields: KNOWN_FIELDS,
    onSuccess,
  });
};

export const useLeaveSession = ({
  workSessionId,
  workerNo,
  onSuccess,
}: SessionWorkerWriteOptions): MasterWriteResult<{
  workSessionWorkerId: number;
  leftAt: string;
}> => {
  const { client } = useApiClient();

  return useMasterWrite<{ workSessionWorkerId: number; leftAt: string }, WorkSessionWorker>({
    request: ({ workSessionWorkerId, leftAt }, headers) => {
      if (workSessionId === null) throw sessionUnknown();

      return client.POST(
        '/production/work-sessions/{workSessionId}/workers/{workSessionWorkerId}:leave',
        {
          params: {
            path: { workSessionId, workSessionWorkerId },
            header: { 'Idempotency-Key': headers['Idempotency-Key'], 'X-Worker-No': workerNo },
          },
          body: { leftAt },
        },
      );
    },
    etagPath: null,
    invalidateKeys: [workStartKeys.all],
    knownFields: KNOWN_FIELDS,
    onSuccess,
  });
};

export interface CancelStartOptions {
  workerNo: string;
  onSuccess: () => void;
}

export const useCancelStart = ({
  workerNo,
  onSuccess,
}: CancelStartOptions): MasterWriteResult<{ workSessionId: number }> => {
  const { client } = useApiClient();

  return useMasterWrite<{ workSessionId: number }, unknown>({
    request: ({ workSessionId }, headers) =>
      client.POST('/production/work-sessions/{workSessionId}:cancel-start', {
        params: {
          path: { workSessionId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'], 'X-Worker-No': workerNo },
        },
      }),
    etagPath: null,
    invalidateKeys: [workStartKeys.all],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: () => {
      onSuccess();
    },
  });
};
