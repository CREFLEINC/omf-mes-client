import type { ChipStatus } from '@crefle/web-ui';

export interface CountChipProps {
  tone: ChipStatus;
  label: string;
  selected: boolean;
  onSelect: () => void;
}

export const CountChip = ({ tone, label, selected, onSelect }: CountChipProps) => (
  <button
    type="button"
    className={`count-chip count-chip-${tone}${selected ? ' is-selected' : ''}`}
    aria-pressed={selected}
    onClick={onSelect}
  >
    {label}
  </button>
);
