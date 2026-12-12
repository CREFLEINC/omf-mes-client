import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { Select } from '../../patterns/select';
import { CODE_GROUPS, toCodeOptions } from './code-options';
import { useCodeValues } from './queries';

const t = messages.common.inspectionHub;

export interface JudgmentFilterProps {
  value: string | null;
  onChange: (next: string | null) => void;
}

export const JudgmentFilter = ({ value, onChange }: JudgmentFilterProps) => {
  const labelId = useId();
  const options = toCodeOptions(useCodeValues(CODE_GROUPS.overallJudgment).data ?? []);

  return (
    <div className="field-cell inspection-judgment-filter">
      <span className="field-label" id={labelId}>
        {t.judgmentFilter}
      </span>
      <Select
        aria-labelledby={labelId}
        value={value ?? ''}
        options={[{ value: '', label: t.judgmentAll }, ...options]}
        onChange={(next) => onChange(next === '' ? null : next)}
      />
    </div>
  );
};
