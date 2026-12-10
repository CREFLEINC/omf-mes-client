import {
  Select as DsSelect,
  type SelectItems,
  type SelectOption,
  type SelectOptionGroup,
  type SelectProps,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  forwardRef,
  type ForwardedRef,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { useFitSelectValue } from './fit-select-value';

/**
 * 관리웹의 선택 칸 — 디자인 시스템 `Select` 와 같은 사용법이다. 화면은 `@crefle/web-ui` 의 `Select` 대신 이것을 쓴다
 * (`select-imports.test.ts` 가 지킨다).
 *
 * **선택지가 5개를 넘으면 펼친 목록 맨 위에 검색창을 둔다**(사용자 지시 2026-10-28). 5개 이하는 디자인 시스템 그대로다.
 *
 * 디자인 시스템 `Select` 는 목록에 끼울 자리를 주지 않아, 펼쳐진 목록(`{id}-listbox`)의 맨 앞에 검색창을 끼운다. 목록과
 * 키보드 이동 · 선택 · 닫기는 디자인 시스템이 그대로 맡는다 — 검색창의 ↑ · ↓ · Enter · Esc · Tab 은 선택 칸으로 넘긴다.
 * 고른 값이 검색으로 목록에서 빠져도 선택 칸에는 그 이름이 남는다(빈 칸 글자로).
 *
 * 선택지가 수천 건인 마스터(품목 9천여 건)는 `PagedSelect` 를 쓴다 — 통째로 받지 않고 검색어로 서버에 묻고, 목록 끝에
 * 닿으면 다음 쪽을 잇는다(사용자 지시 2026-10-29).
 */
export const SEARCH_THRESHOLD = 5;

const isGroup = (item: SelectOption | SelectOptionGroup): item is SelectOptionGroup =>
  'options' in item;

const flatten = (items: SelectItems): SelectOption[] =>
  items.flatMap((item) => (isGroup(item) ? item.options : [item]));

export const countOptions = (items: SelectItems): number => flatten(items).length;

/** 이름에 검색어가 들어간 선택지만 남긴다(대소문자 · 앞뒤 공백 무시). 묶음은 남은 선택지가 없으면 뺀다. */
export const filterOptions = (items: SelectItems, query: string): SelectItems => {
  const needle = query.trim().toLowerCase();
  if (needle === '') return items;
  const matches = (option: SelectOption) => option.label.toLowerCase().includes(needle);
  return items.flatMap((item): (SelectOption | SelectOptionGroup)[] => {
    if (!isGroup(item)) return matches(item) ? [item] : [];
    const options = item.options.filter(matches);
    return options.length === 0 ? [] : [{ ...item, options }];
  });
};

/** 목록을 화면 안으로 당길 때 화면 끝과 띄우는 간격. */
const VIEWPORT_GAP_PX = 8;

/**
 * 화면이 굴러 선택 칸이 움직이면 펼친 목록을 닫는다(사용자 2026-11-02). 디자인 시스템 목록은 펼친 순간의 자리에 고정되어,
 * 화면을 굴리면 선택 칸에서 떨어져 엉뚱한 곳에 떠 있었다. 닫기는 디자인 시스템의 Esc 와 같은 길이다.
 *
 * ⚠ 「구르기가 일어났는가」가 아니라 「선택 칸이 움직였는가」로 본다 — 목록을 펼치는 순간에도 구르기 사건이 한 번 나서
 * (실측), 사건만 보면 펼치자마자 닫혔다. 목록 안을 굴리는 것은 선택 칸을 움직이지 않으므로 그대로다.
 */
const useCloseOnTriggerMove = (triggerId: string): void => {
  useEffect(() => {
    let openedAt: { top: number; left: number } | null = null;
    const onScroll = (): void => {
      const trigger = document.getElementById(triggerId);
      if (trigger === null || trigger.getAttribute('aria-expanded') !== 'true') {
        openedAt = null;
        return;
      }
      const { top, left } = trigger.getBoundingClientRect();
      if (openedAt === null) {
        openedAt = { top, left };
        return;
      }
      if (Math.abs(top - openedAt.top) < 1 && Math.abs(left - openedAt.left) < 1) return;
      openedAt = null;
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    };
    /* 펼칠 때의 자리를 잡아 둔다 — 첫 구르기 사건이 오기 전에 이미 움직였을 수도 있어서다. */
    const trigger = document.getElementById(triggerId);
    const observer =
      trigger === null
        ? null
        : new MutationObserver(() => {
            if (trigger.getAttribute('aria-expanded') === 'true') {
              const { top, left } = trigger.getBoundingClientRect();
              openedAt = { top, left };
            } else {
              openedAt = null;
            }
          });
    observer?.observe(trigger as HTMLElement, {
      attributes: true,
      attributeFilter: ['aria-expanded'],
    });
    document.addEventListener('scroll', onScroll, true);
    return () => {
      observer?.disconnect();
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [triggerId]);
};

/**
 * 목록이 화면 오른쪽 · 아래 밖으로 넘치면 화면 안으로 들인다(omf-all-around#454 · 쪽으로 받는 칸 #461). 오른쪽은 화면
 * 안으로 당기고, 아래는 선택 칸 위로 펼친다. 디자인 시스템은 목록을 선택 칸 왼쪽 아래에 맞춰 두어, 화면 끝의 칸(표 맨
 * 오른쪽 · 아래 줄)은 목록이 넘친다 — 아래 줄에 손이 닿지 않고, 줄에 마우스를 올릴 때마다 브라우저가 그 줄을 보이려고
 * 감싼 표를 굴려 (닫힘 조건이 있는 칸은) 목록이 닫혔다. 검색칸이 끼거나 거르면 크기가 바뀌므로 바뀔 때마다 다시 맞춘다.
 */
const useKeepListInView = (triggerId: string): void => {
  useEffect(() => {
    let sizeWatch: ResizeObserver | null = null;
    let frame: number | null = null;
    /* 이번 펼침에서 칸 위로 올렸는가 — 크기가 바뀔 때마다(거르면 줄어든다) 칸 바로 위에 다시 붙인다. */
    let isAbove = false;
    const stopKeeping = (): void => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      isAbove = false;
      sizeWatch?.disconnect();
      sizeWatch = null;
    };
    const keepListInView = (): void => {
      frame = null;
      const trigger = document.getElementById(triggerId);
      const listbox = document.getElementById(`${triggerId}-listbox`);
      if (listbox === null || trigger?.getAttribute('aria-expanded') !== 'true') return;
      const fit = (): void => {
        const box = listbox.getBoundingClientRect();
        const { clientWidth, clientHeight } = document.documentElement;
        /* 화면 크기를 모르면(그려지기 전 · 시험 환경) 두지 않는다. */
        if (clientWidth === 0 || clientHeight === 0) return;
        const overRight = box.right - (clientWidth - VIEWPORT_GAP_PX);
        if (overRight > 0) {
          const nextLeft = Math.max(VIEWPORT_GAP_PX, box.left - overRight);
          listbox.style.left = `${String(nextLeft + window.scrollX)}px`;
        }
        /* 아래로 넘치면 선택 칸 위로 펼친다 — 위에도 자리가 없으면 화면 아래 끝에 맞춘다. */
        const overBottom = box.bottom - (clientHeight - VIEWPORT_GAP_PX);
        const anchor = trigger.getBoundingClientRect();
        const above = anchor.top - VIEWPORT_GAP_PX / 2 - box.height;
        /* 디자인 시스템이 처음부터 칸 위로 펼친 목록도 같이 붙든다. */
        if (box.bottom <= anchor.top + 1) isAbove = true;
        if (isAbove && above >= VIEWPORT_GAP_PX) {
          listbox.style.top = `${String(above + window.scrollY)}px`;
        } else if (overBottom > 0) {
          isAbove = above >= VIEWPORT_GAP_PX;
          const nextTop = isAbove ? above : Math.max(VIEWPORT_GAP_PX, box.top - overBottom);
          listbox.style.top = `${String(nextTop + window.scrollY)}px`;
        }
      };
      fit();
      sizeWatch?.disconnect();
      sizeWatch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
      sizeWatch?.observe(listbox);
    };
    const trigger = document.getElementById(triggerId);
    const observer =
      trigger === null
        ? null
        : new MutationObserver(() => {
            if (trigger.getAttribute('aria-expanded') === 'true') {
              /* 목록이 이미 있으면 바로, 아직 그리기 전이면 다음 그림 때 맞춘다. */
              keepListInView();
              if (frame !== null) cancelAnimationFrame(frame);
              frame = requestAnimationFrame(keepListInView);
            } else {
              stopKeeping();
            }
          });
    observer?.observe(trigger as HTMLElement, {
      attributes: true,
      attributeFilter: ['aria-expanded'],
    });
    return () => {
      observer?.disconnect();
      stopKeeping();
    };
  }, [triggerId]);
};

export const Select = forwardRef<
  HTMLButtonElement,
  SelectProps & {
    /** 선택지 수와 상관없이 늘 검색창을 둔다(불량 유형처럼 코드로 찾는 칸 · 사용자 2026-11-02). */
    searchable?: boolean;
    /** 펼친 목록 검색창의 흐린 문구. 주지 않으면 공통 「검색」(사용자 지시 2026-11-20 · omf-all-around#333). */
    searchPlaceholder?: string;
    /**
     * 품목 · 거래처 같은 「코드 · 이름」 칸 — 조회 줄에서 넓게 잡고, 아주 긴 이름은 글자를 줄여 다 보인다
     * (`patterns/fit-select-value.ts` · 사용자 지시 2026-11-30).
     */
    fitValue?: boolean;
    /** 선택지가 5개를 넘어도 검색창을 켜지 않는 순수 선택 칸(작업계획 처리 상태 · 사용자 지시 2026-12-05). */
    plain?: boolean;
  }
>(function Select(
  { searchable = false, searchPlaceholder, fitValue = false, plain = false, ...props },
  forwardedRef,
) {
  const ref = useFitSelectValue(forwardedRef, fitValue);
  const fallbackId = useId();
  const triggerId = props.id ?? fallbackId;
  useCloseOnTriggerMove(triggerId);
  useKeepListInView(triggerId);
  return searchable || (!plain && countOptions(props.options) > SEARCH_THRESHOLD) ? (
    <SearchableSelect
      {...props}
      id={triggerId}
      ref={ref}
      {...(searchPlaceholder !== undefined ? { searchPlaceholder } : {})}
    />
  ) : (
    <DsSelect {...props} id={triggerId} ref={ref} />
  );
});

const SearchableSelect = forwardRef<
  HTMLButtonElement,
  SelectProps & { searchPlaceholder?: string }
>(function SearchableSelect({ options, placeholder, value, ...rest }, ref) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => filterOptions(options, query), [options, query]);

  /* 고른 값이 검색으로 빠지면 디자인 시스템은 빈 칸 글자를 보인다 — 그 자리에 고른 이름을 둔다. */
  const selectedValue = value !== undefined ? value : null;
  const selectedLabel =
    selectedValue === null
      ? undefined
      : flatten(options).find((option) => option.value === selectedValue)?.label;
  const shownPlaceholder =
    selectedLabel !== undefined && !flatten(filtered).some((o) => o.value === selectedValue)
      ? selectedLabel
      : placeholder;

  return (
    <SearchFrame
      {...rest}
      {...(value !== undefined ? { value } : {})}
      {...(shownPlaceholder !== undefined ? { placeholder: shownPlaceholder } : {})}
      forwardedRef={ref}
      options={filtered}
      query={query}
      onQueryChange={setQuery}
      listVersion={query}
      head={
        countOptions(filtered) === 0 ? (
          <p className="select-search-empty">{messages.common.selectNoMatch}</p>
        ) : null
      }
    />
  );
});

