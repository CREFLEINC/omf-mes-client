import { messages } from '@omf-mes/i18n';
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
} from 'react';

import { useScannerSubmit } from '../pop-scanner-submit';
import { PuDialog } from './dialog';
import { PuIcon } from './icon';
import { PuButton, PuNote, puCx } from './layout';
import { PuTextKeyboard } from './text-keyboard';

const t = messages.popUniform;

export const PuField = ({
  label,
  required = false,
  optional,
  aside,
  htmlFor,
  labelId,
  children,
  className,
}: {
  label: ReactNode;
  required?: boolean;
  optional?: ReactNode;
  aside?: ReactNode;
  htmlFor?: string;
  labelId?: string;
  children: ReactNode;
  className?: string;
}) => (
  <div className={puCx('pu-field', className)}>
    <label className="pu-label" htmlFor={htmlFor} id={labelId}>
      {label}
      {required && (
        <span className="req" aria-hidden>
          *
        </span>
      )}
      {optional !== undefined && <span className="opt">{optional}</span>}
      {aside !== undefined && <span className="aside">{aside}</span>}
    </label>
    {children}
  </div>
);

export interface PuInputProps extends InputHTMLAttributes<HTMLInputElement> {
  need?: boolean;
  target?: boolean;
  numeric?: boolean;
}

export const PuInput = forwardRef<HTMLInputElement, PuInputProps>(function PuInput(
  { need = false, target = false, numeric = false, className, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      className={puCx(
        'pu-input',
        numeric && 'num',
        need && !rest.disabled && 'is-need',
        target && !rest.disabled && 'is-target',
        className,
      )}
      aria-invalid={need || undefined}
      {...rest}
    />
  );
});

export const PuTextArea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & { need?: boolean }
>(function PuTextArea({ need = false, className, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      className={puCx('pu-input', need && 'is-need', className)}
      aria-invalid={need || undefined}
      {...rest}
    />
  );
});

export const PuUnit = ({ children }: { children: ReactNode }) => (
  <span className="pu-unit">{children}</span>
);

export const PuBigQty = ({
  unit,
  size = 'pad',
  className,
  ...input
}: Omit<PuInputProps, 'size'> & { unit: string; size?: 'pad' | 'main' | 'row' }) => (
  <span
    className={puCx(
      'pu-big-qty',
      size,
      input.target === true && input.disabled !== true && 'is-target',
      input.need === true && input.disabled !== true && 'is-need',
      input.disabled === true && 'is-off',
      className,
    )}
  >
    <PuInput numeric {...input} />
    {unit !== '' && <span className="unit">{unit}</span>}
  </span>
);

export const PuScanClear = ({ onClear, label }: { onClear: () => void; label?: string }) => (
  <button
    type="button"
    className="pu-scan-clear"
    aria-label={label ?? t.scan.clear}
    title={label ?? t.scan.clear}
    onMouseDown={(event) => {
      event.preventDefault();
    }}
    onClick={onClear}
  >
    <PuIcon name="x" />
  </button>
);

export interface PuScanFieldProps {
  label: ReactNode;
  required?: boolean;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  onManualSubmit?: (value: string) => void;
  done?: boolean;
  doneText?: string;
  pendingText?: string;
  error?: ReactNode;
  manual?: false | { label?: string; keypad?: boolean; search?: boolean };
  disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  inputId?: string;
  autoFocus?: boolean;
  children?: ReactNode;
  ariaLabel?: string;
  className?: string;
  bare?: boolean;
}

