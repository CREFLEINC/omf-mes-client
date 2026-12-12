import { useId } from 'react';

import { ItemSelect } from '../../patterns/item-select';
import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';
import type { CodeOption } from './options';

export interface SelectFieldProps {
  id?: string;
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
  info?: string;
}

export const SelectField = ({
  id: idProp,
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
  info,
}: SelectFieldProps) => {
  const fallbackId = useId();
  const id = idProp ?? fallbackId;
  const noteId = `${id}-note`;
  const message = error ?? (disabled ? disabledReason : note) ?? undefined;

  const hasEmptyOption = options.some((option) => option.value === '');

  return (
    <div className="field-cell">
      <FieldLabel htmlFor={id} label={label} required={required} info={info} />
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

export interface ItemSelectFieldProps extends Omit<SelectFieldProps, 'id' | 'options' | 'note'> {
  leadingOptions?: CodeOption[];
}

export const ItemSelectField = ({
  label,
  value,
  onChange,
  required = false,
  disabled = false,
  disabledReason,
  error,
  placeholder,
  leadingOptions,
}: ItemSelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const message = error ?? (disabled ? disabledReason : undefined);
  const hasEmptyOption = leadingOptions?.some((option) => option.value === '') ?? false;

  return (
    <div className="field-cell">
      <FieldLabel htmlFor={id} label={label} required={required} />
      <ItemSelect
        id={id}
        includeInactive
        {...(leadingOptions !== undefined ? { leadingOptions } : {})}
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
