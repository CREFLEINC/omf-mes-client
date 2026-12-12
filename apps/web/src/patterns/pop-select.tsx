import { type SelectItems, type SelectOption, type SelectProps } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { forwardRef, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { PuDialog } from './pop-uniform/dialog';
import { PuIcon } from './pop-uniform/icon';
import { PuEmpty } from './pop-uniform/layout';
import { PuPager, useFitCount } from './pop-uniform/pager';
import { PuTextKeyboard } from './pop-uniform/text-keyboard';

const PAGE_SIZE = 5;

const flattenOptions = (items: SelectItems): SelectOption[] =>
  items.flatMap((item) => ('options' in item ? item.options : [item]));

const fieldLabelOf = (id: string | undefined): string => {
  if (id === undefined) return '';
  const label = document.querySelector(`label[for="${CSS.escape(id)}"]`);
  if (label === null) return '';

  return [...label.childNodes]
    .filter((node) => !(node instanceof HTMLElement && node.matches('.req, .opt, .aside')))
    .map((node) => node.textContent ?? '')
    .join('')
    .trim();
};

const accessibleName = ({
  ariaLabel,
  labelledBy,
  id,
  placeholder,
}: {
  ariaLabel?: string;
  labelledBy?: string;
  id?: string;
  placeholder?: string;
}): string => {
  if (ariaLabel !== undefined) return ariaLabel;

  const labelled = labelledBy
    ?.split(/\s+/u)
    .map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
    .filter(Boolean)
    .join(' ');

  return (
    labelled || fieldLabelOf(id) || placeholder || messages.popChrome.selectDialog.fallbackName
  );
};

export interface PopSelectProps extends SelectProps {
  size?: SelectProps['size'];
  actionLabel?: string;
  scannable?: boolean;
  hideValue?: boolean;
  optionTrailing?: (option: SelectOption) => ReactNode;
  dialogLead?: (choose: (value: string) => void) => ReactNode;
  actionBadge?: ReactNode;
}

const SCAN_IDLE_MS = 150;

export const PopSelect = forwardRef<HTMLButtonElement, PopSelectProps>(function PopSelect(
  {
    options,
    value,
    defaultValue = null,
    onChange,
    placeholder = '',
    disabled = false,
    invalid = false,
    name,
    id,
    className,
    leadingIcon,
    actionLabel = messages.popChrome.select,
    scannable = false,
    hideValue = false,
    optionTrailing,
    dialogLead,
    actionBadge,
    size: _legacySize,
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledBy,
    'aria-describedby': ariaDescribedBy,
    'aria-required': ariaRequired,
    ...buttonProps
  },
  ref,
) {
  const [uncontrolledValue, setUncontrolledValue] = useState<string | null>(defaultValue);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [title, setTitle] = useState(
    messages.popChrome.selectDialog.title(messages.popChrome.selectDialog.fallbackName),
  );
  const flatOptions = useMemo(() => flattenOptions(options), [options]);
  const selectedValue = value === undefined ? uncontrolledValue : value;
  const selected = flatOptions.find((option) => option.value === selectedValue) ?? null;
  const normalizedQuery = query.trim().toLocaleLowerCase('ko-KR');
  const filtered = useMemo(
    () =>
      normalizedQuery === ''
        ? flatOptions
        : flatOptions.filter((option) =>
            `${option.label} ${option.value}`.toLocaleLowerCase('ko-KR').includes(normalizedQuery),
          ),
    [flatOptions, normalizedQuery],
  );
  const isShortList = flatOptions.length <= PAGE_SIZE;
  const showSearch = !isShortList || scannable;
  const listRef = useRef<HTMLDivElement>(null);
  const fitCount = useFitCount(listRef, { fallback: 4, max: PAGE_SIZE });
  const pageSize = showSearch ? fitCount : PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const visibleOptions = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const searchRef = useRef<HTMLInputElement>(null);

  const close = () => {
    setIsOpen(false);
    setQuery('');
    setPage(0);
  };

  const choose = (option: SelectOption): void => {
    if (value === undefined) setUncontrolledValue(option.value);
    onChange?.(option.value);
    close();
  };

  useEffect(() => {
    if (!scannable || !isOpen) return;

    searchRef.current?.focus();
  }, [scannable, isOpen]);

  const latest = useRef({ flatOptions, choose });
  latest.current = { flatOptions, choose };

  useEffect(() => {
    if (!scannable || !isOpen || normalizedQuery === '') return;

    const timer = setTimeout(() => {
      const exact = latest.current.flatOptions.filter(
        (option) =>
          option.label.trim().toLocaleLowerCase('ko-KR') === normalizedQuery ||
          option.value.trim().toLocaleLowerCase('ko-KR') === normalizedQuery,
      );

      if (exact.length !== 1) return;
      const [only] = exact;
      if (only === undefined || only.disabled === true) return;

      latest.current.choose(only);
    }, SCAN_IDLE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [scannable, isOpen, normalizedQuery]);

  const shownLabel = hideValue ? actionLabel : (selected?.label ?? placeholder);
  const isPlaceholder = !hideValue && selected === null;

  return (
    <div className="pop-select">
      <button
        {...buttonProps}
        ref={ref}
        id={id}
        type="button"
        role="combobox"
        className={['pu-input', 'pu-pickf', 'pop-select__trigger', invalid && 'is-need', className]
          .filter(Boolean)
          .join(' ')}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-required={ariaRequired}
        aria-invalid={invalid || undefined}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={(event) => {
          buttonProps.onClick?.(event);
          if (event.defaultPrevented) return;

          setTitle(
            messages.popChrome.selectDialog.title(
              accessibleName({
                ariaLabel,
                labelledBy: ariaLabelledBy,
                id,
                placeholder,
              }),
            ),
          );
          setIsOpen(true);
        }}
      >
        {leadingIcon}
        <span className={isPlaceholder ? 'ph' : undefined}>
          {shownLabel === '' ? actionLabel : shownLabel}
        </span>
        {actionBadge}
        <PuIcon name="chevron" />
      </button>

      {name !== undefined ? <input type="hidden" name={name} value={selectedValue ?? ''} /> : null}

      {isOpen ? (
        <PuDialog
          title={title}
          wide={showSearch}
          onClose={close}
          closeLabel={messages.popUniform.dialog.cancel}
          keyboard={
            showSearch ? (
              <PuTextKeyboard
                value={query}
                onChange={(next) => {
                  setQuery(next);
                  setPage(0);
                }}
              />
            ) : undefined
          }
        >
          {dialogLead?.((chosen) => {
            const option = flatOptions.find((candidate) => candidate.value === chosen);
            if (option !== undefined) choose(option);
          })}

          {showSearch && (
            <div className="pu-input pu-search">
              <PuIcon name="search" />
              <input
                ref={searchRef}
                type="search"
                aria-label={
                  scannable
                    ? messages.popChrome.selectDialog.scanLabel
                    : messages.popChrome.selectDialog.searchLabel
                }
                placeholder={
                  scannable
                    ? messages.popChrome.selectDialog.scanPlaceholder
                    : messages.popChrome.selectDialog.searchPlaceholder
                }
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
              />
              {query !== '' && (
                <button
                  type="button"
                  className="pu-btn sm ghost icon"
                  aria-label={messages.popChrome.selectDialog.clearSearch}
                  title={messages.popChrome.selectDialog.clearSearch}
                  onClick={() => {
                    setQuery('');
                    setPage(0);
                  }}
                >
                  <PuIcon name="x" />
                </button>
              )}
            </div>
          )}

          <div ref={listRef} className="pu-list" role="listbox" aria-label={title}>
            {visibleOptions.length === 0 ? (
              <PuEmpty icon="search" title={messages.popChrome.selectDialog.empty} />
            ) : (
              visibleOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  className={option.value === selectedValue ? 'pu-opt is-on' : 'pu-opt'}
                  disabled={option.disabled}
                  aria-selected={option.value === selectedValue}
                  onClick={() => {
                    choose(option);
                  }}
                >
                  <span>{option.label}</span>
                  {optionTrailing === undefined ? null : (
                    <span className="tail">{optionTrailing(option)}</span>
                  )}
                </button>
              ))
            )}
          </div>

          {(!isShortList || totalPages > 1) && (
            <PuPager
              label={title}
              total={filtered.length}
              page={currentPage + 1}
              pages={totalPages}
              onPage={(next) => {
                setPage(Math.min(totalPages - 1, Math.max(0, next - 1)));
              }}
            />
          )}
        </PuDialog>
      ) : null}
    </div>
  );
});
