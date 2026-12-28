import { messages } from '@omf-mes/i18n';
import { useEffect, useRef } from 'react';

import { PuNote, PuScanField } from '../../patterns/pop-uniform';
import { normalizeScanCode } from './scan';

const t = messages.runningChange;

export interface ScanOutcomeView {
  tone: 'success' | 'warning' | 'error';
  text: string;
}

export interface ScanFieldProps {
  value: string;
  onChange: (value: string) => void;
  isScanning: boolean;
  onScan: (code: string) => void;
  done: boolean;
  outcome: ScanOutcomeView | null;
}

export const ScanField = ({
  value,
  onChange,
  isScanning,
  onScan,
  done,
  outcome,
}: ScanFieldProps) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isScanning) inputRef.current?.focus();
  }, [isScanning]);

  const submit = (raw: string): void => {
    const code = normalizeScanCode(raw);
    if (code === null) return;

    onChange(code);
    onScan(code);
    inputRef.current?.focus();
  };

  return (
    <PuScanField
      label={t.scan.label}
      ariaLabel={t.scan.label}
      required
      value={value}
      onChange={onChange}
      onSubmit={submit}
      done={done}
      pendingText={isScanning ? messages.popUniform.scan.checking : undefined}
      inputRef={inputRef}
      error={outcome?.tone === 'error' ? outcome.text : undefined}
      manual={{ label: t.scan.label }}
    >
      {/* 여러 건이 걸린 것은 다시 읽으면 풀린다 — 못 찾은 것(빨강)과 갈라 주의 줄로 낸다. */}
      {outcome?.tone === 'warning' && <PuNote tone="warn">{outcome.text}</PuNote>}
      {outcome?.tone === 'success' && <PuNote tone="ok">{outcome.text}</PuNote>}
    </PuScanField>
  );
};
