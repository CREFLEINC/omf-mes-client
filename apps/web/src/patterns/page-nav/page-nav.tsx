import { Button, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { createPortal } from 'react-dom';

import { Select } from '../select';
import { useTitleRowSlot } from './title-row-slot';

const t = messages.screenPatterns.pageNav;

export const PAGE_SIZES = [10, 20, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const DEFAULT_PAGE_SIZE: PageSize = 100;

export interface PageNavMeta {
  page: number;
  size: number;
  total: number;
}

export interface PageNavProps<S extends number = PageSize> {
  meta: PageNavMeta;
  onChangePage: (page: number) => void;
  onChangeSize?: (size: S) => void;
  sizes?: readonly S[];
  buttonSize?: 'sm' | 'md';
  controlSize?: 'sm' | 'md';
  disabled?: boolean;
}

export const totalPagesOf = (meta: PageNavMeta): number => {
  const size = Number.isSafeInteger(meta.size) && meta.size > 0 ? meta.size : 1;
  const total = Number.isSafeInteger(meta.total) && meta.total > 0 ? meta.total : 0;
  return Math.max(1, Math.ceil(total / size));
};

export const PageNav = <S extends number = PageSize>({
  meta,
  onChangePage,
  onChangeSize,
  sizes = PAGE_SIZES as unknown as readonly S[],
  buttonSize,
  controlSize = 'sm',
  disabled = false,
}: PageNavProps<S>) => {
  const totalPages = totalPagesOf(meta);
  const page = Math.min(Math.max(1, meta.page), totalPages);
  const { markerRef, slot } = useTitleRowSlot();
  const selectSize = slot === null ? controlSize : 'sm';
  const stepSize = slot === null ? (buttonSize ?? controlSize) : 'sm';

  const step = (
    name: 'first' | 'prev' | 'next' | 'last',
    icon: string,
    target: number,
    locked: boolean,
  ) => (
    <Button
      size={stepSize}
      variant="outlined"
      disabled={disabled || locked}
      onClick={() => onChangePage(target)}
      className="page-nav-step"
      aria-label={t[name]}
      title={t[name]}
    >
      <Icon name={icon} size={18} aria-hidden />
    </Button>
  );

  const nav = (
    <nav className="page-nav" aria-label={t.label} data-empty={meta.total <= 0 ? '' : undefined}>
      <div className="page-nav-left">
        <span className="page-nav-total">{t.total(Math.max(0, meta.total))}</span>
        {onChangeSize !== undefined && (
          <Select
            aria-label={t.pageSize}
            size={selectSize}
            className="page-nav-size"
            disabled={disabled}
            value={String(meta.size)}
            options={sizes.map((size) => ({
              value: String(size),
              label: t.pageSizeOption(size),
            }))}
            onChange={(value) => {
              const size = sizes.find((option) => String(option) === value);
              if (size !== undefined) onChangeSize(size);
            }}
          />
        )}
      </div>
      <div className="page-nav-right">
        {step('first', 'keyboard_double_arrow_left', 1, page <= 1)}
        {step('prev', 'chevron_left', page - 1, page <= 1)}
        <span className="page-nav-position" aria-live="polite">
          {t.position(page, totalPages)}
        </span>
        {step('next', 'chevron_right', page + 1, page >= totalPages)}
        {step('last', 'keyboard_double_arrow_right', totalPages, page >= totalPages)}
      </div>
    </nav>
  );

  return (
    <>
      <span
        ref={markerRef}
        className={slot === null ? 'page-nav-marker' : 'page-nav page-nav-marker'}
        data-empty={meta.total <= 0 ? '' : undefined}
        hidden
      />
      {slot === null ? nav : createPortal(nav, slot)}
    </>
  );
};
