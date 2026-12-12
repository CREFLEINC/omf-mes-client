import { Icon } from '@crefle/web-ui';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: string;
  disabled?: boolean;
  title?: string;
}

export interface SegmentedProps<T extends string> {
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  iconOnly?: boolean;
}

export const Segmented = <T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  iconOnly = false,
}: SegmentedProps<T>) => (
  <div
    aria-label={label}
    className={iconOnly ? 'segmented is-icon-only' : 'segmented'}
    role="group"
  >
    {options.map((option) => {
      const selected = option.value === value;

      return (
        <button
          key={option.value}
          aria-pressed={selected}
          className={selected ? 'segmented-option is-selected' : 'segmented-option'}
          type="button"
          disabled={disabled || option.disabled === true}
          aria-label={iconOnly ? option.label : undefined}
          title={option.title ?? (iconOnly ? option.label : undefined)}
          onClick={() => {
            if (!selected) onChange(option.value);
          }}
        >
          {option.icon !== undefined && <Icon name={option.icon} size={18} />}
          {!iconOnly && option.label}
        </button>
      );
    })}
  </div>
);
