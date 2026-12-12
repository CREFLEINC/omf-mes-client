import { Icon } from '@crefle/web-ui';
import { useEffect, useId, useRef, useState } from 'react';

import type { TimeFieldLabels } from './time-field';

const twoDigits = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => String(index).padStart(2, '0'));

const HOURS = twoDigits(24);
const MINUTES = twoDigits(60);

export interface LegacyTimeFieldProps {
  labels: TimeFieldLabels;
  hour: string;
  minute: string;
  onChange: (hour: string, minute: string) => void;
  disabled: boolean;
  invalid: boolean;
  describedBy?: string;
  blockedTimes?: readonly string[];
}

export const LegacyTimeField = ({
  labels,
  hour,
  minute,
  onChange,
  disabled,
  invalid,
  describedBy,
  blockedTimes,
}: LegacyTimeFieldProps) => {
  const popupId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [opensUp, setOpensUp] = useState(false);
  const [draftHour, setDraftHour] = useState(hour);

  const hasValue = hour !== '' && minute !== '';

  const close = (): void => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const open = (): void => {
    const trigger = triggerRef.current;

    if (trigger !== null) {
      const rect = trigger.getBoundingClientRect();
      setOpensUp(rect.bottom + 320 > window.innerHeight && rect.top > 320);
    }
    setDraftHour(hour);
    setOpen(true);
  };

  useEffect(() => {
    if (!isOpen) return undefined;

    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };

    document.addEventListener('pointerdown', onPointerDown);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const root = rootRef.current;

    root?.querySelectorAll<HTMLElement>('.time-picker-legacy-column').forEach((column) => {
      const selected = column.querySelector<HTMLElement>('[aria-selected="true"]');

      column.scrollTop = selected === null ? 0 : selected.offsetTop - column.clientHeight / 2;
    });
    (
      root?.querySelector<HTMLElement>('[data-column="hour"] [aria-selected="true"]') ??
      root?.querySelector<HTMLElement>('[data-column="hour"] [role="option"]')
    )?.focus();
  }, [isOpen]);

  const column = (
    kind: 'hour' | 'minute',
    values: string[],
    selected: string,
    onPick: (value: string) => void,
  ) => (
    <div className="time-picker-legacy-column-wrap">
      <span className="time-picker-legacy-column-label" aria-hidden="true">
        {kind === 'hour' ? labels.hourHead : labels.minuteHead}
      </span>
      <div
        role="listbox"
        aria-label={kind === 'hour' ? labels.hourList : labels.minuteList}
        className="time-picker-legacy-column"
        data-column={kind}
      >
        {values.map((value) => (
          <button
            key={value}
            type="button"
            role="option"
            aria-selected={value === selected}
            aria-disabled={
              kind === 'minute' &&
              (draftHour === '' || blockedTimes?.includes(`${draftHour}:${value}`) === true)
                ? true
                : undefined
            }
            className="time-picker-legacy-option"
            onClick={() => {
              if (kind === 'minute' && draftHour === '') return;
              if (kind === 'minute' && blockedTimes?.includes(`${draftHour}:${value}`) === true)
                return;

              onPick(value);
            }}
          >
            {value}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div ref={rootRef} className="time-picker">
      <button
        ref={triggerRef}
        type="button"
        className="time-picker-legacy-trigger"
        aria-label={labels.field}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? popupId : undefined}
        aria-required
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        data-open={isOpen || undefined}
        data-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => {
          if (isOpen) setOpen(false);
          else open();
        }}
      >
        <span className={hasValue ? undefined : 'time-picker-legacy-placeholder'}>
          {hasValue ? `${hour}:${minute}` : labels.placeholder}
        </span>
        <Icon name="schedule" size={20} />
      </button>

      {isOpen && (
        <div
          id={popupId}
          role="dialog"
          aria-label={labels.field}
          className="time-picker-legacy-popup"
          data-placement={opensUp ? 'up' : 'down'}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              close();
            }
          }}
        >
          {column('hour', HOURS, draftHour, setDraftHour)}
          {column('minute', MINUTES, draftHour === hour ? minute : '', (value) => {
            onChange(draftHour, value);
            close();
          })}
        </div>
      )}
    </div>
  );
};
