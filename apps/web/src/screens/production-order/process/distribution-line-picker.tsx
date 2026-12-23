import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Select } from '../../../patterns/select';
import type { PlanLine } from './plan-step';
import { lineSelectOptions } from './process-lines';

const t = messages.erpWoDistribution.linePicker;

export const DistributionLinePicker = ({
  label,
  lines,
  value,
  disabled,
  optional = false,
  emptyLabel = t.empty,
  onChange,
}: {
  label: string;
  lines: readonly PlanLine[];
  value: string;
  disabled: boolean;
  optional?: boolean;
  emptyLabel?: string;
  onChange: (value: string) => void;
}) => (
  <div className="erp-wo-distribution-line-field">
    <div className="erp-wo-distribution-line-buttons">
      <Select
        size="sm"
        aria-label={t.select(label)}
        placeholder={emptyLabel}
        options={lineSelectOptions(lines)}
        value={value === '' ? null : value}
        disabled={disabled}
        onChange={onChange}
      />
      {optional && value && (
        <Button
          size="sm"
          variant="text"
          aria-label={t.clearLabel(label)}
          disabled={disabled}
          onClick={() => onChange('')}
        >
          {t.clear}
        </Button>
      )}
    </div>
  </div>
);
