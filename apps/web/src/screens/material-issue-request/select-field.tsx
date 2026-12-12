import { useId } from 'react';

import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';
import type { SelectOption } from './types';

export interface SelectFieldProps {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  note?: string;
  info?: string;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
  wide?: boolean;
  className?: string;
}

export const SelectField = ({
  label,
  options,
  value,
  onChange,
  required = false,
  note,
  info,
  placeholder,
  error,
  disabled = false,
  wide = false,
  className,
}: SelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const errorId = `${id}-error`;

  const describedBy = [note === undefined ? null : noteId, error === undefined ? null : errorId]
    .filter((candidate): candidate is string => candidate !== null)
    .join(' ');

  return (
    <div
      className={['field-cell', wide ? 'wide-select' : null, className ?? null]
        .filter((name): name is string => name !== null)
        .join(' ')}
    >
      <FieldLabel htmlFor={id} label={label} required={required} info={info} />
      <Select
        id={id}
        options={options}
        value={value === '' ? null : value}
        onChange={onChange}
        placeholder={placeholder}
        disabled={disabled}
        invalid={error !== undefined}
        aria-required={required || undefined}
        aria-describedby={describedBy === '' ? undefined : describedBy}
      />
      {note !== undefined && (
        <span id={noteId} className="field-note">
          {note}
        </span>
      )}
      {error !== undefined && (
        <span id={errorId} className="field-error">
          {error}
        </span>
      )}
    </div>
  );
};
