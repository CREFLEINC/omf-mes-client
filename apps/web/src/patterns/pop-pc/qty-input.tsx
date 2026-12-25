import type { Ref } from 'react';

import { PU_PAD_INPUT_ATTR } from '../pop-uniform/field';

export const PcQtyInput = ({
  label,
  value,
  allowsDecimal,
  isInvalid,
  isLocked = false,
  inputRef,
  onFocus,
  onChange,
  onEnter,
}: {
  label: string;
  value: string;
  allowsDecimal: boolean;
  isInvalid: boolean;
  isLocked?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  onFocus?: () => void;
  onChange: (value: string) => void;
  onEnter?: () => void;
}) => (
  <input
    {...{ [PU_PAD_INPUT_ATTR]: '' }}
    ref={inputRef}
    type="text"
    inputMode="decimal"
    className="psi-input psi-qty"
    aria-label={label}
    aria-invalid={isInvalid || undefined}
    autoComplete="off"
    value={value}
    disabled={isLocked}
    onFocus={(event) => {
      event.target.select();
      onFocus?.();
    }}
    onClick={(event) => {
      event.stopPropagation();
    }}
    onChange={(event) => {
      const next = event.target.value.replace(/,/g, '').trim();

      if ((allowsDecimal ? /^\d*\.?\d*$/u : /^\d*$/u).test(next)) onChange(next);
    }}
    onKeyDown={(event) => {
      if (event.key === 'Enter' && !event.nativeEvent.isComposing) onEnter?.();
    }}
  />
);
