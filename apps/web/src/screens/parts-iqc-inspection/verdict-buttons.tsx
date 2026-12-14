import { messages } from '@omf-mes/i18n';

const t = messages.partsIqcInspection;

export interface VerdictOption {
  value: string;
  label: string;
}

const DEFAULT_OPTIONS: readonly VerdictOption[] = (['ACCEPTED', 'REJECTED', 'HELD'] as const).map(
  (value) => ({ value, label: t.judgment[value] ?? value }),
);

export interface VerdictButtonsProps {
  label: string;
  value: string | null;
  options?: readonly VerdictOption[];
  disabled?: boolean;
  /** 고른 단추를 다시 누르면 `null` — 판정 해제(#493). */
  onChange: (judgmentCode: string | null) => void;
}

export const VerdictButtons = ({
  label,
  value,
  options = DEFAULT_OPTIONS,
  disabled = false,
  onChange,
}: VerdictButtonsProps) => (
  <div className="iqc-verdict-buttons" role="group" aria-label={label}>
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        data-judgment={option.value}
        aria-pressed={value === option.value}
        disabled={disabled}
        onClick={() => onChange(value === option.value ? null : option.value)}
      >
        {option.label}
      </button>
    ))}
  </div>
);