export const PuScanField = ({
  label,
  required = false,
  value,
  onChange,
  onSubmit,
  onManualSubmit,
  done = false,
  doneText,
  pendingText,
  error,
  manual,
  disabled = false,
  inputRef,
  inputId,
  autoFocus,
  children,
  ariaLabel,
  className,
  bare = false,
}: PuScanFieldProps) => {
  const fallbackId = useId();
  const id = inputId ?? fallbackId;
  const errorId = useId();
  const [manualOpen, setManualOpen] = useState(false);
  const ownInputRef = useRef<HTMLInputElement | null>(null);
  const setInput = useCallback(
    (node: HTMLInputElement | null) => {
      ownInputRef.current = node;
      if (typeof inputRef === 'function') inputRef(node);
      else if (inputRef !== undefined && inputRef !== null) {
        (inputRef as MutableRefObject<HTMLInputElement | null>).current = node;
      }
    },
    [inputRef],
  );
  const latest = useRef(value);
  latest.current = value;
  const scanner = useScannerSubmit(
    (scanned) => {
      if (scanned !== latest.current) onChange(scanned);
      const trimmed = scanned.trim();
      if (trimmed !== '') onSubmit(trimmed);
    },
    () => latest.current,
  );
  const labelText = typeof label === 'string' ? label : (ariaLabel ?? '');

  return (
    <div className={puCx('pu-field', bare && 'is-bare', className)}>
      <label className="pu-label" htmlFor={id}>
        {label}
        {required && (
          <span className="req" aria-hidden>
            *
          </span>
        )}
      </label>
      <div className="pu-row">
        <div
          className={puCx(
            'pu-scan',
            done && pendingText === undefined && 'is-done',
            disabled && 'is-off',
          )}
        >
          <PuIcon name="scan" />
          <input
            ref={setInput}
            id={id}
            value={value}
            disabled={disabled}
            autoFocus={autoFocus}
            autoComplete="off"
            data-pop-scan=""
            placeholder={bare ? labelText : undefined}
            aria-label={ariaLabel}
            aria-invalid={error !== undefined && error !== null ? true : undefined}
            aria-describedby={error !== undefined && error !== null ? errorId : undefined}
            onChange={(event) => {
              const { value: after, selectionEnd } = event.target;
              scanner.noteInput(after, {
                before: value,
                after,
                caret: selectionEnd ?? after.length,
              });
              onChange(after);
            }}
            onKeyDown={scanner.onKeyDown}
          />
          {value !== '' && !disabled && (
            <PuScanClear
              onClear={() => {
                onChange('');
                scanner.noteInput('');
                ownInputRef.current?.focus();
              }}
            />
          )}
          <span className="ready">
            {pendingText ?? (done ? (doneText ?? t.scan.done) : t.scan.ready)}
          </span>
        </div>
        {manual !== false && (
          <PuButton
            disabled={disabled}
            onClick={() => {
              setManualOpen(true);
            }}
          >
            {t.scan.manual}
          </PuButton>
        )}
      </div>
      {error !== undefined && error !== null && error !== false && (
        <PuNote tone="bad" id={errorId}>
          {error}
        </PuNote>
      )}
      {children}
      {manualOpen && manual !== false && (
        <PuManualDialog
          label={manual?.label ?? labelText}
          keypad={manual?.keypad ?? false}
          search={manual?.search ?? false}
          onClose={() => {
            setManualOpen(false);
          }}
          onSubmit={(entered) => {
            setManualOpen(false);
            scanner.noteSubmitted();
            if (onManualSubmit !== undefined) {
              onManualSubmit(entered);
              return;
            }
            onChange(entered);
            onSubmit(entered);
          }}
        />
      )}
    </div>
  );
};

export const PuManualDialog = ({
  label,
  keypad = false,
  search = false,
  placeholder,
  initialValue = '',
  onSubmit,
  onClose,
  confirmLabel,
}: {
  label: string;
  keypad?: boolean;
  search?: boolean;
  placeholder?: string;
  initialValue?: string;
  onSubmit: (value: string) => void;
  onClose: () => void;
  confirmLabel?: string;
}) => {
  const [value, setValue] = useState(initialValue);
  const submit = (): void => {
    const trimmed = value.trim();
    if (trimmed !== '') onSubmit(trimmed);
  };

  return (
    <PuDialog
      ariaLabel={t.scan.manualTitle(label)}
      onClose={onClose}
      keyboard={
        keypad ? (
          <PuKeypad
            targetLabel={label}
            showTarget={false}
            decimal={false}
            onKey={(key) => {
              setValue((prev) => applyKeypadKey(prev, key, { decimal: false }));
            }}
            onClearAll={() => {
              setValue('');
            }}
          />
        ) : (
          <PuTextKeyboard value={value} onChange={setValue} />
        )
      }
      footer={
        <>
          <PuButton onClick={onClose}>{t.dialog.cancel}</PuButton>
          <PuButton variant="primary" disabled={value.trim() === ''} onClick={submit}>
            {confirmLabel ?? (search ? t.scan.search : t.dialog.confirm)}
          </PuButton>
        </>
      }
    >
      <PuInput
        value={value}
        aria-label={label}
        placeholder={placeholder ?? t.scan.manualPlaceholder(label)}
        numeric={keypad}
        target={keypad}
        inputMode={keypad ? 'none' : undefined}
        autoFocus
        autoComplete="off"
        onChange={(event) => {
          setValue(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter') {
            submit();
          }
        }}
      />
    </PuDialog>
  );
};

