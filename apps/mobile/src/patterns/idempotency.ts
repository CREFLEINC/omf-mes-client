import { useRef } from 'react';

import { createIdempotencyKey } from './outbox';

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
