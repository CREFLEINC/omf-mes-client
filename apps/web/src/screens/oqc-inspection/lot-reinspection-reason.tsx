import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { Select } from '../../patterns/select';
import { useReinspectionReasons } from '../parts-iqc-inspection/reinspection-reason-field';
import { FieldLabel } from './field-label';

const t = messages.popLotOqc.entry;
const help = messages.oqcInspection.lotJudgment.reasonHelp;

export interface LotReinspectionReasonProps {
  lastJudgmentLabel: string;
  value: string;
  onChange: (code: string) => void;
  disabled: boolean;
  error?: string | undefined;
}

export const LotReinspectionReason = ({
  lastJudgmentLabel,
  value,
  onChange,
  disabled,
  error,
}: LotReinspectionReasonProps) => {
  const fieldId = useId();
  const reasons = useReinspectionReasons(true);

  return (
    <div className="field-cell oqc-inspection-judgment-field">
      <FieldLabel htmlFor={fieldId} label={t.reason} required hint={help(lastJudgmentLabel)} />
      <Select
        id={fieldId}
        aria-required
        options={reasons.data ?? []}
        value={value}
        placeholder={t.reasonPlaceholder}
        disabled={disabled || reasons.data === undefined}
        onChange={onChange}
      />
      {reasons.isError && <p className="field-note">{t.reasonLoadFailed}</p>}
      {error !== undefined && <p className="field-note">{error}</p>}
    </div>
  );
};
