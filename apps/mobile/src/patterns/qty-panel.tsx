import { IconButton } from '@crefle/web-ui';
import { useId, useRef, type ReactNode } from 'react';

import './qty-panel.css';

export interface QtyPanelMeter {
  before: number;
  now: number;
  total: number;
}

export interface QtyPanelProps {
  id: string;
  label: string;
  value: string;
  unit: string;
  onChange: (value: string) => void;
  onFocus: () => void;
  padLabel?: string;
  of?: string;
  align?: 'start' | 'end';
  status?: ReactNode;
  meter?: QtyPanelMeter;
  legend?: ReactNode;
  extra?: ReactNode;
  note?: string;
  error?: string;
}

const share = (part: number, total: number) =>
  total <= 0 ? 0 : Math.max(0, Math.min(100, (part / total) * 100));

export const QtyPanel = ({
  id,
  label,
  value,
  unit,
  onChange,
  onFocus,
  padLabel,
  of,
  align = 'start',
  status,
  meter,
  legend,
  extra,
  note,
  error,
}: QtyPanelProps) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const messageId = useId();
  const message = error ?? note;

  return (
    <div
      className={[
        'qty-panel',
        error === undefined ? '' : 'qty-panel--error',
        align === 'end' ? 'qty-panel--end' : '',
      ]
        .filter((name) => name !== '')
        .join(' ')}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('button, a, input') !== null) {
          return;
        }

        inputRef.current?.focus();
        onFocus();
      }}
    >
      <div className="qty-panel__head">
        <label htmlFor={id} className="qty-panel__label">
          {label}
        </label>
        {status}
      </div>

      <div className="qty-panel__value">
        <input
          ref={inputRef}
          id={id}
          className="qty-panel__input"
          inputMode="none"
          autoComplete="off"
          placeholder="0"
          value={value}
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={message === undefined ? undefined : messageId}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          onFocus={onFocus}
        />
        {of === undefined ? null : <span className="qty-panel__of">{of}</span>}
        <span className="qty-panel__unit">{unit}</span>
        {extra === undefined ? null : <span className="qty-panel__extra">{extra}</span>}
        {padLabel === undefined ? null : (
          <IconButton
            className="qty-panel__pad"
            icon="dialpad"
            size="lg"
            aria-label={padLabel}
            onClick={() => {
              inputRef.current?.focus();
              onFocus();
            }}
          />
        )}
      </div>

      {meter === undefined ? null : (
        <div className="qty-panel__meter" aria-hidden="true">
          <span
            className="qty-panel__meter-before"
            style={{ width: `${String(share(meter.before, meter.total))}%` }}
          />
          <span
            className={
              meter.before + meter.now > meter.total
                ? 'qty-panel__meter-now qty-panel__meter-now--over'
                : 'qty-panel__meter-now'
            }
            style={{
              width: `${String(Math.min(share(meter.now, meter.total), 100 - share(meter.before, meter.total)))}%`,
            }}
          />
        </div>
      )}

      {legend === undefined ? null : <div className="qty-panel__legend">{legend}</div>}

      {message === undefined ? null : (
        <p
          id={messageId}
          className={error === undefined ? 'qty-panel__note' : 'qty-panel__note qty-panel__error'}
        >
          {message}
        </p>
      )}
    </div>
  );
};
