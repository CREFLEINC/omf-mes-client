import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

const steps = (count: number, step: number): string[] =>
  Array.from({ length: count }, (_, index) => String(index * step).padStart(2, '0'));

const HOURS = steps(24, 1);
const MINUTES = steps(12, 5);

const VALID = /^([01]\d|2[0-3]):[0-5]\d$/;

export const sanitizeTime = (raw: string): string => {
  let out = '';
  for (const char of raw.replace(/\D/g, '')) {
    const length = out.length;
    if (length === 0) out += char > '2' ? `0${char}` : char;
    else if (length === 1) {
      if (out === '2' && char > '3') continue;
      out += char;
    } else if (length === 2) {
      if (char > '5') continue;
      out += char;
    } else out += char;
    if (out.length >= 4) break;
  }
  return out.length > 2 ? `${out.slice(0, 2)}:${out.slice(2, 4)}` : out;
};

export const completeTime = (text: string): string => {
  let digits = text.replace(/\D/g, '');
  if (digits === '') return '';
  if (digits.length === 1) digits = `0${digits}`;
  if (digits.length === 2) digits += '00';
  if (digits.length === 3) digits += '0';
  return `${digits.slice(0, 2)}:${digits.slice(2, 4)}`;
};

export interface TimeFieldLabels {
  field: string;
  hourList: string;
  minuteList: string;
  hourHead: string;
  minuteHead: string;
  placeholder: string;
}

export interface TimeFieldProps {
  labels: TimeFieldLabels;
  hour: string;
  minute: string;
  onChange: (hour: string, minute: string) => void;
  onClear?: () => void;
  disabled: boolean;
  invalid: boolean;
  describedBy?: string;
  required?: boolean;
  blockedTimes?: readonly string[];
}

