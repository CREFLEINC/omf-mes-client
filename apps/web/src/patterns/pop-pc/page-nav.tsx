import { messages } from '@omf-mes/i18n';
import { hashKey } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { totalPagesOf } from '../page-nav';

const t = messages.screenPatterns.pageNav;

export const PC_PAGE_SIZES = [100, 200] as const;
export type PcPageSize = (typeof PC_PAGE_SIZES)[number];

export interface PcPageAt {
  page: number;
  size: PcPageSize;
}

export interface PcPage extends PcPageAt {
  onPage: (page: number) => void;
  onSize: (size: PcPageSize) => void;
  settle: (page: number) => void;
}

export const usePcPage = (conditions: unknown, onChange?: () => void): PcPage => {
  const [size, setSize] = useState<PcPageSize>(PC_PAGE_SIZES[0]);
  const key = hashKey([conditions, size]);
  const [at, setAt] = useState({ key, page: 1 });

  return {
    page: at.key === key ? at.page : 1,
    size,
    onPage: (page) => {
      setAt({ key, page });
      onChange?.();
    },
    onSize: (next) => {
      setSize(next);
      onChange?.();
    },
    settle: (page) => {
      setAt({ key, page });
    },
  };
};

export const rowsBefore = ({ page, size }: PcPageAt): number => (page - 1) * size;

export const keepWhilePaging =
  (listKey: readonly unknown[]) =>
  <T,>(
    previous: T | undefined,
    previousQuery: { queryKey: readonly unknown[] } | undefined,
  ): T | undefined =>
    hashKey(previousQuery?.queryKey.slice(0, -2) ?? []) === hashKey(listKey) ? previous : undefined;

const STEPS = [
  { name: 'first', path: 'M11 3 6 8l5 5M4.5 3v10' },
  { name: 'prev', path: 'M10 3 5 8l5 5' },
  { name: 'next', path: 'm6 3 5 5-5 5' },
  { name: 'last', path: 'm5 3 5 5-5 5M11.5 3v10' },
] as const;

export const PcPageNav = ({
  of,
  total,
  isLocked = false,
}: {
  of: PcPage;
  total: number | undefined;
  isLocked?: boolean;
}) => {
  const last = totalPagesOf({ page: of.page, size: of.size, total: total ?? 0 });
  const isBeyond = total !== undefined && total > 0 && of.page > last;

  useEffect(() => {
    if (isBeyond) of.settle(last);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBeyond, last]);

  if (total === undefined || total === 0) return null;

  const targets = { first: 1, prev: Math.min(of.page - 1, last), next: of.page + 1, last };
  const stepOf = ({ name, path }: (typeof STEPS)[number]) => {
    const target = targets[name];

    return (
      <button
        key={name}
        type="button"
        className="psi-step"
        aria-label={t[name]}
        title={t[name]}
        disabled={isLocked || target === of.page || target < 1 || target > last}
        onClick={() => {
          of.onPage(target);
        }}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d={path} />
        </svg>
      </button>
    );
  };

  return (
    <nav className="psi-pages" aria-label={t.label}>
      <select
        className="psi-input"
        aria-label={t.pageSize}
        value={of.size}
        disabled={isLocked}
        onChange={(event) => {
          const next = PC_PAGE_SIZES.find((each) => String(each) === event.target.value);

          if (next !== undefined) of.onSize(next);
        }}
      >
        {PC_PAGE_SIZES.map((each) => (
          <option key={each} value={each}>
            {t.pageSizeOption(each)}
          </option>
        ))}
      </select>
      {STEPS.slice(0, 2).map(stepOf)}
      <span aria-live="polite">{t.position(of.page, last)}</span>
      {STEPS.slice(2).map(stepOf)}
    </nav>
  );
};
