import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { messages } from '@omf-mes/i18n';

import { puCx } from '../pop-uniform';
import { POP_TAB_COUNT_MAX, PopWorkBadge } from '../pop-work-badge';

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
  options: readonly { value: Value; text: string; workCount?: number }[];
  isLocked?: boolean;
  onChange: (value: Value) => void;
}) => (
  <div className="psi-choices" role="group" aria-label={label}>
    {options.map((each) => (
      <button
        key={each.value}
        type="button"
        aria-pressed={value === each.value}
        aria-label={
          each.workCount !== undefined && each.workCount > 0
            ? messages.popChrome.remaining.count(each.text, each.workCount)
            : undefined
        }
        disabled={isLocked}
        onClick={() => {
          if (each.value !== value) onChange(each.value);
        }}
      >
        {each.text}
        <PopWorkBadge count={each.workCount ?? 0} max={POP_TAB_COUNT_MAX} isAlert />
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
