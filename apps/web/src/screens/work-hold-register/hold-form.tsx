import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { PopSelect } from '../../patterns/pop-select';
import {
  PuButton,
  PuField,
  PuInput,
  PuNote,
  PuSection,
  PuTextKeyboard,
} from '../../patterns/pop-uniform';
import type { HoldDraft } from './hold-draft';
import type { HoldReasonsResult } from './reason-options';

const t = messages.workHoldRegister;

export interface HoldFormProps {
  draft: HoldDraft;
  disabled: boolean;
  reasons: HoldReasonsResult;
  error: string | null;
  onReasonChange: (code: string) => void;
  onRemarksChange: (remarks: string) => void;
  notes?: ReactNode;
}

export const HoldForm = ({
  draft,
  disabled,
  reasons,
  error,
  onReasonChange,
  onRemarksChange,
  notes,
}: HoldFormProps) => {
  const reasonId = useId();
  const remarksId = useId();
  const labelId = useId();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const reasonEmpty = !reasons.isLoading && !reasons.isError && reasons.reasons.length === 0;

  return (
    <PuSection title={t.form.sectionLabel} labelId={labelId}>
      {notes}

      {!reasons.isLoading && reasons.isError && (
        <PuNote
          tone="bad"
          action={
            <PuButton size="sm" onClick={reasons.refetch}>
              {t.errors.retry}
            </PuButton>
          }
        >
          {t.form.reasonLoadFailed}
        </PuNote>
      )}
      {reasonEmpty && <PuNote tone="warn">{t.form.reasonEmpty}</PuNote>}
      {reasons.truncated && <PuNote tone="warn">{t.form.reasonTruncated}</PuNote>}
      {reasons.fromCache && <PuNote tone="warn">{t.form.reasonFromCache}</PuNote>}

      <div className={keyboardOpen && !disabled ? 'wh-fields is-kbd' : 'wh-fields'}>
        <PuField label={t.form.reasonLabel} required htmlFor={reasonId}>
          <PopSelect
            id={reasonId}
            aria-label={t.form.reasonLabel}
            placeholder={reasons.isLoading ? t.form.reasonLoading : t.form.reasonPlaceholder}
            value={draft.reasonCode ?? null}
            options={reasons.reasons.map((reason) => ({ value: reason.code, label: reason.name }))}
            disabled={disabled || reasons.isLoading || reasons.reasons.length === 0}
            invalid={!disabled && draft.reasonCode === null}
            onChange={onReasonChange}
          />
        </PuField>

        {error !== null && <PuNote tone="bad">{error}</PuNote>}

        <PuField label={t.form.remarksLabel} optional={t.form.optional} htmlFor={remarksId}>
          <div className="pu-row">
            <PuInput
              id={remarksId}
              value={draft.remarks}
              disabled={disabled}
              autoComplete="off"
              target={keyboardOpen && !disabled}
              onFocus={() => {
                setKeyboardOpen(true);
              }}
              onBlur={() => {
                setKeyboardOpen(false);
              }}
              onChange={(event) => {
                onRemarksChange(event.target.value);
              }}
            />
          </div>
        </PuField>
      </div>
      {keyboardOpen && !disabled && (
        <div
          className="wh-kbd"
          onMouseDown={(event) => {
            event.preventDefault();
          }}
        >
          <PuTextKeyboard value={draft.remarks} onChange={onRemarksChange} />
        </div>
      )}
    </PuSection>
  );
};
