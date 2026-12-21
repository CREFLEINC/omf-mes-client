import { Fragment, useEffect, useRef, useState } from 'react';

import { puKeyOf, type PuKey } from './field';

const isEditing = (active: Element | null): boolean =>
  active instanceof HTMLTextAreaElement ||
  (active instanceof HTMLInputElement && !active.readOnly && !active.disabled) ||
  (active instanceof HTMLElement && active.isContentEditable);

export interface PuDigitCell<K extends string> {
  key: K;
  length: number;
  label: string;
  before?: string;
  last?: boolean;
}

interface Target<K extends string> {
  key: K;
  fresh: boolean;
}

export const usePuDigitCells = <K extends string>(
  cells: readonly PuDigitCell<K>[],
  initial: Record<K, string>,
  first: K,
) => {
  const [values, setValues] = useState<Record<K, string>>(initial);
  const [target, setTarget] = useState<Target<K>>({ key: first, fresh: true });
  const cell = cells.find((candidate) => candidate.key === target.key);

  const write = (value: string): void => {
    setValues((prev) => ({ ...prev, [target.key]: value }));
  };

  const pressKey = (key: PuKey): void => {
    if (cell === undefined || key === '.') return;

    if (key === 'back') {
      write(values[target.key].slice(0, -1));
      setTarget({ key: target.key, fresh: false });
      return;
    }

    const current = target.fresh ? '' : values[target.key];

    const next = `${current.length >= cell.length ? '' : current}${key}`;
    write(next);

    const following = cell.last === true ? undefined : cells[cells.indexOf(cell) + 1];
    setTarget(
      next.length === cell.length && following !== undefined
        ? { key: following.key, fresh: true }
        : { key: target.key, fresh: false },
    );
  };

  const clear = (): void => {
    write('');
    setTarget({ key: target.key, fresh: false });
  };

  const keyboard = useRef({ pressKey, clear });
  keyboard.current = { pressKey, clear };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || isEditing(document.activeElement)) return;
      const key = puKeyOf(event);
      if (key !== null && key !== '.') {
        event.preventDefault();
        keyboard.current.pressKey(key);
      } else if (event.key === 'Delete' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        keyboard.current.clear();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return {
    values,
    targetKey: target.key,
    targetLabel: cell?.label ?? null,
    select: (key: K): void => {
      setTarget({ key, fresh: true });
    },
    pressKey,
    clear,
    fill: (next: Record<K, string>): void => {
      setValues(next);
    },
  };
};

export const PuDigitCells = <K extends string>({
  cells,
  values,
  targetKey,
  onSelect,
}: {
  cells: readonly PuDigitCell<K>[];
  values: Record<K, string>;
  targetKey: K;
  onSelect: (key: K) => void;
}) => (
  <div className="pu-digits">
    {cells.map((cell) => {
      const isTarget = cell.key === targetKey;

      return (
        <Fragment key={cell.key}>
          {cell.before === undefined ? null : (
            <span className="pu-digits-sep" aria-hidden>
              {cell.before}
            </span>
          )}
          <button
            type="button"
            className={isTarget ? 'pu-input num is-target' : 'pu-input num'}
            data-len={cell.length}
            aria-label={cell.label}
            aria-pressed={isTarget}
            onClick={() => {
              onSelect(cell.key);
            }}
          >
            {values[cell.key] === '' ? ' ' : values[cell.key]}
          </button>
        </Fragment>
      );
    })}
  </div>
);

export const dateOfDigits = (year: string, month: string, day: string): string => {
  if (year.length !== 4 || month === '' || day === '') return '';
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const time = Date.parse(`${date}T00:00:00Z`);

  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date ? date : '';
};

export const timeOfDigits = (hour: string, minute: string): string => {
  if (hour === '' || minute === '') return '';
  if (Number(hour) > 23 || Number(minute) > 59) return '';

  return `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
};
