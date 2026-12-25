import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import {
  PuButton,
  PuField,
  PuInput,
  PuKeypad,
  PuNote,
  applyKeypadKey,
  type PuTone,
} from '../../../patterns/pop-uniform';
import { canSubmit } from './worker-no';

const t = messages.workerAssignment.input;

export interface WorkerNoFields {
  workerNo: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  isChecking: boolean;
  error: string | null;
  offlineNote: string | null;
  isUnusualShown: boolean;
}

export interface KeypadPanelProps extends WorkerNoFields {
  confirmedWorkerNo: string | null;
}

export const workerNoNoteOf = ({
  isUnusualShown,
  error,
  offlineNote,
}: Pick<WorkerNoFields, 'isUnusualShown' | 'error' | 'offlineNote'>): {
  tone: PuTone;
  text: string;
} | null =>
  isUnusualShown
    ? { tone: 'warn', text: t.unusual }
    : error !== null
      ? { tone: 'bad', text: error }
      : offlineNote !== null
        ? { tone: 'info', text: offlineNote }
        : null;

export const KeypadPanel = ({
  workerNo,
  onChange,
  onSubmit,
  isChecking,
  error,
  offlineNote,
  confirmedWorkerNo,
  isUnusualShown,
}: KeypadPanelProps) => {
  const titleId = useId();
  const inputId = useId();
  const isConfirmed = confirmedWorkerNo !== null;
  const note = isConfirmed ? null : workerNoNoteOf({ isUnusualShown, error, offlineNote });

  return (
    <section className="pu-card wa-left" aria-labelledby={titleId}>
      <div className="pu-card-head">
        <h2 id={titleId}>{t.heading}</h2>
      </div>
      <div className="pu-card-body wa-left-body">
        <PuField label={t.workerNo} required htmlFor={inputId}>
          <PuInput
            id={inputId}
            className="wa-no"
            aria-label={t.workerNo}
            value={confirmedWorkerNo ?? workerNo}
            need={!isConfirmed && workerNo === ''}
            inputMode="numeric"
            autoComplete="off"
            data-pop-scan="keys"
            readOnly={isConfirmed}
            onChange={(event) => {
              onChange(event.target.value.replace(/\D/gu, ''));
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (isConfirmed || !canSubmit(workerNo) || isChecking) return;
              onSubmit();
            }}
          />
        </PuField>

        <div className="wa-slot">
          {note !== null && <PuNote tone={note.tone}>{note.text}</PuNote>}
        </div>

        {!isConfirmed && (
          <div className="wa-pad">
            <PuKeypad
              targetLabel={t.workerNo}
              showTarget={false}
              decimal={false}
              clearInPad
              disabled={isChecking}
              onKey={(key) => {
                onChange(applyKeypadKey(workerNo, key, { decimal: false }));
              }}
              onClearAll={() => {
                onChange('');
              }}
            />
            <PuButton
              variant="primary"
              className="wa-submit"
              disabled={!canSubmit(workerNo) || isChecking}
              onClick={onSubmit}
            >
              {isChecking ? t.checking : t.submit}
            </PuButton>
          </div>
        )}
      </div>
    </section>
  );
};
