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
  optionalMark?: string;
  disabled?: boolean;
  disabledReason?: string;
  note?: string;
  info?: string;
  error?: string;
  placeholder?: string;
  wide?: boolean;
  searchPlaceholder?: string;
  className?: string;
}

export const SelectField = ({
  label,
  options,
  value,
  onChange,
  required = false,
  optionalMark,
  disabled = false,
  disabledReason,
  note,
  info,
  error,
  placeholder,
  wide = false,
  searchPlaceholder,
  className,
}: SelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const message = error ?? (disabled ? disabledReason : note) ?? undefined;

  const hasEmptyOption = options.some((option) => option.value === '');

  return (
    <div
      className={['field-cell', wide ? 'wide-select' : null, className]
        .filter((name) => name !== null && name !== undefined)
        .join(' ')}
    >
      <FieldLabel
        htmlFor={id}
        label={label}
        required={required}
        optionalMark={optionalMark}
        info={info}
      />
      <Select
        id={id}
        options={options}
        value={value === '' && !hasEmptyOption ? null : value}
        onChange={onChange}
        placeholder={placeholder}
        {...(searchPlaceholder !== undefined ? { searchPlaceholder } : {})}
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
