import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { PcDateInput } from '../../patterns/pop-pc';
import { MAX_PERIOD_DAYS, periodProblemOf, type Period } from './period';

const t = messages.popWorkHistory.period;

export const PeriodField = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Period;
  onChange: (period: Period) => void;
}) => {
  const [draft, setDraft] = useState(value);
  const problem = periodProblemOf(draft);

  const change = (next: Period): void => {
    setDraft(next);
    if (periodProblemOf(next) === null) onChange(next);
  };

  return (
    <div className="psi-cell" role="group" aria-label={label}>
      {label}
      <PcDateInput
        label={t.from}
        value={draft.from}
        isInvalid={problem !== null}
        onChange={(from) => {
          change({ ...draft, from });
        }}
      />
      ~
      <PcDateInput
        label={t.to}
        value={draft.to}
        isInvalid={problem !== null}
        onChange={(to) => {
          change({ ...draft, to });
        }}
      />
      {problem === null ? null : (
        <span className="psi-note is-error" role="alert">
          {problem === 'order' ? t.invalidOrder : t.tooLong(MAX_PERIOD_DAYS)}
        </span>
      )}
    </div>
  );
};
