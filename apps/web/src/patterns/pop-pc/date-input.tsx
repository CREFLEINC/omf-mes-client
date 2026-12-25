import { useState } from 'react';

import { isoDateOf } from './date-text';

export const PcDateInput = ({
  label,
  value,
  isInvalid,
  isLocked = false,
  onChange,
}: {
  label: string;
  value: string;
  isInvalid: boolean;
  isLocked?: boolean;
  onChange: (date: string) => void;
}) => {
  const [typed, setTyped] = useState<string | null>(null);

  return (
    <input
      type="text"
      inputMode="numeric"
      className="psi-input psi-date"
      aria-label={label}
      aria-invalid={isInvalid || undefined}
      autoComplete="off"
      disabled={isLocked}
      maxLength={10}
      value={typed ?? value}
      onFocus={(event) => {
        event.target.select();
      }}
      onChange={(event) => {
        const date = isoDateOf(event.target.value);

        setTyped(event.target.value);
        if (date !== null && date !== value) onChange(date);
      }}
      onBlur={() => {
        setTyped(null);
      }}
    />
  );
};
