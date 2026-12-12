import type { ReactNode } from 'react';

import { Button, type ButtonSize } from '@crefle/web-ui';

import './numeric-keypad.css';

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export const appendDigit = (value: string, digit: string, dropLeadingZero = false): string =>
  dropLeadingZero && value === '0' ? digit : `${value}${digit}`;

export interface NumericKeypadProps {
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  max?: number;
  disabled?: boolean;
  allowDecimal?: boolean;
  keepDecimalKey?: boolean;
  dropLeadingZero?: boolean;
  decimalLabel?: string;
  backspaceLabel: string;
  backspaceGlyph?: ReactNode;
  clearLabel: string;
  label: string;
  keySize?: ButtonSize;
  className?: string;
}

export const NumericKeypad = ({
  value,
  onChange,
  maxLength,
  max,
  disabled = false,
  allowDecimal = false,
  keepDecimalKey = false,
  dropLeadingZero = false,
  decimalLabel,
  backspaceLabel,
  backspaceGlyph = '←',
  clearLabel,
  label,
  keySize = 'xl',
  className,
}: NumericKeypadProps) => {
  const full = maxLength !== undefined && value.length >= maxLength;

  const append = (digit: string) => {
    const next = appendDigit(value, digit, dropLeadingZero);

    if (max !== undefined && Number(next) > max) return;

    onChange(next);
  };

  return (
    <div
      className={['omf-numeric-keypad', className].filter(Boolean).join(' ')}
      role="group"
      aria-label={label}
    >
      {DIGITS.map((digit) => (
        <Button
          key={digit}
          type="button"
          variant="outlined"
          size={keySize}
          disabled={disabled || full}
          onClick={() => {
            append(digit);
          }}
        >
          {digit}
        </Button>
      ))}
      <Button
        type="button"
        variant="outlined"
        size={keySize}
        className="omf-numeric-keypad__backspace"
        disabled={disabled || value === ''}
        aria-label={backspaceLabel}
        onClick={() => {
          onChange(value.slice(0, -1));
        }}
      >
        {backspaceGlyph}
      </Button>
      <Button
        type="button"
        variant="outlined"
        size={keySize}
        className="omf-numeric-keypad__zero"
        disabled={disabled || full}
        onClick={() => {
          append('0');
        }}
      >
        0
      </Button>
      <Button
        type="button"
        variant="outlined"
        size={keySize}
        className="omf-numeric-keypad__clear"
        disabled={disabled || value === ''}
        onClick={() => {
          onChange('');
        }}
      >
        {clearLabel}
      </Button>
      {allowDecimal || keepDecimalKey ? (
        <Button
          type="button"
          variant="outlined"
          size={keySize}
          className="omf-numeric-keypad__decimal"
          disabled={!allowDecimal || disabled || full || value.includes('.')}
          aria-label={decimalLabel}
          onClick={() => {
            onChange(value === '' ? '0.' : `${value}.`);
          }}
        >
          .
        </Button>
      ) : null}
    </div>
  );
};
