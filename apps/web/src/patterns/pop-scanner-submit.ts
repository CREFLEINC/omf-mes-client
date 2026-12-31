import { useEffect, useRef, type KeyboardEvent } from 'react';

const SCAN_KEY_INTERVAL_MS = 40;
const SCAN_MIN_CHARS = 5;
const SCAN_IDLE_MS = 150;
const RESCAN_KEY_INTERVAL_MS = 100;
const ENTER_WAIT_MS = 1000;
const ENTER_MEMORY_KEY = 'scanner-sends-enter';
const FAST_KEYS_OF_SCANNER = 3;

const sendsEnter = (): boolean => localStorage.getItem(ENTER_MEMORY_KEY) === 'true';

const rememberEnter = (): void => {
  if (!sendsEnter()) localStorage.setItem(ENTER_MEMORY_KEY, 'true');
};

export interface ScannerSubmit {
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  noteInput: (value: string, edit?: FieldEdit) => void;
  submit: (value: string) => void;
  noteSubmitted: () => void;
}

export interface FieldEdit {
  before: string;
  after: string;
  caret: number;
}

interface Rescan {
  kept: string;
  scanned: string;
}

const insertedText = ({ before, after, caret }: FieldEdit): string | null => {
  const length = after.length - before.length;
  const start = caret - length;
  if (length <= 0 || start < 0) return null;

  return after.slice(0, start) + after.slice(caret) === before ? after.slice(start, caret) : null;
};

export const useScannerSubmit = (
  send: (value: string) => void,
  readValue: () => string,
): ScannerSubmit => {
  const lastInputAt = useRef(0);
  const previous = useRef('');
  const burst = useRef(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSubmitted = useRef(false);
  const idleSubmittedAt = useRef(Number.NEGATIVE_INFINITY);
  const rescan = useRef<Rescan | null>(null);
  const latest = useRef({ send, readValue });
  latest.current = { send, readValue };

  const cancel = (): void => {
    if (idleTimer.current !== null) clearTimeout(idleTimer.current);
    idleTimer.current = null;
  };

  useEffect(() => cancel, []);

  const noteSubmitted = (): void => {
    isSubmitted.current = true;
    rescan.current = null;
  };

  const noteRescan = (edit: FieldEdit | undefined, now: number): void => {
    const inserted = edit === undefined ? null : insertedText(edit);
    const current = rescan.current;
    const longestGap =
      sendsEnter() && burst.current >= FAST_KEYS_OF_SCANNER
        ? ENTER_WAIT_MS
        : RESCAN_KEY_INTERVAL_MS;

    if (edit === undefined || inserted === null) {
      rescan.current = null;
    } else if (isSubmitted.current) {
      rescan.current = { kept: edit.before, scanned: inserted };
    } else if (current !== null && now - lastInputAt.current <= longestGap) {
      rescan.current = { kept: current.kept, scanned: current.scanned + inserted };
    } else {
      rescan.current = null;
    }
    isSubmitted.current = false;
  };

  const withoutKept = (value: string): string => {
    const current = rescan.current;
    if (current === null || current.scanned.length < SCAN_MIN_CHARS) return value;

    return value.length === current.kept.length + current.scanned.length ? current.scanned : value;
  };

  const submit = (value: string): void => {
    cancel();
    const scanned = withoutKept(value);
    burst.current = 0;
    previous.current = scanned;
    noteSubmitted();
    latest.current.send(scanned);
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
      const isAfterScan =
        burst.current >= SCAN_MIN_CHARS || Date.now() - idleSubmittedAt.current < ENTER_WAIT_MS;
      if (isAfterScan) rememberEnter();
      submit(event.currentTarget.value);
    },
    noteInput: (value, edit) => {
      const now = Date.now();
      noteRescan(edit, now);
      const isFast = now - lastInputAt.current <= SCAN_KEY_INTERVAL_MS;
      const isGrowing =
        rescan.current !== null ||
        (value.length > previous.current.length && value.startsWith(previous.current));

      burst.current = isFast && isGrowing ? burst.current + 1 : isGrowing ? 1 : 0;
      previous.current = value;
      lastInputAt.current = now;

      cancel();
      if (burst.current < SCAN_MIN_CHARS) return;

      idleTimer.current = setTimeout(
        () => {
          idleSubmittedAt.current = Date.now();
          submit(latest.current.readValue());
        },
        sendsEnter() ? ENTER_WAIT_MS : SCAN_IDLE_MS,
      );
    },
    submit,
    noteSubmitted,
  };
};
