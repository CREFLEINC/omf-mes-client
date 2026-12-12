import { type SelectItems } from '@crefle/web-ui';
import { useId } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';

export interface SelectFieldProps {
  label: string;
  options: SelectItems;
  value: string;
  onChange: (value: string) => void;
  note?: string;
  error?: string;
  placeholder?: string;
  wide?: boolean;
  disabled?: boolean;
  required?: boolean;
  info?: string;
}

const hasEmptyValue = (options: SelectItems): boolean =>
  options.some((item) =>
    'options' in item ? item.options.some((option) => option.value === '') : item.value === '',
  );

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
  required = false,
  info,
}: SelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const errorId = `${id}-error`;

  const hasEmptyOption = hasEmptyValue(options);

  const describedBy = [note === undefined ? null : noteId, error === undefined ? null : errorId]
    .filter((candidate): candidate is string => candidate !== null)
    .join(' ');

  return (
    <div className={wide ? 'field-cell wide-select' : 'field-cell'}>
      {info === undefined ? (
        <FieldLabel htmlFor={id} label={label} required={required} />
      ) : (
        <InfoLabel htmlFor={id} label={label} info={info} required={required} />
      )}
      <Select
        id={id}
        options={options}
        value={value === '' && !hasEmptyOption ? null : value}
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
