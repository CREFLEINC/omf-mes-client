import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { NumericKeypad } from '@omf-mes/ui';

import { POP_TOUCH_SIZE } from './touch-spec';

const t = messages.pqcInspection.pad;

export interface KeypadPanelProps {
  label: string | null;
  value: string;
  onChange: (next: string) => void;
  isLocked: boolean;
  allowSignAndDecimal: boolean;
}

export const toNegative = (value: string): string => (value.startsWith('-') ? value : `-${value}`);

export const toPositive = (value: string): string =>
  value.startsWith('-') ? value.slice(1) : value;

export const withDecimalPoint = (value: string): string => {
  if (value.includes('.')) return value;
  if (value === '' || value === '-') return `${value}0.`;

  return `${value}.`;
};

export const KeypadPanel = ({
  label,
  value,
  onChange,
  isLocked,
  allowSignAndDecimal,
}: KeypadPanelProps) => {
  const disabled = isLocked || label === null;
  const signDisabled = disabled || !allowSignAndDecimal;

  return (
    <section className="pane pqc-keypad" aria-label={t.keypadLabel}>
      <h2 className="pane-title">{t.title}</h2>

      <p className="pqc-pad-target">{label ?? t.noTarget}</p>
      <p className="pqc-pad-value">{value}</p>

      <NumericKeypad
        value={value}
        dropLeadingZero
        onChange={onChange}
        disabled={disabled}
        keySize={POP_TOUCH_SIZE}
        label={t.keypadLabel}
        backspaceLabel={t.backspace}
        clearLabel={t.clear}
      />

      <div className="pqc-pad-extra" role="group" aria-label={t.extraKeysLabel}>
        <Button
          type="button"
          variant="outlined"
          size={POP_TOUCH_SIZE}
          className="pqc-pad-sign"
          aria-label={t.negative}
          disabled={signDisabled || value.startsWith('-')}
          onClick={() => onChange(toNegative(value))}
        >
          −
        </Button>
        <Button
          type="button"
          variant="outlined"
          size={POP_TOUCH_SIZE}
          className="pqc-pad-sign"
          aria-label={t.positive}
          disabled={signDisabled || !value.startsWith('-')}
          onClick={() => onChange(toPositive(value))}
        >
          +
        </Button>
        <Button
          type="button"
          variant="outlined"
          size={POP_TOUCH_SIZE}
          className="pqc-pad-decimal"
          aria-label={t.decimal}
          disabled={signDisabled || value.includes('.')}
          onClick={() => onChange(withDecimalPoint(value))}
        >
          .
        </Button>
      </div>
    </section>
  );
};
