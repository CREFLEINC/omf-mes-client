import { type ReactNode, useId } from 'react';

import { ItemSelect } from '../../patterns/item-select';
import { PagedSelect, Select, type PagedSource } from '../../patterns/select';
import { FieldLabel } from './field-label';
import type { SelectOption } from './types';

export type SelectOptionWidth = 'code' | 'codeName';

export interface SelectFieldProps {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  note?: string;
  placeholder?: string;
  paged?: PagedSource;
  optionWidth?: SelectOptionWidth;
  fixedWidth?: boolean;
  required?: boolean;
  labelHint?: ReactNode;
}

export const SelectField = ({
  label,
  options,
  value,
  onChange,
  note,
  placeholder,
  paged,
  optionWidth,
  fixedWidth = false,
  required = false,
  labelHint,
}: SelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;

  const hasEmptyOption = options.some((option) => option.value === '');

  const isWide = optionWidth !== undefined;

  return (
    <div
      className={
        fixedWidth ? 'field-cell filter-field-md' : isWide ? 'field-cell wide-select' : 'field-cell'
      }
    >
      <FieldLabel htmlFor={id} label={label} required={required} hint={labelHint} />
      {paged === undefined ? (
        <Select
          id={id}
          options={options}
          value={value === '' && !hasEmptyOption ? null : value}
          onChange={onChange}
          placeholder={placeholder}
          aria-required={required || undefined}
          aria-describedby={note === undefined ? undefined : noteId}
        />
      ) : (
        <PagedSelect
          {...paged}
          id={id}
          leadingOptions={options}
          value={value === '' && !hasEmptyOption ? null : value}
          onChange={onChange}
          placeholder={placeholder}
          aria-required={required || undefined}
          aria-describedby={note === undefined ? undefined : noteId}
        />
      )}
      {note !== undefined && (
        <span id={noteId} className="field-note">
          {note}
        </span>
      )}
    </div>
  );
};

export interface ItemSelectFieldProps extends Omit<SelectFieldProps, 'options' | 'optionWidth'> {
  leadingOptions?: SelectOption[];
}

export const ItemSelectField = ({
  label,
  value,
  onChange,
  note,
  placeholder,
  leadingOptions,
  fixedWidth = false,
}: ItemSelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const hasEmptyOption = leadingOptions?.some((option) => option.value === '') ?? false;

  return (
    <div className={fixedWidth ? 'field-cell filter-field-md' : 'field-cell wide-select'}>
      <FieldLabel htmlFor={id} label={label} />
      <ItemSelect
        id={id}
        includeInactive
        {...(leadingOptions !== undefined ? { leadingOptions } : {})}
        value={value === '' && !hasEmptyOption ? null : value}
        onChange={onChange}
        placeholder={placeholder}
        aria-describedby={note === undefined ? undefined : noteId}
      />
      {note !== undefined && (
        <span id={noteId} className="field-note">
          {note}
        </span>
      )}
    </div>
  );
};
