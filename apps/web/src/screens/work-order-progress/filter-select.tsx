import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { Select } from '../../patterns/select';

const t = messages.workOrderProgress.filters;

export interface FilterSelectProps {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  disabled: boolean;
  className?: string;
  searchable?: boolean;
  fitValue?: boolean;
  onChange: (value: string) => void;
}

export const FilterSelect = ({
  label,
  options,
  value,
  disabled,
  className,
  searchable = false,
  fitValue = false,
  onChange,
}: FilterSelectProps) => {
  const id = useId();

  return (
    <div className={className === undefined ? 'field-cell' : `field-cell ${className}`}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <Select
        disabled={disabled}
        id={id}
        options={[{ value: '', label: t.all }, ...options]}
        searchable={searchable}
        fitValue={fitValue}
        value={value}
        onChange={onChange}
      />
    </div>
  );
};
