import { Button, Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

const t = messages.common.filterMore;

export interface HiddenFilterChip<K extends string = string> {
  key: K;
  label: string;
  removeLabel?: string;
}

export const useFilterMore = () => {
  const [isOpen, setIsOpen] = useState(false);
  const id = useId();
  return {
    isOpen,
    id,
    toggle: (): void => {
      setIsOpen((open) => !open);
    },
  };
};

export const FilterMoreButton = ({
  open,
  controlsId,
  onToggle,
  count = 0,
}: {
  open: boolean;
  controlsId: string;
  onToggle: () => void;
  count?: number;
}) => (
  <Button
    variant="text"
    size="sm"
    aria-expanded={open}
    aria-controls={controlsId}
    onClick={onToggle}
  >
    {count > 0 ? t.withCount(open ? t.close : t.open, count) : open ? t.close : t.open}
  </Button>
);

export const HiddenFilterChips = <K extends string>({
  open,
  chips,
  onRemove,
}: {
  open: boolean;
  chips: readonly HiddenFilterChip<K>[];
  onRemove: (key: K) => void;
}) => {
  if (open || chips.length === 0) return null;

  return (
    <div className="filter-bar filter-more-chips">
      {chips.map((chip) => (
        <Chip
          key={chip.key}
          variant="status"
          removeLabel={chip.removeLabel ?? t.remove(chip.label)}
          onRemove={() => {
            onRemove(chip.key);
          }}
        >
          {chip.label}
        </Chip>
      ))}
    </div>
  );
};

export const hasChangedFilters = <T extends object>(
  defaults: T,
  ...values: readonly T[]
): boolean =>
  values.some((value) =>
    (Object.keys({ ...defaults, ...value }) as (keyof T)[]).some(
      (key) => JSON.stringify(value[key] ?? null) !== JSON.stringify(defaults[key] ?? null),
    ),
  );
