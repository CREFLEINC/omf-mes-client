import { Button } from '@crefle/web-ui';
import { Select } from '../../../patterns/select';
import type { PlanLine } from './plan-step';

export const DistributionLinePicker = ({
  label,
  lines,
  value,
  disabled,
  optional = false,
  emptyLabel = '생산 라인 선택',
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
        aria-label={`${label} 선택`}
        placeholder={emptyLabel}
        options={lines.map((line) => ({ value: String(line.id), label: line.name }))}
        value={value === '' ? null : value}
        disabled={disabled}
        onChange={onChange}
      />
      {optional && value && (
        <Button
          size="sm"
          variant="text"
          aria-label={`${label} 해제`}
          disabled={disabled}
          onClick={() => onChange('')}
        >
          해제
        </Button>
      )}
    </div>
  </div>
);
