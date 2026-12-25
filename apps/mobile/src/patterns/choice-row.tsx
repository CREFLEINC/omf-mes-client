import './choice-row.css';

export interface ChoiceRowOption<Value extends string> {
  value: Value;
  label: string;
  note?: string;
  disabled?: boolean;
}

export interface ChoiceRowProps<Value extends string> {
  label: string;
  options: readonly ChoiceRowOption<Value>[];
  value: Value | null;
  onChange: (value: Value) => void;
  stacked?: boolean;
}

export const ChoiceRow = <Value extends string>({
  label,
  options,
  value,
  onChange,
  stacked = false,
}: ChoiceRowProps<Value>) => (
  <div
    className={stacked ? 'choice-row choice-row--stacked' : 'choice-row'}
    role="radiogroup"
    aria-label={label}
  >
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        role="radio"
        className="choice-row__option"
        aria-checked={option.value === value}
        disabled={option.disabled}
        onClick={() => {
          onChange(option.value);
        }}
      >
        <span className="choice-row__label">{option.label}</span>
        {option.note === undefined ? null : <span className="choice-row__note">{option.note}</span>}
      </button>
    ))}
  </div>
);