export interface PuTileOption<V extends string = string> {
  value: V;
  label: ReactNode;
  disabled?: boolean;
  judge?: 'ok' | 'ng' | 'hold';
}

export const PuTiles = <V extends string = string>({
  options,
  value,
  onChange,
  cols,
  label,
  disabled = false,
}: {
  options: readonly PuTileOption<V>[];
  value: V | null;
  onChange: (value: V) => void;
  cols?: number;
  label: string;
  disabled?: boolean;
}) => (
  <div
    className="pu-tiles"
    role="radiogroup"
    aria-label={label}
    style={cols === undefined ? undefined : ({ '--cols': String(cols) } as CSSProperties)}
  >
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        role="radio"
        aria-checked={option.value === value}
        className={puCx(
          'pu-tile',
          option.value === value && 'is-on',
          option.judge !== undefined && `j-${option.judge}`,
        )}
        disabled={disabled || option.disabled === true}
        onClick={() => {
          onChange(option.value);
        }}
      >
        {option.label}
      </button>
    ))}
  </div>
);

export const PuSeg = <V extends string = string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: V; label: ReactNode; disabled?: boolean }[];
  value: V;
  onChange: (value: V) => void;
  label: string;
}) => (
  <div className="pu-seg" role="tablist" aria-label={label}>
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        role="tab"
        aria-selected={option.value === value}
        disabled={option.disabled}
        onClick={() => {
          onChange(option.value);
        }}
      >
        {option.label}
      </button>
    ))}
  </div>
);

export type PuKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | 'back';

export const applyKeypadKey = (
  value: string,
  key: PuKey,
  { decimal = true, maxDecimals }: { decimal?: boolean; maxDecimals?: number } = {},
): string => {
  if (key === 'back') return value.slice(0, -1);
  if (key === '.') {
    if (!decimal || value.includes('.')) return value;
    return `${value === '' ? '0' : value}.`;
  }
  if (maxDecimals !== undefined && value.includes('.')) {
    const [, fraction = ''] = value.split('.');
    if (fraction.length >= maxDecimals) return value;
  }
  return value === '0' ? key : value + key;
};

export const PU_PAD_INPUT_ATTR = 'data-pop-pad';

