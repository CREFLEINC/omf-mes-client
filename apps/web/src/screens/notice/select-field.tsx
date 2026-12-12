import { useId } from 'react';

import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';
import type { SelectOption } from './types';

export interface SelectFieldProps {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  note?: string;
  info?: string;
  error?: string;
  placeholder?: string;
  wide?: boolean;
  disabled?: boolean;
  required?: boolean;
}

export const SelectField = ({
  label,
  options,
  value,
  onChange,
  note,
  info,
  error,
  placeholder,
  wide = false,
  disabled = false,
  required = false,
}: SelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const errorId = `${id}-error`;

  const hasEmptyOption = options.some((option) => option.value === '');

  return (
    <div className={wide ? 'field-cell wide-select' : 'field-cell'}>
      <FieldLabel htmlFor={id} label={label} info={info} required={required} />
      <Select
        id={id}
        options={options}
        value={value === '' && !hasEmptyOption ? null : value}
        onChange={onChange}
        disabled={disabled}
        aria-required={required || undefined}
        placeholder={placeholder}
        invalid={error !== undefined || (required && value === '')}
        aria-describedby={
          [error === undefined ? null : errorId, note === undefined ? null : noteId]
            .filter((value) => value !== null)
            .join(' ') || undefined
        }
      />
      {error !== undefined && (
        <span id={errorId} className="field-error">
          {error}
        </span>
      )}
      {note !== undefined && (
        <span id={noteId} className="field-note">
          {note}
        </span>
      )}
    </div>
  );
};
