import { createIdempotencyKey } from '@omf-mes/api-client';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import type { ApiCallResult } from '../../patterns/request';
import { NO_HTTP_STATUS, toChangeOutcome, type ChangeOutcome } from './change-outcome';
import type { PasswordDraft } from './password-draft';

const CHANGE_PASSWORD_PATH = '/app/users/me:change-password';

export class PasswordChangeFailedError extends Error {
  readonly outcome: ChangeOutcome;

  constructor(outcome: ChangeOutcome, options?: ErrorOptions) {
    super(`비밀번호 변경 실패 (${outcome.kind})`, options);
    this.name = 'PasswordChangeFailedError';
    this.outcome = outcome;
  }
}

interface PasswordChangeAttempt {
  draft: PasswordDraft;
  idempotencyKey: string;
}

const isSameWrite = (a: PasswordDraft, b: PasswordDraft): boolean =>
  a.currentPassword === b.currentPassword && a.newPassword === b.newPassword;

export interface PasswordChangeMutation {
  submit: (draft: PasswordDraft) => void;
  retry: () => void;
  isSubmitting: boolean;
  outcome: ChangeOutcome | null;
  resetIfIdle: () => void;
}

export interface PasswordChangeOptions {
  onSuccess: () => void;
}

export const useChangePassword = (options: PasswordChangeOptions): PasswordChangeMutation => {
  const { client } = useApiClient();
  const [outcome, setOutcome] = useState<ChangeOutcome | null>(null);

  const attemptRef = useRef<PasswordChangeAttempt | null>(null);

  const mutation = useMutation({
    mutationFn: async (attempt: PasswordChangeAttempt): Promise<void> => {
      let result: ApiCallResult<void>;

      try {
        result = await client.POST(CHANGE_PASSWORD_PATH, {
          params: { header: { 'Idempotency-Key': attempt.idempotencyKey } },
          body: {
            currentPassword: attempt.draft.currentPassword,
            newPassword: attempt.draft.newPassword,
          },
        });
      } catch (cause) {
        throw new PasswordChangeFailedError(toChangeOutcome(NO_HTTP_STATUS, null), { cause });
      }

      if (!result.response.ok) {
        throw new PasswordChangeFailedError(toChangeOutcome(result.response.status, result.error));
      }
    },
  });

  const readOutcome = (cause: unknown): ChangeOutcome =>
    cause instanceof PasswordChangeFailedError
      ? cause.outcome
      : { kind: 'unknown', status: NO_HTTP_STATUS };

  const send = (attempt: PasswordChangeAttempt): void => {
    attemptRef.current = attempt;

    setOutcome(null);

    mutation.mutate(attempt, {
      onSuccess: () => {
        attemptRef.current = null;

        options.onSuccess();
      },
      onError: (cause) => {
        setOutcome(readOutcome(cause));
      },
    });
  };

  const submit = (draft: PasswordDraft): void => {
    if (mutation.isPending) return;

    const previous = attemptRef.current;
    const idempotencyKey =
      previous !== null && isSameWrite(previous.draft, draft)
        ? previous.idempotencyKey
        : createIdempotencyKey();

    send({ draft, idempotencyKey });
  };

  const retry = (): void => {
    const previous = attemptRef.current;

    if (previous === null || mutation.isPending) return;

    send(previous);
  };

  const resetIfIdle = (): void => {
    if (mutation.isPending) return;

    setOutcome(null);
    mutation.reset();
  };

  return {
    submit,
    retry,
    isSubmitting: mutation.isPending,
    outcome,
    resetIfIdle,
  };
};
