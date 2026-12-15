import { Button, Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { validatePeriod, type PeriodInput } from '../integration-sync/period';
import { presetOf, presetPeriod, type CreatedPreset } from './created-period';

const t = messages.erpOutbound;

export interface CreatedFilterProps {
  title: string;
  switcher?: ReactNode;
  applied: PeriodInput | null;
  today: Date;
  onApply: (period: PeriodInput | null) => void;
}

type CreatedChoice = 'all' | CreatedPreset | 'custom';

const choiceOf = (applied: PeriodInput | null, today: Date): CreatedChoice =>
  applied === null ? 'all' : (presetOf(applied, today) ?? 'custom');

const PRESETS: readonly CreatedPreset[] = ['week', 'month'];

export const CreatedFilter = ({ title, switcher, applied, today, onApply }: CreatedFilterProps) => {
  const fieldId = useId();
  const reasonId = useId();
  const appliedChoice = choiceOf(applied, today);
  const [choice, setChoice] = useState<CreatedChoice>(appliedChoice);
  const [draft, setDraft] = useState<PeriodInput>(applied ?? { from: '', to: '' });

  const appliedFrom = applied?.from ?? '';
  const appliedTo = applied?.to ?? '';
  useEffect(() => {
    setChoice(appliedChoice);
    setDraft({ from: appliedFrom, to: appliedTo });
  }, [appliedFrom, appliedTo]);

  const isBlank = draft.from === '' && draft.to === '';
  const reason = isBlank ? null : validatePeriod(draft, t.created.reasons);

  return (
    <>
      <div className="pane-heading-row erp-outbound-pending-head">
        <h3 className="pane-title">{title}</h3>
        {switcher}
        <div className="filter-chips" role="group" aria-label={t.created.label}>
          {PRESETS.map((preset) => (
            <Chip
              key={preset}
              variant="filter"
              size="sm"
              selected={choice === preset}
              aria-pressed={choice === preset}
              onSelectedChange={() => {
                if (choice === preset) {
                  setChoice('all');
                  onApply(null);
                } else {
                  setChoice(preset);
                  onApply(presetPeriod(preset, today));
                }
              }}
            >
              {t.created[preset]}
            </Chip>
          ))}
        </div>
      </div>
      <div className="pane po-board-filter erp-send-created-box">
        <form
          className="filter-bar erp-send-created"
          aria-label={t.created.label}
          onSubmit={(event) => {
            event.preventDefault();
            if (!isBlank && reason === null) onApply(draft);
          }}
        >
          <div className="field-cell">
            <label className="field-label" htmlFor={`${fieldId}-from`}>
              {t.created.from}
            </label>
            <DatePicker
              id={`${fieldId}-from`}
              clearable
              placeholder={messages.common.selectDate}
              value={draft.from === '' ? null : draft.from}
              onChange={(value) => {
                setChoice('custom');
                setDraft((current) => ({ ...current, from: value ?? '' }));
              }}
            />
          </div>
          <div className="field-cell">
            <label className="field-label" htmlFor={`${fieldId}-to`}>
              {t.created.to}
            </label>
            <DatePicker
              id={`${fieldId}-to`}
              clearable
              placeholder={messages.common.selectDate}
              value={draft.to === '' ? null : draft.to}
              onChange={(value) => {
                setChoice('custom');
                setDraft((current) => ({ ...current, to: value ?? '' }));
              }}
            />
          </div>
          <div className="field-cell field-cell-unlabeled">
            <div className="filter-actions">
              <Button
                type="submit"
                disabled={isBlank || reason !== null}
                aria-describedby={reason === null ? undefined : reasonId}
              >
                {messages.common.search}
              </Button>
            </div>
            {reason !== null && (
              <span id={reasonId} className="field-note">
                {reason}
              </span>
            )}
          </div>
        </form>
      </div>
    </>
  );
};
