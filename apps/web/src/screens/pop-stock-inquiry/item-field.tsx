import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { usePaused } from '../../patterns/pop-pc';
import { PuIcon, puCx } from '../../patterns/pop-uniform';
import { useItemOptions, type ItemOption } from './queries';

const TEXTS = {
  finished: messages.popStockInquiry.finished,
  any: messages.popStockInquiry.movement.item,
} as const;

const TYPING_PAUSE_MS = 250;

export const ItemField = ({
  kind,
  value,
  plantId,
  onChange,
}: {
  kind: keyof typeof TEXTS;
  value: ItemOption | null;
  plantId: number | null;
  onChange: (item: ItemOption | null) => void;
}) => {
  const t = TEXTS[kind];
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [isEntering, setEntering] = useState(false);
  const q = usePaused(text.trim(), TYPING_PAUSE_MS);
  const found = useItemOptions(kind, q, plantId, isOpen);
  const options = found.data ?? [];
  const isSettled = q === text.trim() && !found.isPlaceholderData && !found.isPending;

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  const close = (): void => {
    setOpen(false);
    setText('');
    setActive(0);
    setEntering(false);
  };

  const choose = (item: ItemOption): void => {
    onChange(item);
    inputRef.current?.blur();
  };

  useEffect(() => {
    if (!isEntering || !isSettled) return;

    setEntering(false);
    const typed = text.trim().toUpperCase();
    const exact = options.find((option) => option.itemCode.toUpperCase() === typed);
    const item = active === 0 ? (exact ?? options[0]) : options[active];
    if (item !== undefined) choose(item);
  });

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      if (!isOpen) {
        setOpen(true);
        return;
      }
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((now) => Math.min(Math.max(now + step, 0), Math.max(options.length - 1, 0)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (isOpen && (text.trim() !== '' || isSettled)) setEntering(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      inputRef.current?.blur();
    }
  };

  return (
    <div className="psi-combo">
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        className="psi-input"
        aria-label={t.label}
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          isOpen && options[active] !== undefined ? `${listId}-${String(active)}` : undefined
        }
        autoComplete="off"
        placeholder={isOpen && value !== null ? value.label : t.placeholder}
        title={value?.label}
        value={isOpen ? text : (value?.label ?? '')}
        onFocus={() => {
          setOpen(true);
        }}
        onBlur={close}
        onChange={(event) => {
          setText(event.target.value);
          setActive(0);
          setEntering(false);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {value === null ? null : (
        <button
          type="button"
          className="psi-combo-clear"
          aria-label={t.clear}
          title={t.clear}
          onClick={() => {
            onChange(null);
          }}
        >
          <PuIcon name="x" />
        </button>
      )}
      {isOpen ? (
        <ul ref={listRef} id={listId} className="psi-options" role="listbox" aria-label={t.label}>
          {options.map((item, index) => (
            <li
              key={item.itemId}
              id={`${listId}-${String(index)}`}
              role="option"
              aria-selected={index === active}
              className={puCx(index === active && 'is-active')}
              title={item.label}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(item);
              }}
            >
              {item.label}
            </li>
          ))}
          {options.length > 0 ? null : (
            <li className="psi-options-note" role="presentation">
              {found.isError ? t.failed : found.isPending ? t.loading : t.empty}
            </li>
          )}
        </ul>
      ) : null}
    </div>
  );
};
