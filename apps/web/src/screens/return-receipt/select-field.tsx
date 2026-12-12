import { type SelectOption, type SelectOptionGroup } from '@crefle/web-ui';
import { useId } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { Select } from '../../patterns/select';

export interface SelectFieldProps {
  fitValue?: boolean;
  label: string;
  options: (SelectOption | SelectOptionGroup)[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  note?: string;
  info?: string;
  error?: string;
  disabled?: boolean;
  disabledReason?: string;
  wide?: boolean;
}

export const SelectField = ({
  fitValue = false,
  label,
  options,
  value,
  onChange,
  required = false,
  placeholder,
  note,
  info,
  error,
  disabled = false,
  disabledReason,
  wide = false,
}: SelectFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const errorId = `${id}-error`;
  const reasonId = `${id}-reason`;
  const isLocked = disabled && disabledReason !== undefined;
  const describedBy = [
    isLocked ? reasonId : undefined,
    error === undefined ? undefined : errorId,
    note === undefined ? undefined : noteId,
  ]
    .filter((part): part is string => part !== undefined)
    .join(' ');
  const labelNode = (
    <span className="field-label">
      <label htmlFor={id}>{label}</label>
      {required && (
        <span className="required-mark" aria-hidden="true">
          {' *'}
        </span>
      )}
    </span>
  );

  return (
    <div className={wide ? 'field-cell wide-select' : 'field-cell'}>
      {info === undefined ? (
        labelNode
      ) : (
        <span className="info-label">
          {labelNode}
          <InfoTip text={info} />
        </span>
      )}
      <Select
        id={id}
        fitValue={fitValue}
        options={options}
        value={value === '' ? null : value}
        placeholder={placeholder}
        disabled={disabled}
        invalid={error !== undefined}
        aria-required={required || undefined}
        aria-describedby={describedBy === '' ? undefined : describedBy}
        onChange={(next) => onChange(next ?? '')}
      />
      {isLocked && (
        <span id={reasonId} className="field-note">
          {disabledReason}
        </span>
      )}
      {error !== undefined && (
        <span id={errorId} className="field-error" role="alert">
          {error}
        </span>
      )}
      {note !== undefined && (
        <span id={noteId} className="field-note">
          {note}
        </span>
      )}
    </div>
  );
};
