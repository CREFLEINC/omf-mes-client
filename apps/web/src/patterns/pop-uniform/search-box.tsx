import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { PuManualDialog } from './field';
import { PuIcon } from './icon';
import { puCx } from './layout';
import './search-box.css';

const t = messages.popUniform;

export const PuSearchBox = ({
  value,
  onChange,
  label,
  heading,
  placeholder,
  disabled = false,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  heading?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) => {
  const inputId = useId();
  const [isOpen, setOpen] = useState(false);
  const open = (): void => {
    if (!disabled) setOpen(true);
  };

  return (
    <div className="pu-field">
      <label className="pu-label" htmlFor={inputId}>
        {heading ?? label}
      </label>
      <div className={puCx('pu-input pu-search', className)}>
        <PuIcon name="search" />
        <input
          id={inputId}
          type="search"
          readOnly
          value={value}
          aria-label={label}
          placeholder={placeholder}
          aria-haspopup="dialog"
          disabled={disabled}
          autoComplete="off"
          onClick={open}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              open();
            }
          }}
        />
        {value !== '' && !disabled ? (
          <button
            type="button"
            className="pu-search-clear"
            aria-label={t.search.clear}
            title={t.search.clear}
            onClick={() => {
              onChange('');
            }}
          >
            <PuIcon name="x" />
          </button>
        ) : null}
      </div>
      {isOpen ? (
        <PuManualDialog
          label={label}
          search
          placeholder={t.scan.manualPlaceholder(heading ?? label)}
          initialValue={value}
          onClose={() => {
            setOpen(false);
          }}
          onSubmit={(entered) => {
            setOpen(false);
            onChange(entered);
          }}
        />
      ) : null}
    </div>
  );
};