/** 서버에서 받은 선택지 — `data` 에 원본 행을 실어 고른 뒤에 돌려받는다. */
export interface PagedOption extends SelectOption {
  data?: unknown;
}

/** 한 쪽 — 서버가 준 선택지와 검색어에 맞는 전체 건수. */
export interface SelectPage {
  options: PagedOption[];
  total: number;
}

export interface PagedSelectProps extends Omit<SelectProps, 'options'> {
  /** react-query 열쇠의 앞부분 — 검색어 · 쪽은 뒤에 붙인다. 같은 열쇠의 칸들은 받은 쪽을 나눠 쓴다. */
  queryKey: readonly unknown[];
  /** `page` 는 1부터. 빈 검색어는 「전부」다. */
  fetchPage: (query: string, page: number) => Promise<SelectPage>;
  /**
   * 고른 값의 선택지 — 아직 받은 쪽에 없어도(접힌 칸 · 다른 검색어) 칸에 그 이름을 보인다. 화면이 이미 아는 이름
   * (행의 품목명 등)을 넘긴다. 없으면 받은 쪽에서 찾는다.
   */
  selectedOption?: SelectOption | null;
  /** 검색어가 없을 때 맨 앞에 붙는 고정 선택지 — 조건 줄의 「전체」 같은 것. */
  leadingOptions?: SelectOption[];
  /** 고른 선택지 — 받은 쪽에서 고른 것이면 `data` 가 실려 있다. `onChange` 뒤에 부른다. */
  onOptionChange?: (option: PagedOption) => void;
  /** 「코드 · 이름」 칸 — 조회 줄에서 넓게, 아주 긴 이름은 글자를 줄인다(`Select` 의 같은 이름 참고). */
  fitValue?: boolean;
  /**
   * 검색창에 친 글자로 바로 찾는다 — 주면 검색창의 Enter 가 줄을 고르지 않고 친 글자(앞뒤 공백 뺌)를 넘기고 목록을 닫는다.
   * 조회 줄의 품목 검색처럼 「코드나 이름 일부로 찾기」가 맞는 칸의 것(사용자 지시 2026-12-10 · 라우팅).
   * 글자가 비었거나 ↑ · ↓ 로 줄을 옮긴 뒤의 Enter 는 종전대로 그 줄을 고른다.
   */
  onSearchEnter?: (query: string) => void;
}

