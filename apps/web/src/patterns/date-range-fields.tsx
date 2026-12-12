import { DatePicker } from '@crefle/web-ui';
import { useId, type ReactNode } from 'react';

import { InfoTip } from './info-tip';

export interface DateRangeFieldsProps {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  startLabel: string;
  endLabel: string;
  hideLabels?: boolean;
  required?: boolean;
  info?: string;
  clearable?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  placeholder?: string;
  placeholders?: readonly [string, string];
  min?: string;
  max?: string;
  describedBy?: string;
  className?: string;
  note?: ReactNode;
}

const earlier = (a: string | undefined, b: string): string => (a !== undefined && a < b ? a : b);
const later = (a: string | undefined, b: string): string => (a !== undefined && a > b ? a : b);

export const DateRangeFields = ({
  from,
  to,
  onChange,
  startLabel,
  endLabel,
  hideLabels = false,
  required = false,
  info,
  clearable = false,
  disabled,
  invalid,
  placeholder,
  placeholders,
  min,
  max,
  describedBy,
  className,
  note,
}: DateRangeFieldsProps) => {
  const id = useId();
  const startId = `${id}-from`;
  const endId = `${id}-to`;

  const picker = (side: 'from' | 'to') => {
    const isStart = side === 'from';
    const label = isStart ? startLabel : endLabel;
    const value = isStart ? from : to;
    const set = (next: string | null): void => {
      const date = next ?? '';
      if (isStart) onChange(date, to);
      else onChange(from, date);
    };
    const common = {
      id: isStart ? startId : endId,
      value: value === '' ? null : value,
      placeholder: hideLabels ? label : (placeholders?.[isStart ? 0 : 1] ?? placeholder),
      'aria-label': hideLabels ? label : undefined,
      'aria-required': required ? true : undefined,
      'aria-describedby': describedBy,
      disabled,
      invalid,
      min: isStart ? min : from === '' ? min : later(min, from),
      max: isStart ? (to === '' ? max : earlier(max, to)) : max,
    };

    return clearable ? (
      <DatePicker {...common} clearable onChange={set} />
    ) : (
      <DatePicker {...common} onChange={set} />
    );
  };

  if (hideLabels) {
    return (
      <div className="date-range-fields">
        {picker('from')}
        {picker('to')}
      </div>
    );
  }

  const cell = (side: 'from' | 'to') => {
    const isStart = side === 'from';

    return (
      <div className={className === undefined ? 'field-cell' : `field-cell ${className}`}>
        <span className={isStart && info !== undefined ? 'info-label' : 'field-label'}>
          <label
            className={isStart && info !== undefined ? 'field-label' : undefined}
            htmlFor={isStart ? startId : endId}
          >
            {isStart ? startLabel : endLabel}
          </label>
          {required && (
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          )}
          {isStart && info !== undefined && <InfoTip text={info} />}
        </span>
        {picker(side)}
      </div>
    );
  };

  return (
    <div className="date-range-fields">
      {cell('from')}
      {cell('to')}
      {note}
    </div>
  );
};
