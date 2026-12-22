import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import {
  PuButton,
  PuField,
  PuInput,
  PuNote,
  PuScrollList,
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
  const isTyping = keyboardOpen && !disabled;
  const shownReasons = isTyping
    ? reasons.reasons.filter((reason) => reason.code === draft.reasonCode)
    : reasons.reasons;
  const reasonEmpty = !reasons.isLoading && !reasons.isError && reasons.reasons.length === 0;

  return (
    <PuSection title={t.form.sectionLabel} labelId={labelId} bodyClassName="wh-form">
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

      <div className="wh-fields">
        <div className="pu-field wh-reason">
          <span className="pu-label" id={reasonId}>
            {t.form.reasonLabel}
            <span className="req" aria-hidden>
              *
            </span>
            {draft.reasonCode === null && !disabled && (
              <span className="opt">{t.form.reasonPlaceholder}</span>
            )}
          </span>
          {reasons.isLoading ? (
            <p className="pu-help">{t.form.reasonLoading}</p>
          ) : (
            shownReasons.length > 0 && (
              <PuScrollList label={t.form.reasonLabel} revealKey={draft.reasonCode}>
                <div className="pu-picks" role="group" aria-labelledby={reasonId}>
                  {shownReasons.map((reason) => (
                    <button
                      key={reason.code}
                      type="button"
                      className="pu-pick"
                      data-scroll-row={reason.code}
                      aria-pressed={reason.code === draft.reasonCode}
                      disabled={disabled}
                      onClick={() => {
                        onReasonChange(reason.code);
                      }}
                    >
                      {reason.name}
                    </button>
                  ))}
                </div>
              </PuScrollList>
            )
          )}
        </div>

        {error !== null && <PuNote tone="bad">{error}</PuNote>}

        <PuField label={t.form.remarksLabel} optional={t.form.optional} htmlFor={remarksId}>
          <div className="pu-row">
            <PuInput
              id={remarksId}
              value={draft.remarks}
              disabled={disabled}
              autoComplete="off"
              target={isTyping}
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
            {isTyping && (
              <PuButton
                onClick={() => {
                  setKeyboardOpen(false);
                }}
              >
                {messages.popChrome.selectDialog.hideKeyboard}
              </PuButton>
            )}
          </div>
        </PuField>
      </div>
      {isTyping && (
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
