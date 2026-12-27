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

export const SEARCH_THRESHOLD = 5;

const isGroup = (item: SelectOption | SelectOptionGroup): item is SelectOptionGroup =>
  'options' in item;

const flatten = (items: SelectItems): SelectOption[] =>
  items.flatMap((item) => (isGroup(item) ? item.options : [item]));

export const countOptions = (items: SelectItems): number => flatten(items).length;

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

const VIEWPORT_GAP_PX = 8;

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

const useKeepListInView = (triggerId: string): void => {
  useEffect(() => {
    let sizeWatch: ResizeObserver | null = null;
    let frame: number | null = null;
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
        if (clientWidth === 0 || clientHeight === 0) return;
        const overRight = box.right - (clientWidth - VIEWPORT_GAP_PX);
        if (overRight > 0) {
          const nextLeft = Math.max(VIEWPORT_GAP_PX, box.left - overRight);
          listbox.style.left = `${String(nextLeft + window.scrollX)}px`;
        }
        const overBottom = box.bottom - (clientHeight - VIEWPORT_GAP_PX);
        const anchor = trigger.getBoundingClientRect();
        const above = anchor.top - VIEWPORT_GAP_PX / 2 - box.height;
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
    searchable?: boolean;
    searchPlaceholder?: string;
    fitValue?: boolean;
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

export interface PagedOption extends SelectOption {
  data?: unknown;
}

export interface SelectPage {
  options: PagedOption[];
  total: number;
}

export interface PagedSelectProps extends Omit<SelectProps, 'options'> {
  queryKey: readonly unknown[];
  fetchPage: (query: string, page: number) => Promise<SelectPage>;
  selectedOption?: SelectOption | null;
  leadingOptions?: SelectOption[];
  onOptionChange?: (option: PagedOption) => void;
  fitValue?: boolean;
  onSearchEnter?: (query: string) => void;
}

export type PagedSource = Pick<PagedSelectProps, 'queryKey' | 'fetchPage' | 'selectedOption'>;

export const PAGED_SELECT_SIZE = 50;

const NO_OPTIONS: SelectOption[] = [];

const SEARCH_DEBOUNCE_MS = 250;
const NEAR_END_PX = 48;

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
      listVersion={`${debounced}|${String(pages.data !== undefined)}`}
      head={head}
      foot={foot}
      onNearEnd={() => {
        if (pages.hasNextPage) void pages.fetchNextPage({ cancelRefetch: false });
      }}
    />
  );
});

const FORWARDED_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Tab']);

interface SearchFrameProps extends SelectProps {
  forwardedRef: ForwardedRef<HTMLButtonElement>;
  query: string;
  onQueryChange: (query: string) => void;
  onOpenChange?: (open: boolean) => void;
  listVersion: string;
  head?: ReactNode;
  foot?: ReactNode;
  onNearEnd?: () => void;
  searchPlaceholder?: string;
  onSearchEnter?: (query: string) => void;
}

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

  useEffect(() => {
    if (slots === null) return;
    const listbox = slots.foot.parentElement;
    if (listbox === null) return;
    if (listbox.lastElementChild !== slots.foot) listbox.append(slots.foot);
    if (listbox.clientHeight > 0 && listbox.scrollHeight <= listbox.clientHeight + NEAR_END_PX) {
      nearEndRef.current?.();
    }
  });

  const forwardKey = (key: string) => {
    triggerRef.current?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  };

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

  const navigated = useRef(false);
  useEffect(() => {
    navigated.current = false;
  }, [query, open]);

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!FORWARDED_KEYS.has(event.key)) return;
    if (event.key !== 'Tab') event.preventDefault();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') navigated.current = true;
    const typed = query.trim();
    if (
      event.key === 'Enter' &&
      onSearchEnter !== undefined &&
      typed !== '' &&
      !navigated.current
    ) {
      onSearchEnter(typed);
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
