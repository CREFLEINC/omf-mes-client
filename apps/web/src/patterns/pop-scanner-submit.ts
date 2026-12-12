import { useEffect, useRef, type KeyboardEvent } from 'react';

const SCAN_KEY_INTERVAL_MS = 40;
const SCAN_MIN_CHARS = 5;
const SCAN_IDLE_MS = 150;

export interface ScannerSubmit {
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  noteInput: (value: string) => void;
  submit: (value: string) => void;
}

export const useScannerSubmit = (
  send: (value: string) => void,
  readValue: () => string,
): ScannerSubmit => {
  const lastInputAt = useRef(0);
  const previous = useRef('');
  const burst = useRef(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ send, readValue });
  latest.current = { send, readValue };

  const cancel = (): void => {
    if (idleTimer.current !== null) clearTimeout(idleTimer.current);
    idleTimer.current = null;
  };

  useEffect(() => cancel, []);

  const submit = (value: string): void => {
    cancel();
    burst.current = 0;
    previous.current = value;
    latest.current.send(value);
  };

  return {
    onKeyDown: (event) => {
      const isEnter =
        event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter';
      const isScanTab =
        event.key === 'Tab' &&
        burst.current >= SCAN_MIN_CHARS &&
        Date.now() - lastInputAt.current <= SCAN_IDLE_MS;

      if (!isEnter && !isScanTab) return;

      event.preventDefault();
      submit(event.currentTarget.value);
    },
    noteInput: (value) => {
      const now = Date.now();
      const isFast = now - lastInputAt.current <= SCAN_KEY_INTERVAL_MS;
      const isGrowing =
        value.length > previous.current.length && value.startsWith(previous.current);

      burst.current = isFast && isGrowing ? burst.current + 1 : isGrowing ? 1 : 0;
      previous.current = value;
      lastInputAt.current = now;

      cancel();
      if (burst.current < SCAN_MIN_CHARS) return;

      idleTimer.current = setTimeout(() => {
        submit(latest.current.readValue());
      }, SCAN_IDLE_MS);
    },
    submit,
  };
};
