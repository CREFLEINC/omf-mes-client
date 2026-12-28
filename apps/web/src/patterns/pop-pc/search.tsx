import { useRef, type Ref } from 'react';

import { POP_SCAN_ATTR } from '../pop-scan-capture';
import { puCx } from '../pop-uniform';

export const PcSearchField = ({
  label,
  placeholder,
  value,
  inputRef,
  isLocked = false,
  isSide = false,
  onChange,
  onSubmit,
}: {
  label: string;
  placeholder?: string;
  value: string;
  inputRef?: Ref<HTMLInputElement>;
  isLocked?: boolean;
  isSide?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) => {
  const submitted = useRef<string | null>(null);

  return (
    <label className={puCx('psi-cell is-search', isSide && 'is-side')}>
      {label}
      <input
        {...(isSide ? {} : { [POP_SCAN_ATTR]: '' })}
        ref={inputRef}
        type="text"
        className="psi-input"
        autoComplete="off"
        autoFocus={!isSide}
        placeholder={placeholder}
        value={value}
        disabled={isLocked}
        onChange={(event) => {
          submitted.current = null;
          onChange(event.target.value);
        }}
        onMouseDown={(event) => {
          if (submitted.current !== value || value === '') return;
          submitted.current = null;
          event.preventDefault();
          event.currentTarget.focus();
          event.currentTarget.select();
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          submitted.current = value;
          onSubmit();
        }}
      />
    </label>
  );
};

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
