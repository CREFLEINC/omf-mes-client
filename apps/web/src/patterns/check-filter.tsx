import { Checkbox, Radio, RadioGroup } from '@crefle/web-ui';
import { useId } from 'react';

export interface FilterOption<T extends string> {
  value: T;
  label: string;
}

export interface CheckFilterProps<T extends string> {
  label: string;
  allLabel: string;
  options: readonly FilterOption<T>[];
  selected: readonly T[];
  onChange: (next: T[]) => void;
}

export const CheckFilter = <T extends string>({
  label,
  allLabel,
  options,
  selected,
  onChange,
}: CheckFilterProps<T>) => (
  <div className="check-filter" role="group" aria-label={label}>
    <span className="check-filter-label" aria-hidden="true">
      {label}
    </span>
    <Checkbox
      checked={selected.length === 0}
      onChange={() => {
        if (selected.length > 0) onChange([]);
      }}
    >
      {allLabel}
    </Checkbox>
    {options.map((option) => (
      <Checkbox
        key={option.value}
        checked={selected.includes(option.value)}
        onChange={() =>
          onChange(
            selected.includes(option.value)
              ? selected.filter((value) => value !== option.value)
              : [...selected, option.value],
          )
        }
      >
        {option.label}
      </Checkbox>
    ))}
  </div>
);

export interface RadioFilterProps<T extends string> {
  label: string;
  allLabel: string;
  options: readonly FilterOption<T>[];
  value: T | '';
  onChange: (next: T | '') => void;
}

export const RadioFilter = <T extends string>({
  label,
  allLabel,
  options,
  value,
  onChange,
}: RadioFilterProps<T>) => {
  const name = useId();

  return (
    <div className="check-filter">
      <span className="check-filter-label" aria-hidden="true">
        {label}
      </span>
      <RadioGroup
        name={name}
        aria-label={label}
        orientation="horizontal"
        value={value}
        onChange={(next) => onChange(next as T | '')}
      >
        <Radio value="">{allLabel}</Radio>
        {options.map((option) => (
          <Radio key={option.value} value={option.value}>
            {option.label}
          </Radio>
        ))}
      </RadioGroup>
    </div>
  );
};
