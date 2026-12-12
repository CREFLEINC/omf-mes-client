import { createIdempotencyKey } from '@omf-mes/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import type { ApiCallResult } from '../../patterns/request';
import type { LoginDraft } from './login-draft';
import { toLoginOutcome, type LoginOutcome } from './login-outcome';
import type { Session } from './types';

const hasSession = (data: Session | null | undefined): data is Session =>
  data !== undefined && data !== null;

export class LoginFailedError extends Error {
  readonly outcome: LoginOutcome;

  constructor(outcome: LoginOutcome, options?: ErrorOptions) {
    super(`로그인 실패 (${outcome.kind})`, options);
    this.name = 'LoginFailedError';
    this.outcome = outcome;
  }
}

export interface LoginMutation {
  submit: (draft: LoginDraft) => void;
  isSubmitting: boolean;
  outcome: LoginOutcome | null;
  resetIfIdle: () => void;
}

export interface LoginOptions {
  onSuccess: (session: Session) => void;
}

interface LoginAttempt {
  draft: LoginDraft;
  idempotencyKey: string;
}

const readOutcome = (cause: unknown): LoginOutcome =>
  cause instanceof LoginFailedError ? cause.outcome : { kind: 'server', cause };

export const useLogin = (options: LoginOptions): LoginMutation => {
  const { client } = useApiClient();
  const [outcome, setOutcome] = useState<LoginOutcome | null>(null);

  const mutation = useMutation({
    mutationFn: async (attempt: LoginAttempt): Promise<Session> => {
      let result: ApiCallResult<Session | null>;

      try {
        result = await client.POST('/app/sessions', {
          params: { header: { 'Idempotency-Key': attempt.idempotencyKey } },
          body: { loginId: attempt.draft.loginId, password: attempt.draft.password },
        });
      } catch (cause) {
        throw new LoginFailedError({ kind: 'server' }, { cause });
      }

      if (!result.response.ok || !hasSession(result.data)) {
        throw new LoginFailedError(toLoginOutcome(result.response.status));
      }

      return result.data;
    },
  });

  const submit = (draft: LoginDraft): void => {
    setOutcome(null);

    mutation.mutate(
      { draft, idempotencyKey: createIdempotencyKey() },
      {
        onSuccess: (session) => {
          try {
            options.onSuccess(session);
          } catch (cause) {
            setOutcome(readOutcome(cause));
          }
        },
        onError: (cause) => {
          setOutcome(readOutcome(cause));
        },
      },
    );
  };

  const resetIfIdle = (): void => {
    if (mutation.isPending) return;

    setOutcome(null);
    mutation.reset();
  };

  return {
    submit,
    isSubmitting: mutation.isPending,
    outcome,
    resetIfIdle,
  };
};
