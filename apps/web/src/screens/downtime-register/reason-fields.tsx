import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { PopSelect as Select } from '../../patterns/pop-select';
import {
  PuButton,
  PuNote,
  PuSection,
  PuTextArea,
  PuTextKeyboard,
} from '../../patterns/pop-uniform';
import type { ReasonOption } from './queries';
import { toClockLabel } from './formatting';
import type { BreakdownView } from './types';

const t = messages.downtimeRegister;

export interface ReasonFieldsProps {
  reasonCode: string | null;
  reasons: readonly ReasonOption[];
  reasonsUnavailable: boolean;
  reasonsFailed: boolean;
  remarks: string;
  breakdownId: number | null;
  breakdowns: readonly BreakdownView[];
  breakdownsUnavailable: boolean;
  isOffline: boolean;
  onReasonChange: (code: string) => void;
  onRemarksChange: (value: string) => void;
  onBreakdownChange: (breakdownId: number | null) => void;
  onApplyStoppedAt: (stoppedAt: string) => void;
}

const toOption = (reason: ReasonOption) => ({ value: reason.code, label: reason.name });

export const ReasonFields = ({
  reasonCode,
  reasons,
  reasonsUnavailable,
  reasonsFailed,
  remarks,
  breakdownId,
  breakdowns,
  breakdownsUnavailable,
  isOffline,
  onReasonChange,
  onRemarksChange,
  onBreakdownChange,
  onApplyStoppedAt,
}: ReasonFieldsProps) => {
  const titleId = useId();
  const reasonLabelId = useId();
  const breakdownLabelId = useId();
  const remarksLabelId = useId();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const linked = breakdowns.find((one) => one.breakdownId === breakdownId) ?? null;
  const suggestion = linked?.stoppedAt ?? null;
  const suggestionLabel = suggestion === null ? null : toClockLabel(suggestion);

  return (
    <PuSection title={t.reason.title} labelId={titleId}>
      <div className={keyboardOpen ? 'dt-pair is-kbd' : 'dt-pair'}>
        <div className="pu-field">
          <span className="pu-label">
            <span id={reasonLabelId}>{t.reason.detail}</span>
            <span className="req" aria-hidden>
              *
            </span>
          </span>
          <Select
            aria-labelledby={reasonLabelId}
            placeholder={t.reason.detailPlaceholder}
            value={reasonCode}
            invalid={reasonCode === null || reasonCode === ''}
            disabled={reasonsUnavailable}
            options={reasons.map(toOption)}
            onChange={onReasonChange}
          />
          {reasonsUnavailable && (
            <span className="dt-err">
              {reasonsFailed ? t.errors.reasonsLoadFailed : t.errors.reasonsEmpty}
            </span>
          )}
        </div>

        <div className="pu-field">
          <span className="pu-label">
            <span id={breakdownLabelId}>{t.breakdown.title}</span>
            <span className="opt">{t.reason.optional}</span>
          </span>
          {breakdowns.length === 0 ? (
            <p className="dt-plain">
              {breakdownsUnavailable || isOffline ? t.breakdown.offlineNotice : t.breakdown.empty}
            </p>
          ) : (
            <div className="pu-row">
              <Select
                aria-labelledby={breakdownLabelId}
                placeholder={t.breakdown.select}
                value={breakdownId === null ? null : String(breakdownId)}
                options={breakdowns.map((one) => ({
                  value: String(one.breakdownId),
                  label: `${one.breakdownNo ?? String(one.breakdownId)} · ${one.symptom}`,
                }))}
                onChange={(value) => {
                  onBreakdownChange(Number(value));
                }}
              />
              {linked !== null && (
                <PuButton
                  onClick={() => {
                    onBreakdownChange(null);
                  }}
                >
                  {t.breakdown.detach}
                </PuButton>
              )}
            </div>
          )}
        </div>
      </div>

      {suggestion !== null && suggestionLabel !== null && !keyboardOpen && (
        <PuNote
          action={
            <PuButton
              size="sm"
              onClick={() => {
                onApplyStoppedAt(suggestion);
              }}
            >
              {t.breakdown.applySuggestion}
            </PuButton>
          }
        >
          {t.breakdown.suggestStart(suggestionLabel)}
        </PuNote>
      )}

      <div className="pu-field">
        <span className="pu-label">
          <span id={remarksLabelId}>{t.reason.remarks}</span>
          <span className="opt">{t.reason.optional}</span>
        </span>
        <PuTextArea
          aria-labelledby={remarksLabelId}
          className="dt-memo"
          rows={1}
          placeholder={t.reason.remarksPlaceholder}
          value={remarks}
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
        {keyboardOpen && (
          <div
            className="dt-kbd"
            onMouseDown={(event) => {
              event.preventDefault();
            }}
          >
            <PuTextKeyboard value={remarks} onChange={onRemarksChange} />
          </div>
        )}
      </div>
    </PuSection>
  );
};
