import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { PcChoices, PcDateInput } from '../../patterns/pop-pc';
import { PuIcon, puCx } from '../../patterns/pop-uniform';
import {
  MAX_PERIOD_DAYS,
  calendarMonth,
  calendarWeek,
  periodProblemOf,
  stepPeriod,
  type Period,
  type PeriodUnit,
  type UnitPeriod,
} from './period';

const t = messages.popWorkHistory.period;

type Choice = PeriodUnit | 'all';

const UNITS: readonly PeriodUnit[] = ['week', 'month', 'custom'];

export const PeriodField = ({
  label,
  value,
  isLocked = false,
  isOff = false,
  onChange,
  onAll,
}: {
  label: string;
  value: UnitPeriod | null;
  isLocked?: boolean;
  isOff?: boolean;
  onChange: (period: UnitPeriod) => void;
  onAll?: () => void;
}) => {
  const [invalid, setInvalid] = useState<{ base: UnitPeriod; typed: Period } | null>(null);
  const typed = invalid !== null && invalid.base === value ? invalid.typed : null;
  const shown = typed ?? value;
  const problem = typed === null ? null : periodProblemOf(typed);
  const isDisabled = isLocked || isOff;

  const choose = (choice: Choice): void => {
    setInvalid(null);
    if (choice === 'all') onAll?.();
    else if (choice === 'week') onChange(calendarWeek());
    else if (choice === 'month') onChange(calendarMonth());
    else onChange({ ...(value ?? calendarWeek()), unit: 'custom' });
  };

  const type = (part: Partial<Period>): void => {
    if (value === null || shown === null) return;
    const next = { from: shown.from, to: shown.to, ...part };

    if (periodProblemOf(next) === null) {
      setInvalid(null);
      onChange({ unit: 'custom', ...next });
    } else setInvalid({ base: value, typed: next });
  };

  const stepButton = (step: -1 | 1) =>
    value === null || value.unit === 'custom' ? null : (
      <button
        type="button"
        className={puCx('psi-step', step === -1 && 'is-back')}
        aria-label={step === -1 ? t.previous : t.next}
        disabled={isDisabled}
        onClick={() => {
          setInvalid(null);
          onChange(stepPeriod(value, step));
        }}
      >
        <PuIcon name="chevr" />
      </button>
    );

  return (
    <div className={puCx('psi-cell', isOff && 'is-off')} role="group" aria-label={label}>
      {label}
      <PcChoices<Choice>
        label={label}
        value={value?.unit ?? 'all'}
        options={[...(onAll === undefined ? [] : (['all'] as const)), ...UNITS].map((each) => ({
          value: each,
          text: t.units[each],
        }))}
        isLocked={isDisabled}
        onChange={choose}
      />
      {shown === null ? null : (
        <span className="psi-dates">
          {stepButton(-1)}
          <PcDateInput
            label={t.from}
            value={shown.from}
            isInvalid={problem !== null}
            isLocked={isDisabled}
            onChange={(from) => {
              type({ from });
            }}
          />
          ~
          <PcDateInput
            label={t.to}
            value={shown.to}
            isInvalid={problem !== null}
            isLocked={isDisabled}
            onChange={(to) => {
              type({ to });
            }}
          />
          {stepButton(1)}
        </span>
      )}
      {problem === null ? null : (
        <span className="psi-note is-error" role="alert">
          {problem === 'order' ? t.invalidOrder : t.tooLong(MAX_PERIOD_DAYS)}
        </span>
      )}
    </div>
  );
};
