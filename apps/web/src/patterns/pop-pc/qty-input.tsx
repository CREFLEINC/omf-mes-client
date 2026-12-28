import { useLayoutEffect, useRef, useState, type Ref } from 'react';

import { formatQty, parseQtyInput } from '../package-qty';
import { PU_PAD_INPUT_ATTR } from '../pop-uniform/field';

const grouped = (value: string): string => {
  const qty = parseQtyInput(value);

  return qty === null ? value : formatQty(qty);
};

export const PcQtyInput = ({
  label,
  value,
  allowsDecimal,
  isInvalid,
  isLocked = false,
  placeholder,
  inputRef,
  onFocus,
  onChange,
  onEnter,
  onStep,
}: {
  label: string;
  value: string;
  allowsDecimal: boolean;
  isInvalid: boolean;
  isLocked?: boolean;
  placeholder?: string;
  inputRef?: Ref<HTMLInputElement>;
  onFocus?: () => void;
  onChange: (value: string) => void;
  onEnter?: () => void;
  onStep?: (input: HTMLInputElement, step: 1 | -1) => void;
}) => {
  const focused = useRef<HTMLInputElement | null>(null);
  const [isEditing, setEditing] = useState(false);

  useLayoutEffect(() => {
    if (isEditing) focused.current?.select();
  }, [isEditing]);

  return (
    <input
      {...{ [PU_PAD_INPUT_ATTR]: '' }}
      ref={inputRef}
      type="text"
      inputMode="decimal"
      className="psi-input psi-qty"
      aria-label={label}
      aria-invalid={isInvalid || undefined}
      autoComplete="off"
      placeholder={placeholder}
      value={isEditing ? value : grouped(value)}
      disabled={isLocked}
      onFocus={(event) => {
        focused.current = event.target;
        setEditing(true);
        onFocus?.();
      }}
      onBlur={() => {
        setEditing(false);
      }}
      onClick={(event) => {
        event.stopPropagation();
      }}
      onChange={(event) => {
        const next = event.target.value.replace(/,/g, '').trim();

        if ((allowsDecimal ? /^\d*\.?\d*$/u : /^\d*$/u).test(next)) onChange(next);
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') onEnter?.();
        if (onStep === undefined) return;
        if (event.key === 'Enter' || event.key === 'ArrowDown') {
          event.preventDefault();
          onStep(event.currentTarget, 1);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          onStep(event.currentTarget, -1);
        }
      }}
    />
  );
};
