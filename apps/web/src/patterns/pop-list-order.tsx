import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { toPlantDateTimeParts } from './plant-time';
import { PuButton, PuSeg } from './pop-uniform';
import './pop-list-order.css';

export type ListOrder = 'newest' | 'oldest';

const t = messages.popUniform.order;

const instantOf = (value: string | null | undefined): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const at = Date.parse(value);

  return Number.isNaN(at) ? null : at;
};

export const byTime =
  <T,>(order: ListOrder, timeOf: (row: T) => string | null | undefined) =>
  (left: T, right: T): number => {
    const a = instantOf(timeOf(left));
    const b = instantOf(timeOf(right));
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;

    return order === 'newest' ? b - a : a - b;
  };

export const sortByTime = <T,>(
  rows: readonly T[],
  order: ListOrder,
  timeOf: (row: T) => string | null | undefined,
): T[] => [...rows].sort(byTime(order, timeOf));

export const listDateTimeText = (value: string | null | undefined): string | null => {
  const parts = toPlantDateTimeParts(value);

  return parts === null ? null : `${parts.date.slice(5)} ${parts.time}`;
};

export const ListOrderSeg = ({
  value,
  onChange,
}: {
  value: ListOrder;
  onChange: (next: ListOrder) => void;
}) => (
  <PuSeg<ListOrder>
    label={t.label}
    value={value}
    options={(['newest', 'oldest'] as const).map((each) => ({ value: each, label: t[each] }))}
    onChange={onChange}
  />
);

export const ListOrderButton = ({
  value,
  onChange,
}: {
  value: ListOrder;
  onChange: (next: ListOrder) => void;
}) => (
  <PuButton
    aria-label={`${t.label} ${t[value]}`}
    onClick={() => {
      onChange(value === 'newest' ? 'oldest' : 'newest');
    }}
  >
    {t[value]}
  </PuButton>
);

export const ListOrderFoot = ({
  order,
  onOrder,
  showOrder = true,
  className,
  children,
}: {
  order: ListOrder;
  onOrder: (next: ListOrder) => void;
  showOrder?: boolean;
  className?: string;
  children?: ReactNode;
}) => (
  <div className={className === undefined ? 'lo-foot' : `lo-foot ${className}`}>
    {showOrder && <ListOrderSeg value={order} onChange={onOrder} />}
    {children}
  </div>
);
