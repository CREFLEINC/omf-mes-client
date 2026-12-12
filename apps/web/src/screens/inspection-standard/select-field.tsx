import { useId } from 'react';

import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';
import type { SelectOption } from './types';

export interface SelectFieldProps {
  id?: string;
  className?: string;
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  note?: string;
  error?: string;
  invalid?: boolean;
  placeholder?: string;
  hint?: string;
}

export const SelectField = ({
  id: givenId,
  className,
  label,
  options,
  value,
  onChange,
  required = false,
  disabled = false,
  disabledReason,
  note,
  error,
  invalid = false,
  placeholder,
  hint,
}: SelectFieldProps) => {
  const fallbackId = useId();
  const id = givenId ?? fallbackId;
  const noteId = `${id}-note`;
  const message = error ?? (disabled ? disabledReason : note) ?? undefined;
  const hintId = `${id}-hint`;
  const describedBy = [message === undefined ? null : noteId, hint === undefined ? null : hintId]
    .filter((part) => part !== null)
    .join(' ');

  return (
    <div className={className === undefined ? 'field-cell' : `field-cell ${className}`}>
      <FieldLabel
        htmlFor={id}
        label={label}
        required={required}
        {...(hint === undefined ? {} : { hint, hintId })}
      />
      <Select
        id={id}
        options={options}
        value={value === '' ? null : value}
        onChange={onChange}
        placeholder={placeholder}
        disabled={disabled}
        invalid={error !== undefined || invalid}
        aria-required={required || undefined}
        aria-describedby={describedBy === '' ? undefined : describedBy}
      />
      {message !== undefined && (
        <span id={noteId} className={error === undefined ? 'field-note' : 'field-error'}>
          {message}
        </span>
      )}
    </div>
  );
};