const NO_OPTIONS: SelectOption[] = [];

/** 검색어를 서버에 묻기 전에 타자가 멎기를 기다리는 시간. */
const SEARCH_DEBOUNCE_MS = 250;
/** 목록 바닥에서 이만큼 남으면 다음 쪽을 부른다. */
const NEAR_END_PX = 48;

/**
 * 서버에서 쪽 단위로 받는 선택 칸 — 늘 검색창이 있다. 펼칠 때 첫 쪽을 받고, 목록 끝에 닿으면 다음 쪽을 잇는다.
 * 검색어는 서버로 간다(이름을 화면에서 거르지 않는다 — 받지 않은 쪽에 있을 수 있다).
 */
export const PagedSelect = forwardRef<HTMLButtonElement, PagedSelectProps>(function PagedSelect(
  {
    queryKey,
    fetchPage,
    selectedOption,
    leadingOptions = NO_OPTIONS,
    onOptionChange,
    onChange,
    placeholder,
    value,
    fitValue = false,
    onSearchEnter,
    ...rest
  },
  forwardedRef,
) {
  const ref = useFitSelectValue(forwardedRef, fitValue);
  const fallbackId = useId();
  const triggerId = rest.id ?? fallbackId;
  useKeepListInView(triggerId);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  /** 마지막으로 고른 선택지 — 닫힌 뒤 받은 쪽(빈 검색어)에 없어도 칸에 그 이름을 남긴다. */
  const [picked, setPicked] = useState<PagedOption | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === debounced) return;
    const timer = setTimeout(() => setDebounced(trimmed), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, debounced]);

  const pages = useInfiniteQuery({
    queryKey: [...queryKey, 'paged-select', debounced],
    enabled: open,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => fetchPage(debounced, pageParam),
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((sum, page) => sum + page.options.length, 0);
      /* 빈 쪽이면 더 받아도 새 것이 없다 — 서버 총계가 틀려도 끝없이 부르지 않는다. */
      return last.options.length > 0 && loaded < last.total ? all.length + 1 : undefined;
    },
  });

  const loaded = useMemo(
    (): PagedOption[] => pages.data?.pages.flatMap((page) => page.options) ?? [],
    [pages.data],
  );
  const leading = debounced === '' ? leadingOptions : [];
  const shown = useMemo((): PagedOption[] => [...leading, ...loaded], [leading, loaded]);

  const selectedValue = value !== undefined ? value : null;
  const selected =
    selectedValue === null
      ? null
      : (leadingOptions.find((o) => o.value === selectedValue) ??
        (selectedOption?.value === selectedValue ? selectedOption : null) ??
        (picked?.value === selectedValue ? picked : null) ??
        loaded.find((o) => o.value === selectedValue) ??
        null);

  /*
   * 접힌 칸은 고른 것 하나만 쥔다 — 디자인 시스템이 그 이름을 제 글자색으로 보인다. 펼치면 받은 쪽을 보이고, 고른 것이
   * 거기 없으면 빈 칸 글자 자리에 그 이름을 둔다.
   */
  const options = open ? shown : selected !== null ? [selected] : [];
  const shownPlaceholder =
    open && selected !== null && !shown.some((o) => o.value === selected.value)
      ? selected.label
      : placeholder;

  const settled = debounced === query.trim();
  const head = pages.isError ? (
    <p className="select-search-empty" role="alert">
      {messages.common.selectLoadFailed}
    </p>
  ) : pages.isPending || !settled ? (
    shown.length === 0 ? (
      <p className="select-search-empty" role="status">
        {messages.common.selectLoading}
      </p>
    ) : null
  ) : shown.length === 0 ? (
    <p className="select-search-empty">{messages.common.selectNoMatch}</p>
  ) : null;
  const foot = pages.isFetchingNextPage ? (
    <p className="select-search-empty" role="status">
      {messages.common.selectLoading}
    </p>
  ) : null;

  return (
    <SearchFrame
      {...rest}
      id={triggerId}
      {...(value !== undefined ? { value } : {})}
      {...(shownPlaceholder !== undefined ? { placeholder: shownPlaceholder } : {})}
      forwardedRef={ref}
      options={options}
      onChange={(next) => {
        onChange?.(next);
        const option = shown.find((o) => o.value === next);
        if (option === undefined) return;
        setPicked(option);
        onOptionChange?.(option);
      }}
      query={query}
      onQueryChange={setQuery}
      {...(onSearchEnter !== undefined ? { onSearchEnter } : {})}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setDebounced('');
      }}
      /* 새 검색어의 첫 쪽이 오면 표시 줄을 첫 줄로 — 다음 쪽이 붙을 때는 그대로 둔다. */
      listVersion={`${debounced}|${String(pages.data !== undefined)}`}
      head={head}
      foot={foot}
      onNearEnd={() => {
        /* 스크롤 사건이 잇달아 와도 받는 중인 쪽을 끊고 다시 부르지 않는다. */
        if (pages.hasNextPage) void pages.fetchNextPage({ cancelRefetch: false });
      }}
    />
  );
});

