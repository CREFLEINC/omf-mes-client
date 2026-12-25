import type { Ref } from 'react';

import { POP_SCAN_ATTR } from '../pop-scan-capture';

export const PcSearchField = ({
  label,
  placeholder,
  value,
  inputRef,
  isLocked = false,
  onChange,
  onSubmit,
}: {
  label: string;
  placeholder: string;
  value: string;
  inputRef?: Ref<HTMLInputElement>;
  isLocked?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) => (
  <label className="psi-cell is-search">
    {label}
    <input
      {...{ [POP_SCAN_ATTR]: '' }}
      ref={inputRef}
      type="text"
      className="psi-input"
      autoComplete="off"
      autoFocus
      placeholder={placeholder}
      value={value}
      disabled={isLocked}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) onSubmit();
      }}
    />
  </label>
);

export const PcSearchTools = ({
  resetLabel,
  submitLabel,
  isLocked = false,
  onReset,
  onSubmit,
}: {
  resetLabel: string;
  submitLabel: string;
  isLocked?: boolean;
  onReset: () => void;
  onSubmit: () => void;
}) => (
  <div className="psi-tools">
    <button type="button" className="psi-btn" disabled={isLocked} onClick={onReset}>
      {resetLabel}
    </button>
    <button
      type="button"
      className="psi-btn"
      aria-keyshortcuts="F8"
      disabled={isLocked}
      onClick={onSubmit}
    >
      {submitLabel}
      <kbd>F8</kbd>
    </button>
  </div>
);
