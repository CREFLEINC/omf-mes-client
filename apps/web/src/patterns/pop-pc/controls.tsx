import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { puCx } from '../pop-uniform';

export const PcButton = ({
  shortcut,
  isPrimary = false,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { shortcut?: 'F8' | 'F9'; isPrimary?: boolean }) => (
  <button
    {...rest}
    type="button"
    className={puCx('psi-btn', isPrimary && 'is-primary', className)}
    aria-keyshortcuts={shortcut}
  >
    {children}
    {shortcut === undefined ? null : <kbd>{shortcut}</kbd>}
  </button>
);

export const PcChoices = <Value extends string>({
  label,
  value,
  options,
  isLocked = false,
  onChange,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; text: string }[];
  isLocked?: boolean;
  onChange: (value: Value) => void;
}) => (
  <div className="psi-choices" role="group" aria-label={label}>
    {options.map((each) => (
      <button
        key={each.value}
        type="button"
        aria-pressed={value === each.value}
        disabled={isLocked}
        onClick={() => {
          if (each.value !== value) onChange(each.value);
        }}
      >
        {each.text}
      </button>
    ))}
  </div>
);

export const PcSelect = <Value extends string>({
  label,
  value,
  options,
  isWide = false,
  isLocked = false,
  onChange,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; text: string }[];
  isWide?: boolean;
  isLocked?: boolean;
  onChange: (value: Value) => void;
}) => (
  <label className="psi-cell">
    {label}
    <select
      className={puCx('psi-input', isWide ? 'psi-wh' : 'psi-state')}
      value={value}
      disabled={isLocked}
      onChange={(event) => {
        const next = options.find((each) => each.value === event.target.value);

        if (next !== undefined) onChange(next.value);
      }}
    >
      {options.map((each) => (
        <option key={each.value} value={each.value}>
          {each.text}
        </option>
      ))}
    </select>
  </label>
);

export const PcSection = ({
  title,
  head,
  tools,
  pages,
  children,
}: {
  title: ReactNode;
  head?: ReactNode;
  tools?: ReactNode;
  pages?: ReactNode;
  children: ReactNode;
}) => (
  <section className="psi-section">
    <div className="psi-head">
      <h2>{title}</h2>
      {head}
      {tools === undefined ? null : <div className="psi-tools">{tools}</div>}
      {pages}
    </div>
    {children}
  </section>
);
