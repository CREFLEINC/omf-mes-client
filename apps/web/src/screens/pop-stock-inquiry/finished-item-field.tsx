import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { PuIcon, puCx } from '../../patterns/pop-uniform';
import { useFinishedItems, type FinishedItem } from './queries';
import { usePaused } from './use-paused';

const t = messages.popStockInquiry.finished;

const TYPING_PAUSE_MS = 250;

export const FinishedItemField = ({
  value,
  plantId,
  onChange,
}: {
  value: FinishedItem | null;
  plantId: number | null;
  onChange: (item: FinishedItem | null) => void;
}) => {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const q = usePaused(text.trim(), TYPING_PAUSE_MS);
  const found = useFinishedItems(q, plantId, isOpen);
  const options = found.data ?? [];
  const isSettled = q === text.trim() && !found.isPlaceholderData;

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  const close = (): void => {
    setOpen(false);
    setText('');
    setActive(0);
  };

  const choose = (item: FinishedItem): void => {
    onChange(item);
    inputRef.current?.blur();
  };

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
      const item = options[active];
      if (isOpen && isSettled && item !== undefined) choose(item);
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
