import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { useScannerSubmit } from '../../patterns/pop-scanner-submit';
import {
  PuButton,
  PuIcon,
  PuManualDialog,
  PuNote,
  PuScanClear,
  puCx,
} from '../../patterns/pop-uniform';
import { normalizeScanCode } from './scan';

const t = messages.materialInputScan;
const u = messages.popUniform;

export interface ScanOutcomeView {
  tone: 'success' | 'warning' | 'error';
  text: string;
}

const NOTE_TONE = { success: 'ok', warning: 'warn', error: 'bad' } as const;

export interface ScanFieldProps {
  isScanning: boolean;
  waitingCount?: number;
  onScan: (code: string) => void;
  outcome: ScanOutcomeView | null;
  focusRequest?: number;
  isLocked?: boolean;
  onLockedPress?: () => void;
  lockedText?: string;
  headAction?: ReactNode;
  label?: string;
  children?: ReactNode;
}

export const ScanField = ({
  isScanning,
  waitingCount = 0,
  onScan,
  outcome,
  focusRequest = 0,
  isLocked = false,
  onLockedPress,
  lockedText,
  headAction,
  label = t.scan.label,
  children,
}: ScanFieldProps) => {
  const [value, setValue] = useState('');
  const [isManualOpen, setManualOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const outcomeId = useId();

  useEffect(() => {
    if (!isScanning && !isLocked && !isManualOpen) inputRef.current?.focus();
  }, [isScanning, focusRequest, isLocked, isManualOpen]);

  const send = (raw: string): void => {
    if (isLocked) return;

    const code = normalizeScanCode(raw);
    if (code === null) return;

    setValue('');
    onScan(code);

    inputRef.current?.focus();
  };

  const scanner = useScannerSubmit(send, () => inputRef.current?.value ?? '');

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    scanner.submit(value);
  };

  const readyText = !isScanning
    ? u.scan.ready
    : waitingCount > 0
      ? u.scan.checkingMore(waitingCount)
      : u.scan.checking;
  const isDone = !isScanning && outcome?.tone === 'success';
  const problem = outcome !== null && outcome.tone !== 'success' ? outcome : null;

  return (
    <form onSubmit={submit} className="mi-scan">
      <div className="pu-row">
        <div className={puCx('pu-scan', isDone && 'is-done', lockedText !== undefined && 'is-off')}>
          <PuIcon name="scan" />
          <input
            ref={inputRef}
            value={value}
            autoComplete="off"
            data-pop-scan=""
            readOnly={isLocked}
            disabled={lockedText !== undefined}
            aria-label={label}
            placeholder={lockedText ?? label}
            aria-describedby={problem === null ? undefined : outcomeId}
            onClick={isLocked ? onLockedPress : undefined}
            onKeyDown={scanner.onKeyDown}
            onChange={(event) => {
              setValue(event.target.value);
              scanner.noteInput(event.target.value);
            }}
          />
          {value !== '' && !isLocked && lockedText === undefined && (
            <PuScanClear
              onClear={() => {
                setValue('');
                scanner.noteInput('');
                inputRef.current?.focus();
              }}
            />
          )}
          {lockedText === undefined && (
            <span className="ready">{isDone ? u.scan.done : readyText}</span>
          )}
        </div>
        <PuButton
          disabled={lockedText !== undefined}
          onClick={() => {
            if (isLocked) {
              onLockedPress?.();
              return;
            }
            setManualOpen(true);
          }}
        >
          {u.scan.manual}
        </PuButton>
        {headAction}
      </div>

      {problem !== null && (
        <PuNote tone={NOTE_TONE[problem.tone]} id={outcomeId} live>
          {problem.text}
        </PuNote>
      )}
      {outcome !== null && outcome.tone === 'success' && children === undefined && (
        <PuNote tone="ok" live>
          {outcome.text}
        </PuNote>
      )}
      {children}

      {isManualOpen && (
        <PuManualDialog
          label={label}
          onClose={() => {
            setManualOpen(false);
          }}
          onSubmit={(entered) => {
            setManualOpen(false);
            send(entered);
          }}
        />
      )}
    </form>
  );
};
