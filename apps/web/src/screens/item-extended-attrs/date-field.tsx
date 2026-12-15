import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { FieldLabel } from './field-label';

export interface DateFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  note?: string;
  error?: string;
}

export const DateField = ({
  label,
  value,
  onChange,
  required = false,
  disabled = false,
  note,
  error,
}: DateFieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const message = error ?? note;

  return (
    <div className="field-cell">
      <FieldLabel htmlFor={id} label={label} required={required} />
      <DatePicker
        id={id}
        value={value === '' ? null : value}
        onChange={onChange}
        placeholder={messages.common.selectDate}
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
