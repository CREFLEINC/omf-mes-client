import { Radio, RadioGroup } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

const t = messages.workOrderProgress.summary;

export interface StatusFilterProps {
  counts: Record<string, number> | undefined;
  total: number | undefined;
  order: readonly string[];
  selected: string;
  labelOf: (statusCode: string) => string;
  onSelect: (statusCode: string) => void;
}

export const StatusFilter = ({
  counts,
  total,
  order,
  selected,
  labelOf,
  onSelect,
}: StatusFilterProps) => {
  const name = useId();
  const known = counts ?? {};
  const codes = [
    ...order.filter((code) => Object.hasOwn(known, code)),
    ...Object.keys(known).filter((code) => !order.includes(code)),
  ].filter((code) => (known[code] ?? 0) > 0 || code === selected);
  const shown = selected === '' || codes.includes(selected) ? codes : [...codes, selected];

  const labelWithCount = (label: string, count: number | undefined): string =>
    count === undefined ? label : t.statusChip(label, count);

  return (
    <RadioGroup
      name={name}
      aria-label={t.statusLabel}
      orientation="horizontal"
      className="work-order-progress-status-filter"
      value={selected}
      onChange={onSelect}
    >
      <Radio value="">{labelWithCount(t.statusAll, total)}</Radio>
      {shown.map((code) => (
        <Radio key={code} value={code}>
          {labelWithCount(labelOf(code), counts === undefined ? undefined : (known[code] ?? 0))}
        </Radio>
      ))}
    </RadioGroup>
  );
};