interface PuKeyEventLike {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

export const puKeyOf = (event: PuKeyEventLike): PuKey | null => {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (/^[0-9]$/.test(event.key)) return event.key as PuKey;
  if (event.key === '.' || event.key === 'Decimal' || event.code === 'NumpadDecimal') {
    return event.key === 'Delete' ? null : '.';
  }
  if (event.key === 'Backspace') return 'back';
  if (event.key === 'Process') {
    const digit = /^(?:Digit|Numpad)([0-9])$/.exec(event.code ?? '')?.[1];
    return digit === undefined ? null : (digit as PuKey);
  }
  return null;
};

const NON_TEXT_INPUT = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

export const isPuTextEntry = (active: Element | null): boolean => {
  if (active instanceof HTMLInputElement) {
    return !active.readOnly && !active.disabled && !NON_TEXT_INPUT.has(active.type);
  }
  if (active instanceof HTMLTextAreaElement) return !active.readOnly && !active.disabled;
  if (active instanceof HTMLSelectElement) return true;
  return active instanceof HTMLElement && active.isContentEditable;
};

const SCAN_KEY_GAP_MS = 100;

const isOnTop = (pad: HTMLElement): boolean => {
  const dialogs = document.querySelectorAll('[role="dialog"]');
  const top = dialogs.item(dialogs.length - 1);
  return dialogs.length === 0 || top.contains(pad);
};

const usePadKeyboard = (pad: {
  onKey: (key: PuKey) => void;
  onClearAll: () => void;
  decimal: boolean;
  disabled: boolean;
}) => {
  const padRef = useRef<HTMLDivElement>(null);
  const latest = useRef(pad);
  latest.current = pad;

  useEffect(() => {
    let lastTextKeyAt = -Infinity;

    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (padRef.current === null || !isOnTop(padRef.current)) return;
      if (isPuTextEntry(document.activeElement)) return;

      const key = puKeyOf(event);
      const isScanning = event.timeStamp - lastTextKeyAt < SCAN_KEY_GAP_MS;
      if ((key === null && event.key.length === 1) || isScanning) {
        lastTextKeyAt = event.timeStamp;
        return;
      }

      const { onKey, onClearAll, decimal, disabled } = latest.current;
      if (disabled) return;
      if (key !== null) {
        event.preventDefault();
        if (key !== '.' || decimal) onKey(key);
      } else if (event.key === 'Delete') {
        event.preventDefault();
        onClearAll();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return padRef;
};

export const puPadInputProps = ({
  onKey,
  onClearAll,
  disabled = false,
}: {
  onKey: (key: PuKey) => void;
  onClearAll?: () => void;
  disabled?: boolean;
}) => ({
  inputMode: 'none' as const,
  [PU_PAD_INPUT_ATTR]: '',
  onChange: () => undefined,
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.activeElement !== event.currentTarget) return;
    const key = puKeyOf(event);
    if (key !== null) {
      event.preventDefault();
      if (!disabled) onKey(key);
      return;
    }
    if (event.key === 'Delete') {
      event.preventDefault();
      if (!disabled) onClearAll?.();
      return;
    }
    if (event.key.length === 1) event.preventDefault();
  },
});

const KEYS: readonly PuKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'];
const PAD_KEYS: readonly PuKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0'];

export const PuEnterKey = ({ onEnter, disabled }: { onEnter: () => void; disabled: boolean }) => (
  <button
    type="button"
    className="fn pu-keypad-enter"
    aria-label={t.keypad.enterLabel}
    title={t.keypad.enterLabel}
    disabled={disabled}
    onMouseDown={(event) => {
      event.preventDefault();
    }}
    onClick={onEnter}
  >
    {t.keypad.enter} ↵
  </button>
);

export const PuKeypad = ({
  targetLabel,
  onKey,
  onClearAll,
  onEnter,
  decimal = true,
  disabled = false,
  clearInPad = false,
  showTarget = true,
}: {
  targetLabel: ReactNode | null;
  onKey: (key: PuKey) => void;
  onClearAll: () => void;
  onEnter?: () => void;
  decimal?: boolean;
  disabled?: boolean;
  clearInPad?: boolean;
  showTarget?: boolean;
}) => {
  const padRef = usePadKeyboard({
    onKey,
    onClearAll,
    decimal,
    disabled: disabled || targetLabel === null,
  });

  return (
    <div ref={padRef} className="pu-stack" role="group" aria-label={t.keypad.region}>
      {showTarget || !clearInPad ? (
        <div className="pu-keypad-head">
          <span className="pu-keypad-target">
            {!showTarget ? null : targetLabel === null ? t.keypad.noTarget : <b>{targetLabel}</b>}
          </span>
          {clearInPad ? null : (
            <PuButton size="sm" disabled={disabled || targetLabel === null} onClick={onClearAll}>
              {t.keypad.clearAll}
            </PuButton>
          )}
        </div>
      ) : null}
      <div className="pu-keypad">
        {(clearInPad ? PAD_KEYS : KEYS).map((key) => (
          <button
            key={key}
            type="button"
            className={key === 'back' ? 'fn' : undefined}
            aria-label={key === 'back' ? t.keypad.backspace : key}
            disabled={disabled || targetLabel === null || (key === '.' && !decimal)}
            onClick={() => {
              onKey(key);
            }}
          >
            {key === 'back' ? '←' : key}
          </button>
        ))}
        {clearInPad ? (
          <button
            type="button"
            className="fn pu-keypad-clear"
            disabled={disabled || targetLabel === null}
            onClick={onClearAll}
          >
            {t.keypad.clearAll}
          </button>
        ) : null}
        {onEnter === undefined ? null : (
          <PuEnterKey onEnter={onEnter} disabled={disabled || targetLabel === null} />
        )}
      </div>
    </div>
  );
};
