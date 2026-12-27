import { Select as PlainSelect } from '@crefle/web-ui';
import { useId } from 'react';

import { PagedSelect, Select, type PagedOption, type PagedSource } from '../../patterns/select';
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
  info?: string;
  error?: string;
  placeholder?: string;
  paged?: PagedSource;
  onOptionChange?: (option: PagedOption) => void;
  wide?: boolean;
  searchable?: boolean;
  className?: string;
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
  info,
  error,
  placeholder,
  paged,
  onOptionChange,
  wide = false,
  searchable = true,
  className,
}: SelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const message = error ?? (disabled ? disabledReason : note) ?? undefined;

  const hasEmptyOption = options.some((option) => option.value === '');
  const SelectControl = searchable ? Select : PlainSelect;

  return (
    <div
      className={['field-cell', wide ? 'wide-select' : '', className ?? '']
        .filter(Boolean)
        .join(' ')}
    >
      <FieldLabel htmlFor={id} label={label} required={required} info={info} />
      {paged === undefined ? (
        <SelectControl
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
      ) : (
        <PagedSelect
          {...paged}
          {...(onOptionChange !== undefined ? { onOptionChange } : {})}
          id={id}
          leadingOptions={options}
          value={value === '' && !hasEmptyOption ? null : value}
          onChange={onChange}
          placeholder={placeholder}
          disabled={disabled}
          invalid={error !== undefined}
          aria-required={required || undefined}
          aria-describedby={message === undefined ? undefined : noteId}
        />
      )}
      {message !== undefined && (
        <span id={noteId} className={error === undefined ? 'field-note' : 'field-error'}>
          {message}
        </span>
      )}
    </div>
  );
};
