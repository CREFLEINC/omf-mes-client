import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, type ReactNode } from 'react';

import { workerNoNoteOf, type WorkerNoFields } from './keypad-panel';
import { canSubmit } from './worker-no';
import { PcButton } from '../../../patterns/pop-pc';
import { PuDialog, PuNote } from '../../../patterns/pop-uniform';

const t = messages.workerAssignment.input;

export const PcLoginForm = ({
  workerNo,
  onChange,
  onSubmit,
  isChecking,
  error,
  offlineNote,
  isUnusualShown,
  onClose,
  children,
}: WorkerNoFields & { onClose: () => void; children?: ReactNode }) => {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const note = workerNoNoteOf({ isUnusualShown, error, offlineNote });
  const isLocked = !canSubmit(workerNo) || isChecking;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (error !== null || isUnusualShown) inputRef.current?.select();
  }, [error, isUnusualShown]);

  return (
    <PuDialog
      title={t.heading}
      onClose={onClose}
      footer={
        <>
          <PcButton onClick={onClose}>{messages.common.close}</PcButton>
          <PcButton isPrimary disabled={isLocked} onClick={onSubmit}>
            {isChecking ? t.checking : t.submit}
          </PcButton>
        </>
      }
    >
      <div className="wa-pc pu-compact">
        <label htmlFor={inputId}>{t.workerNo}</label>
        <input
          ref={inputRef}
          id={inputId}
          className="psi-input"
          value={workerNo}
          inputMode="numeric"
          autoComplete="off"
          data-pop-scan="keys"
          onChange={(event) => {
            onChange(event.target.value.replace(/\D/gu, ''));
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (!isLocked) onSubmit();
          }}
        />
        {note === null ? null : <PuNote tone={note.tone}>{note.text}</PuNote>}
        {children}
      </div>
    </PuDialog>
  );
};
