import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

export interface FilterChipOption {
  value: string;
  label: string;
}

export const FilterChips = ({
  label,
  options,
  value,
  countOf,
  onChange,
}: {
  label: string;
  options: readonly FilterChipOption[];
  value: string | null;
  countOf: (value: string) => number;
  onChange: (value: string | null) => void;
}) => (
  <div className="filter-chips" role="group" aria-label={label}>
    {options
      .filter((option) => value === option.value || countOf(option.value) !== 0)
      .map((option) => (
        <Chip
          key={option.value}
          variant="filter"
          size="sm"
          selected={value === option.value}
          aria-pressed={value === option.value}
          onSelectedChange={() => onChange(value === option.value ? null : option.value)}
        >
          {messages.common.inspectionHub.count(option.label, countOf(option.value))}
        </Chip>
      ))}
  </div>
);
