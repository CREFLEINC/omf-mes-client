import { useEffect, useRef, useState } from 'react';

type GateState = 'open' | 'paused' | 'cancelled';

export const usePrintGate = () => {
  const [state, setState] = useState<GateState>('open');
  const current = useRef<GateState>('open');
  const wake = useRef<(() => void) | null>(null);

  const change = (next: GateState): void => {
    current.current = next;
    setState(next);
    if (next === 'paused') return;
    wake.current?.();
    wake.current = null;
  };

  useEffect(
    () => () => {
      if (current.current !== 'paused') return;
      current.current = 'cancelled';
      wake.current?.();
    },
    [],
  );

  return {
    isPaused: state === 'paused',
    isCancelled: state === 'cancelled',
    open: (): void => {
      change('open');
    },
    pause: (): void => {
      change('paused');
    },
    cancel: (): void => {
      change('cancelled');
    },
    canGoOn: async (): Promise<boolean> => {
      if (current.current === 'paused') {
        await new Promise<void>((resolve) => {
          wake.current = resolve;
        });
      }

      return current.current !== 'cancelled';
    },
  };
};
