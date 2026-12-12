import { useId, type Ref } from 'react';

import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';
import type { SelectOption } from './types';

export interface SelectFieldProps {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  note?: string;
  error?: string;
  placeholder?: string;
  wide?: boolean;
  disabled?: boolean;
  labelNote?: string;
  required?: boolean;
  optionalMark?: string;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

export const SelectField = ({
  label,
  options,
  value,
  onChange,
  note,
  error,
  placeholder,
  wide = false,
  disabled = false,
  labelNote,
  required,
  optionalMark,
  className,
  ref,
}: SelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const errorId = `${id}-error`;

  const hasEmptyOption = options.some((option) => option.value === '');

  return (
    <div
      className={['field-cell', wide ? 'wide-select' : null, className ?? null]
        .filter((name) => name !== null)
        .join(' ')}
    >
      <FieldLabel
        htmlFor={id}
        label={label}
        note={labelNote}
        required={required}
        optionalMark={optionalMark}
      />
      <Select
        ref={ref}
        id={id}
        options={options}
        value={value === '' && !hasEmptyOption ? null : value}
        onChange={onChange}
        disabled={disabled}
        placeholder={placeholder}
        invalid={error !== undefined}
        aria-describedby={
          [error === undefined ? null : errorId, note === undefined ? null : noteId]
            .filter((value) => value !== null)
            .join(' ') || undefined
        }
      />
      {(error !== undefined || note !== undefined) && (
        <div className="terminal-map-field-messages">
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
      )}
    </div>
  );
};
