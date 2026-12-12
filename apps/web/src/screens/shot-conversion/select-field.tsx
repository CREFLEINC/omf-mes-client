import { useId } from 'react';

import { ItemSelect } from '../../patterns/item-select';
import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';
import type { CodeOption } from './options';

export interface SelectFieldProps {
  label: string;
  options: CodeOption[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  note?: string;
  error?: string;
  placeholder?: string;
  searchItems?: boolean;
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
  searchItems = false,
}: SelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const message = error ?? (disabled ? disabledReason : note) ?? undefined;

  const hasEmptyOption = options.some((option) => option.value === '');
  const control = {
    id,
    value: value === '' && !hasEmptyOption ? null : value,
    onChange,
    placeholder,
    disabled,
    invalid: error !== undefined,
    'aria-required': required || undefined,
    'aria-describedby': message === undefined ? undefined : noteId,
  };

  return (
    <div className="field-cell">
      <FieldLabel htmlFor={id} label={label} required={required} />
      {searchItems ? (
        <ItemSelect {...control} includeInactive leadingOptions={options} />
      ) : (
        <Select {...control} options={options} />
      )}
      {message !== undefined && (
        <span id={noteId} className={error === undefined ? 'field-note' : 'field-error'}>
          {message}
        </span>
      )}
    </div>
  );
};
