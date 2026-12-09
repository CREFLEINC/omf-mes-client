import { Button, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Select } from '../select';

/**
 * C-8 페이지 이동 공용 부품. 목록 아래 한 줄: 왼쪽에 총 건수와 페이지 크기, 오른쪽에 [«] [‹] n/N [›] [»].
 * 네 단추는 모두 아이콘이다(사용자 지시 2026-12-09 — 입고 관리 목록 모양을 모든 메뉴에, 처음 · 마지막은 « · »).
 * 접근 이름 · 마우스 올림 글은 「처음 · 이전 · 다음 · 마지막」 그대로다.
 * 비활성 버튼에는 사유를 붙이지 않는다(위치로 자명, C-8).
 */
const t = messages.screenPatterns.pageNav;

export const PAGE_SIZES = [10, 20, 50] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

export interface PageNavMeta {
  page: number;
  size: number;
  total: number;
}

export interface PageNavProps<S extends number = PageSize> {
  meta: PageNavMeta;
  onChangePage: (page: number) => void;
  /** 주지 않으면 페이지 크기 선택을 그리지 않는다. */
  onChangeSize?: (size: S) => void;
  /** 고를 페이지 크기. 기본은 `PAGE_SIZES`(10 · 20 · 50). */
  sizes?: readonly S[];
  /** 처음 · 이전 · 다음 · 마지막 단추 크기만 따로 — 주지 않으면 `controlSize` 를 따른다(검사 기준 목록 · #196). */
  buttonSize?: 'sm' | 'md';
  /** 단추 · 크기 선택의 크기. 기본은 `sm` — 목록 아래처럼 옆 단추와 맞출 때 `md`(#197). */
  controlSize?: 'sm' | 'md';
  /** 저장 중 등 쪽을 옮기면 안 될 때 단추 · 크기 선택을 모두 끈다(#197). */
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

  /** 아이콘 단추 하나 — 이름(접근 이름 · 마우스 올림 글)은 「처음 · 이전 · 다음 · 마지막」. */
  const step = (
    name: 'first' | 'prev' | 'next' | 'last',
    icon: string,
    target: number,
    locked: boolean,
  ) => (
    <Button
      size={buttonSize ?? controlSize}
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

  return (
    /* 0건이면 표시만 단다 — 감출지는 화면 쪽 CSS 가 정한다(품질 화면 · omf-all-around#228). */
    <nav className="page-nav" aria-label={t.label} data-empty={meta.total <= 0 ? '' : undefined}>
      <div className="page-nav-left">
        <span className="page-nav-total">{t.total(Math.max(0, meta.total))}</span>
        {onChangeSize !== undefined && (
          <Select
            aria-label={t.pageSize}
            size={controlSize}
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
};
