import { Fragment, useState } from 'react';

import type { PuKey } from './field';

/**
 * 숫자 칸 묶음 — 날짜 · 시각처럼 자릿수가 정해진 값을 칸으로 나누고, 누른 칸에 숫자 판(`PuKeypad`)이 넣는다.
 *
 * 브라우저의 날짜 · 시각 칸은 단말마다 다르게 뜨고 손으로 누르기에 작다(사용자 결정 2026-12-09 — 화면 아래 숫자
 * 판으로 넣는다). 칸이 차면 다음 칸으로 넘어가고, 칸을 새로 고른 뒤 첫 숫자는 앞 값을 지우고 새로 시작한다.
 */
export interface PuDigitCell<K extends string> {
  key: K;
  /** 자릿수 — 연 4, 월 · 일 · 시 · 분 2. */
  length: number;
  /** 읽어 주는 이름이자 숫자 판 위에 보이는 이름(「시작일 월」). */
  label: string;
  /** 이 칸 앞에 놓는 글자(「-」 · 「:」). */
  before?: string;
  /** 이 칸이 차도 다음 칸으로 넘어가지 않는다 — 값 하나(날짜 하나)의 마지막 칸. */
  last?: boolean;
}

interface Target<K extends string> {
  key: K;
  /** 방금 고른 칸인가 — 첫 숫자가 앞 값을 지우고 새로 시작한다. */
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

    /* 지움은 방금 고른 칸에서도 한 자만 지운다 — 새로 시작하는 것은 숫자를 누를 때뿐이다. */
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

  return {
    values,
    /** 지금 숫자가 들어갈 칸. */
    targetKey: target.key,
    targetLabel: cell?.label ?? null,
    select: (key: K): void => {
      setTarget({ key, fresh: true });
    },
    pressKey,
    /** 누른 칸만 비운다(숫자 판의 [전체 삭제]). */
    clear: (): void => {
      write('');
      setTarget({ key: target.key, fresh: false });
    },
    /** 칸 전체를 한꺼번에 바꾼다([지금] 같은 채움). */
    fill: (next: Record<K, string>): void => {
      setValues(next);
    },
  };
};

/** 칸 묶음 한 줄 — `cells` 에 준 칸만 그린다(날짜 둘을 따로 그릴 수 있게). */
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

/** 연 · 월 · 일 칸을 `YYYY-MM-DD` 로 — 월 · 일이 한 자리면 앞에 0 을 붙인다. 덜 채웠거나 없는 날이면 빈 글자. */
export const dateOfDigits = (year: string, month: string, day: string): string => {
  if (year.length !== 4 || month === '' || day === '') return '';
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const time = Date.parse(`${date}T00:00:00Z`);

  /* 2월 31일 같은 없는 날은 다른 날로 넘어가 버린다 — 도로 적어 같은지 본다. */
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date ? date : '';
};

/** 시 · 분 칸을 `HH:MM` 으로 — 한 자리면 앞에 0 을 붙인다. 덜 채웠거나 없는 시각(24시 · 60분)이면 빈 글자. */
export const timeOfDigits = (hour: string, minute: string): string => {
  if (hour === '' || minute === '') return '';
  if (Number(hour) > 23 || Number(minute) > 59) return '';

  return `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
};