/** 검색창에서 선택 칸으로 넘기는 키 — 목록 이동 · 고르기 · 닫기. 글자 · 공백 · Home · End 는 검색창의 것이다. */
const FORWARDED_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Tab']);

interface SearchFrameProps extends SelectProps {
  forwardedRef: ForwardedRef<HTMLButtonElement>;
  query: string;
  onQueryChange: (query: string) => void;
  onOpenChange?: (open: boolean) => void;
  /** 바뀌면 펼친 목록의 표시 줄을 첫 줄로 돌린다. */
  listVersion: string;
  /** 검색창 밑 알림(빈 결과 · 불러오는 중). */
  head?: ReactNode;
  /** 목록 끝 알림(다음 쪽 불러오는 중). */
  foot?: ReactNode;
  /** 펼친 목록을 바닥 가까이 내렸을 때. */
  onNearEnd?: () => void;
  /** 검색창의 흐린 문구. 주지 않으면 공통 「검색」. */
  searchPlaceholder?: string;
  /** 검색창의 Enter 로 친 글자를 넘긴다(`PagedSelectProps.onSearchEnter`). */
  onSearchEnter?: (query: string) => void;
}

/** 디자인 시스템 선택 칸 + 펼친 목록 맨 앞의 검색창 · 끝의 알림 자리. */
const SearchFrame = ({
  forwardedRef,
  query,
  onQueryChange,
  onOpenChange,
  listVersion,
  head,
  foot,
  onNearEnd,
  id,
  searchPlaceholder = messages.common.selectSearch,
  onSearchEnter,
  ...dsProps
}: SearchFrameProps) => {
  const fallbackId = useId();
  const triggerId = id ?? fallbackId;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [slots, setSlots] = useState<{ head: HTMLElement; foot: HTMLElement } | null>(null);
  const nearEndRef = useRef(onNearEnd);
  nearEndRef.current = onNearEnd;
  const openChangeRef = useRef(onOpenChange);
  openChangeRef.current = onOpenChange;

  const setTriggerRef = (element: HTMLButtonElement | null) => {
    triggerRef.current = element;
    if (typeof forwardedRef === 'function') forwardedRef(element);
    else if (forwardedRef !== null) forwardedRef.current = element;
  };

  /* 펼침은 디자인 시스템이 쥐고 있다 — 선택 칸의 `aria-expanded` 로 따라간다. */
  useEffect(() => {
    const trigger = triggerRef.current;
    if (trigger === null) return;
    const sync = () => setOpen(trigger.getAttribute('aria-expanded') === 'true');
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(trigger, { attributes: true, attributeFilter: ['aria-expanded'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    openChangeRef.current?.(open);
  }, [open]);

  /*
   * 펼치면 목록 맨 앞에 검색창 자리 · 맨 끝에 알림 자리를 끼우고, 닫히면(목록째 사라진다) 검색어를 비운다. 목록은
   * 디자인 시스템이 펼친 뒤에 그려 넣으므로, 아직 없으면 문서에 나타날 때까지 기다린다.
   */
  useEffect(() => {
    if (!open) {
      setSlots(null);
      onQueryChange('');
      return;
    }
    const headSlot = document.createElement('div');
    headSlot.className = 'select-search';
    const footSlot = document.createElement('div');
    footSlot.className = 'select-search-foot';
    let listbox: HTMLElement | null = null;
    const onScroll = () => {
      if (listbox === null) return;
      if (listbox.scrollTop + listbox.clientHeight >= listbox.scrollHeight - NEAR_END_PX) {
        nearEndRef.current?.();
      }
    };
    const attach = (): boolean => {
      listbox = document.getElementById(`${triggerId}-listbox`);
      if (listbox === null) return false;
      /* 거를수록 목록 폭이 줄어 흔들리지 않게, 처음 펼친 폭을 검색창 자리가 붙든다. */
      headSlot.style.minWidth = `${String(listbox.getBoundingClientRect().width)}px`;
      listbox.prepend(headSlot);
      listbox.append(footSlot);
      listbox.addEventListener('scroll', onScroll);
      setSlots({ head: headSlot, foot: footSlot });
      return true;
    };
    let waiting: MutationObserver | null = null;
    if (!attach()) {
      waiting = new MutationObserver(() => {
        if (attach()) waiting?.disconnect();
      });
      waiting.observe(document.body, { childList: true, subtree: true });
    }
    return () => {
      waiting?.disconnect();
      listbox?.removeEventListener('scroll', onScroll);
      headSlot.remove();
      footSlot.remove();
    };
  }, [open, triggerId]);

  /*
   * 디자인 시스템은 선택지를 다시 그릴 때 끝 자리 뒤에 줄을 붙인다 — 알림 자리를 늘 맨 끝으로 되돌린다. 짧은 목록이라
   * 내릴 것이 없으면 바로 다음 쪽을 부른다.
   */
  useEffect(() => {
    if (slots === null) return;
    const listbox = slots.foot.parentElement;
    if (listbox === null) return;
    if (listbox.lastElementChild !== slots.foot) listbox.append(slots.foot);
    /* 높이를 모르는 자리(그려지기 전 · 시험 환경)에서는 부르지 않는다 — 끝없이 이어 받게 된다. */
    if (listbox.clientHeight > 0 && listbox.scrollHeight <= listbox.clientHeight + NEAR_END_PX) {
      nearEndRef.current?.();
    }
  });

  const forwardKey = (key: string) => {
    triggerRef.current?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  };

  /*
   * 목록이 바뀌면 표시 줄을 첫 줄로 — 앞 목록의 줄 번호가 새 목록의 엉뚱한 줄을 가리키지 않게. 펼침이 바뀔 때는
   * 디자인 시스템이 고른 줄로 맞춘다.
   */
  const firstVersion = useRef(listVersion);
  useEffect(() => {
    if (!open || listVersion === firstVersion.current) return;
    firstVersion.current = listVersion;
    forwardKey('Home');
  }, [listVersion]);
  useEffect(() => {
    if (open) firstVersion.current = listVersion;
  }, [open]);

  const focusWithoutScroll = useCallback((input: HTMLInputElement | null) => {
    input?.focus({ preventScroll: true });
  }, []);

  /** ↑ · ↓ 로 줄을 옮겼는가 — 옮긴 뒤의 Enter 는 그 줄을 고른다. 검색어가 바뀌거나 다시 펼치면 푼다. */
  const navigated = useRef(false);
  useEffect(() => {
    navigated.current = false;
  }, [query, open]);

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!FORWARDED_KEYS.has(event.key)) return;
    if (event.key !== 'Tab') event.preventDefault();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') navigated.current = true;
    const typed = query.trim();
    if (event.key === 'Enter' && onSearchEnter !== undefined && typed !== '' && !navigated.current) {
      onSearchEnter(typed);
      /* 줄을 고르지 않고 닫는다 — Esc 는 목록을 닫고 선택 칸으로 커서를 돌린다. */
      forwardKey('Escape');
      return;
    }
    forwardKey(event.key);
  };

  return (
    <>
      <DsSelect {...dsProps} id={triggerId} ref={setTriggerRef} />
      {slots !== null &&
        createPortal(
          <>
            <input
              /*
               * 열자마자 검색칸에 커서를 두되 화면은 굴리지 않는다(omf-all-around#454) — 화면 오른쪽 끝의 선택 칸은 목록이
               * 화면 밖으로 조금 넘쳐, 그냥 커서를 두면 브라우저가 감싼 표를 옆으로 밀고 그 움직임에 목록이 바로 닫혔다.
               */
              ref={focusWithoutScroll}
              type="search"
              className="select-search-input"
              aria-label={messages.common.selectSearch}
              aria-controls={`${triggerId}-listbox`}
              placeholder={searchPlaceholder}
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              onKeyDown={onSearchKeyDown}
            />
            {head}
          </>,
          slots.head,
        )}
      {slots !== null && foot !== null && foot !== undefined && createPortal(foot, slots.foot)}
    </>
  );
};