export const TimeField = ({
  labels,
  hour,
  minute,
  onChange,
  onClear,
  disabled,
  invalid,
  describedBy,
  required = true,
  blockedTimes,
}: TimeFieldProps) => {
  const tm = messages.screenPatterns.timeField;
  const popupId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const clockRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [opensUp, setOpensUp] = useState(false);
  const popupRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState<CSSProperties | null>(null);
  const [draftHour, setDraftHour] = useState(hour);
  const [draftMinute, setDraftMinute] = useState(minute);

  const value = hour !== '' && minute !== '' ? `${hour}:${minute}` : '';
  const [text, setText] = useState(value);
  const editing = useRef(false);

  useEffect(() => {
    if (!editing.current) setText(value);
  }, [value]);

  const isBlocked = (time: string): boolean => blockedTimes?.includes(time) === true;

  const commit = (time: string): boolean => {
    if (!VALID.test(time) || isBlocked(time)) return false;
    if (time !== value) onChange(time.slice(0, 2), time.slice(3, 5));
    return true;
  };

  const close = (focus: 'clock' | 'none' = 'clock'): void => {
    setOpen(false);
    if (focus === 'clock') clockRef.current?.focus();
  };

  const open = (): void => {
    const anchor = rootRef.current;

    if (anchor !== null) {
      const rect = anchor.getBoundingClientRect();
      setOpensUp(rect.bottom + 340 > window.innerHeight && rect.top > 340);
    }
    setDraftHour(hour);
    setDraftMinute(minute);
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

  useLayoutEffect(() => {
    if (!isOpen) {
      setPinned(null);
      return;
    }
    const popup = popupRef.current;
    const root = rootRef.current;
    if (popup === null || root === null || root.closest('dialog') === null) return;
    const rect = popup.getBoundingClientRect();
    setPinned({
      position: 'fixed',
      top: rect.top,
      left: rect.left,
      right: 'auto',
      bottom: 'auto',
      width: rect.width,
    });
  }, [isOpen, opensUp]);

  useEffect(() => {
    if (pinned === null) return undefined;
    const anchor = rootRef.current?.getBoundingClientRect();
    const onScroll = (): void => {
      const now = rootRef.current?.getBoundingClientRect();
      if (anchor === undefined || now === undefined) return;
      if (Math.abs(now.top - anchor.top) > 1 || Math.abs(now.left - anchor.left) > 1)
        setOpen(false);
    };
    const onResize = (): void => {
      setOpen(false);
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [pinned]);

  useEffect(() => {
    if (!isOpen) return;

    const root = rootRef.current;

    (
      root?.querySelector<HTMLElement>('[data-group="hour"] [aria-selected="true"]') ??
      root?.querySelector<HTMLElement>('[data-group="hour"] [role="option"]')
    )?.focus();
  }, [isOpen]);

  const confirmTime =
    draftHour === '' ? '' : `${draftHour}:${draftMinute === '' ? '00' : draftMinute}`;

  const group = (
    kind: 'hour' | 'minute',
    values: string[],
    selected: string,
    onPick: (picked: string) => void,
  ) => (
    <>
      <span className="time-picker-group-label" aria-hidden="true">
        {kind === 'hour' ? labels.hourHead : labels.minuteHead}
      </span>
      <div
        role="listbox"
        aria-label={kind === 'hour' ? labels.hourList : labels.minuteList}
        className="time-picker-grid"
        data-group={kind}
      >
        {values.map((each) => {
          const locked =
            kind === 'minute' && (draftHour === '' || isBlocked(`${draftHour}:${each}`));
          return (
            <button
              key={each}
              type="button"
              role="option"
              aria-selected={each === selected}
              aria-disabled={locked || undefined}
              className="time-picker-option"
              onClick={() => {
                if (!locked) onPick(each);
              }}
            >
              {each}
            </button>
          );
        })}
      </div>
    </>
  );

  return (
    <div ref={rootRef} className="time-picker">
      <div
        className="time-picker-trigger"
        data-open={isOpen || undefined}
        data-invalid={invalid || undefined}
        data-empty={value === '' || undefined}
        data-required={required || undefined}
        data-disabled={disabled || undefined}
      >
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          className="time-picker-input"
          aria-label={labels.field}
          aria-required={required || undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          placeholder={labels.placeholder}
          disabled={disabled}
          value={text}
          onFocus={() => {
            editing.current = true;
          }}
          onChange={(event) => {
            const next = sanitizeTime(event.target.value);
            setText(next);
            if (next.length === 5) commit(next);
          }}
          onBlur={() => {
            editing.current = false;
            const next = completeTime(text);
            if (next === '' && onClear !== undefined) {
              if (value !== '') onClear();
              setText('');
              return;
            }
            setText(commit(next) ? next : value);
          }}
        />
        <button
          ref={clockRef}
          type="button"
          className="time-picker-clock"
          aria-label={tm.open(labels.field)}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-controls={isOpen ? popupId : undefined}
          disabled={disabled}
          onClick={() => {
            if (isOpen) setOpen(false);
            else open();
          }}
        >
          <Icon name="schedule" size={20} />
        </button>
      </div>

      {isOpen && (
        <div
          ref={popupRef}
          id={popupId}
          role="dialog"
          aria-label={labels.field}
          className="time-picker-popup"
          style={pinned ?? undefined}
          data-placement={opensUp ? 'up' : 'down'}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              close();
            }
          }}
        >
          {group('hour', HOURS, draftHour, setDraftHour)}
          <hr className="time-picker-divider" />
          {group('minute', MINUTES, draftHour === '' ? '' : draftMinute, (picked) => {
            commit(`${draftHour}:${picked}`);
            close();
          })}
          <div className="time-picker-actions">
            {onClear !== undefined && (
              <button
                type="button"
                className="time-picker-action"
                data-kind="clear"
                disabled={value === ''}
                onClick={() => {
                  onClear();
                  setText('');
                  close();
                }}
              >
                {tm.clear}
              </button>
            )}
            <button
              type="button"
              className="time-picker-action"
              data-kind="cancel"
              onClick={() => close()}
            >
              {tm.cancel}
            </button>
            <button
              type="button"
              className="time-picker-action"
              data-kind="confirm"
              disabled={confirmTime !== '' && isBlocked(confirmTime)}
              onClick={() => {
                if (confirmTime !== '') commit(confirmTime);
                close();
              }}
            >
              {tm.confirm}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
