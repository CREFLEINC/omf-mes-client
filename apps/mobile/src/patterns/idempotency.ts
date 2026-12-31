import { useRef } from 'react';

import { createIdempotencyKey } from './outbox';
import { isOutcomeUnknown, toApiError } from './request';

export interface IdempotencyKey {
  current: () => string;
  reset: () => void;
}

export const useIdempotencyKey = (target?: string | number | null): IdempotencyKey => {
  const key = useRef<string | null>(null);
  const mintedFor = useRef<string | number | null | undefined>(undefined);

  return {
    current: () => {
      if (key.current === null || !Object.is(mintedFor.current, target)) {
        key.current = createIdempotencyKey();
        mintedFor.current = target;
      }

      return key.current;
    },
    reset: () => {
      key.current = null;
    },
  };
};

export interface HeldRequest {
  take: <TBody>(
    target: string,
    makeBody: () => TBody,
  ) => { idempotencyKey: string; body: TBody; resent: boolean };
  drop: () => void;
  dropIfRefused: (cause: unknown) => void;
}

export const useHeldRequest = (): HeldRequest => {
  const held = useRef<{ target: string; idempotencyKey: string; body: unknown } | null>(null);
  const drop = (): void => {
    held.current = null;
  };

  return {
    take: <TBody>(target: string, makeBody: () => TBody) => {
      const resent = held.current?.target === target;
      if (held.current?.target !== target) {
        held.current = { target, idempotencyKey: createIdempotencyKey(), body: makeBody() };
      }
      const { idempotencyKey, body } = held.current;

      return { idempotencyKey, body: body as TBody, resent };
    },
    drop,
    dropIfRefused: (cause) => {
      if (!isOutcomeUnknown(toApiError(cause))) drop();
    },
  };
};
