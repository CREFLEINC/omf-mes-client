export type ScannerStatus = 'ready' | 'error';

export interface ScannerAdapter {
  getStatus(): ScannerStatus;
  onStatusChange(listener: (status: ScannerStatus) => void): () => void;
  attach(field: HTMLInputElement, onScan: (value: string) => void): () => void;
}

export interface ScannerTiming {
  burstAvgGapMs?: number;
  quietMs?: number;
  sessionBreakMs?: number;
}

const SCAN_TERMINATOR = 'Enter';

const DEFAULT_BURST_AVG_GAP_MS = 60;
const DEFAULT_QUIET_MS = 100;

const DEFAULT_SESSION_BREAK_MS = 1000;

const TERMINATED_QUIET_MS = 1000;
const TERMINATED_KEY = 'scanner-sends-enter';

const MIN_BURST_EVENTS = 3;

const BULK_INPUT_TYPES = new Set(['insertFromPaste', 'insertFromDrop']);

const sendsEnter = (): boolean => localStorage.getItem(TERMINATED_KEY) === 'true';

const rememberEnter = () => {
  if (!sendsEnter()) localStorage.setItem(TERMINATED_KEY, 'true');
};

export const createKeyboardWedgeScanner = (timing: ScannerTiming = {}): ScannerAdapter => {
  const burstAvgGapMs = timing.burstAvgGapMs ?? DEFAULT_BURST_AVG_GAP_MS;
  const sessionBreakMs = timing.sessionBreakMs ?? DEFAULT_SESSION_BREAK_MS;

  const quietMs = Math.max(timing.quietMs ?? DEFAULT_QUIET_MS, burstAvgGapMs * 2);

  return {
    getStatus: () => 'ready',
    onStatusChange: () => () => {},

    attach: (field, onScan) => {
      let firstInputAt = 0;
      let lastInputAt = 0;
      let inputEvents = 0;
      let bulkInsert = false;
      let heldKey = false;
      let previousLength = field.value.length;
      let quietTimer: ReturnType<typeof setTimeout> | undefined;
      let sessionPrefix = '';
      let quietSubmitAt = Number.NEGATIVE_INFINITY;

      const startSession = () => {
        firstInputAt = 0;
        inputEvents = 0;
        bulkInsert = false;
        heldKey = false;
      };

      const forget = () => {
        clearTimeout(quietTimer);
        quietTimer = undefined;
        lastInputAt = 0;
        startSession();
        previousLength = field.value.length;
        sessionPrefix = '';
      };

      const submit = () => {
        const raw = field.value;
        const scanned =
          looksLikeScan() && sessionPrefix !== '' && raw.startsWith(sessionPrefix)
            ? raw.slice(sessionPrefix.length)
            : raw;
        const value = scanned.trim();
        field.value = '';
        forget();

        if (value !== '') {
          onScan(value);
        }
      };

      const looksLikeScan = (): boolean => {
        if (heldKey) {
          return false;
        }

        if (bulkInsert) {
          return true;
        }

        if (inputEvents < MIN_BURST_EVENTS) {
          return false;
        }

        return (lastInputAt - firstInputAt) / (inputEvents - 1) <= burstAvgGapMs;
      };

      const handleKeyDown = (event: KeyboardEvent) => {
        heldKey = event.repeat;

        if (event.key !== SCAN_TERMINATOR) {
          return;
        }

        event.preventDefault();
        if (looksLikeScan() || performance.now() - quietSubmitAt < TERMINATED_QUIET_MS)
          rememberEnter();
        submit();
      };

      const handleInput = (event: Event) => {
        const now = performance.now();
        const added = field.value.length - previousLength;
        previousLength = field.value.length;

        if (added <= 0) {
          forget();
          return;
        }

        if (now - lastInputAt > sessionBreakMs) {
          startSession();
          sessionPrefix = field.value.slice(0, field.value.length - added);
        }

        if (firstInputAt === 0) {
          firstInputAt = now;
        }

        inputEvents += 1;

        if (added > 1) {
          const inputType = event instanceof InputEvent ? event.inputType : '';
          bulkInsert = bulkInsert || BULK_INPUT_TYPES.has(inputType);
        }

        lastInputAt = now;
        clearTimeout(quietTimer);
        quietTimer = setTimeout(
          () => {
            if (looksLikeScan()) {
              quietSubmitAt = performance.now();
              submit();
            }
          },
          sendsEnter() ? Math.max(quietMs, TERMINATED_QUIET_MS) : quietMs,
        );
      };

      field.addEventListener('keydown', handleKeyDown);
      field.addEventListener('input', handleInput);

      return () => {
        clearTimeout(quietTimer);
        field.removeEventListener('keydown', handleKeyDown);
        field.removeEventListener('input', handleInput);
      };
    },
  };
};
