import { useId } from 'react';

import { PartnerSelect } from '../../patterns/partner-select';
import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';
import type { SelectOption } from './types';

export interface SelectFieldProps {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  note?: string;
  placeholder?: string;
  wide?: boolean;
  filterWidth?: 'sm' | 'md';
  partners?: boolean;
}

export const SelectField = ({
  label,
  options,
  value,
  onChange,
  note,
  placeholder,
  wide = false,
  filterWidth,
  partners = false,
}: SelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;

  const hasEmptyOption = options.some((option) => option.value === '');

  return (
    <div
      className={
        filterWidth !== undefined
          ? `field-cell filter-field-${filterWidth}`
          : wide
            ? 'field-cell wide-select'
            : 'field-cell'
      }
    >
      <FieldLabel htmlFor={id} label={label} />
      {partners ? (
        <PartnerSelect
          id={id}
          includeInactive
          leadingOptions={options}
          value={value === '' && !hasEmptyOption ? null : value}
          onChange={onChange}
          {...(placeholder === undefined ? {} : { placeholder })}
          aria-describedby={note === undefined ? undefined : noteId}
        />
      ) : (
        <Select
          id={id}
          options={options}
          value={value === '' && !hasEmptyOption ? null : value}
          onChange={onChange}
          placeholder={placeholder}
          aria-describedby={note === undefined ? undefined : noteId}
        />
      )}
      {note !== undefined && (
        <span id={noteId} className="field-note">
          {note}
        </span>
      )}
    </div>
  );
};
