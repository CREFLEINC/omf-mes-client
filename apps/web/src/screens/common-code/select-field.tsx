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
  disabled?: boolean;
  disabledReason?: string;
  note?: string;
  error?: string;
  placeholder?: string;
  wide?: boolean;
  containerClassName?: string;
}

export const SelectField = ({
  label,
  options,
  value,
  onChange,
  required = false,
  disabled = false,
  disabledReason,
  note,
  error,
  placeholder,
  wide = false,
  containerClassName,
}: SelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const message = error ?? (disabled ? disabledReason : note) ?? undefined;

  const hasEmptyOption = options.some((option) => option.value === '');

  return (
    <div
      className={[wide ? 'field-cell wide-select' : 'field-cell', containerClassName]
        .filter(Boolean)
        .join(' ')}
    >
      <FieldLabel htmlFor={id} label={label} required={required} />
      <Select
        id={id}
        options={options}
        value={value === '' && !hasEmptyOption ? null : value}
        onChange={onChange}
        placeholder={placeholder}
        disabled={disabled}
        invalid={error !== undefined}
        aria-required={required || undefined}
        aria-describedby={message === undefined ? undefined : noteId}
      />
      {message !== undefined && (
        <span id={noteId} className={error === undefined ? 'field-note' : 'field-error'}>
          {message}
        </span>
      )}
    </div>
  );
};
