import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  PuDigitCells,
  dateOfDigits,
  timeOfDigits,
  usePuDigitCells,
  type PuDigitCell,
} from './digit-cells';
import { PuKeypad, type PuKey } from './field';

type Key = 'month' | 'day' | 'hour';

const CELLS: readonly PuDigitCell<Key>[] = [
  { key: 'month', length: 2, label: '월' },
  { key: 'day', length: 2, label: '일', before: '-', last: true },
  { key: 'hour', length: 2, label: '시' },
];

const Harness = () => {
  const pad = usePuDigitCells<Key>(CELLS, { month: '12', day: '09', hour: '' }, 'month');
  const keys: readonly PuKey[] = ['0', '1', '2', '3', 'back'];

  return (
    <>
      <PuDigitCells
        cells={CELLS}
        values={pad.values}
        targetKey={pad.targetKey}
        onSelect={pad.select}
      />
      <output aria-label="칸 이름">{pad.targetLabel}</output>
      {keys.map((key) => (
        <button
          key={key}
          type="button"
          onClick={() => {
            pad.pressKey(key);
          }}
        >
          {`키 ${key}`}
        </button>
      ))}
      <button type="button" onClick={pad.clear}>
        비움
      </button>
      <PuKeypad targetLabel={pad.targetLabel} onKey={pad.pressKey} onClearAll={pad.clear} />
    </>
  );
};

const press = (key: string): void => {
  fireEvent.click(screen.getByRole('button', { name: `키 ${key}` }));
};

const cell = (name: string): HTMLElement => screen.getByRole('button', { name });

describe('숫자 칸 묶음', () => {
  it('칸을 새로 고른 뒤 첫 숫자는 앞 값을 지우고, 칸이 차면 다음 칸으로 넘어간다', () => {
    render(<Harness />);

    expect(cell('월')).toHaveAttribute('aria-pressed', 'true');
    press('0');
    expect(cell('월')).toHaveTextContent('0');
    press('3');
    expect(cell('월')).toHaveTextContent('03');
    expect(cell('일')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('칸 이름')).toHaveTextContent('일');
  });

  it('값 하나의 마지막 칸은 차도 넘어가지 않고, 더 누르면 새로 시작한다', () => {
    render(<Harness />);

    fireEvent.click(cell('일'));
    press('3');
    press('1');
    expect(cell('일')).toHaveTextContent('31');
    expect(cell('일')).toHaveAttribute('aria-pressed', 'true');
    expect(cell('시')).toHaveAttribute('aria-pressed', 'false');

    press('2');
    expect(cell('일')).toHaveTextContent('2');
  });

  it('지움 키는 한 자를, 비움은 누른 칸만 지운다', () => {
    render(<Harness />);

    fireEvent.click(cell('일'));
    press('back');
    expect(cell('일')).toHaveTextContent('0');
    press('1');
    expect(cell('일')).toHaveTextContent('01');

    fireEvent.click(cell('월'));
    press('1');
    press('back');
    expect(cell('월').textContent?.trim()).toBe('');

    press('1');
    fireEvent.click(screen.getByRole('button', { name: '비움' }));
    expect(cell('월').textContent?.trim()).toBe('');
    expect(cell('월')).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('숫자 칸 묶음 키보드', () => {
  it('키보드 숫자 · 지움 · Delete 가 패드 키와 같이 고른 칸에 들어간다', () => {
    render(<Harness />);

    fireEvent.keyDown(document.body, { key: '0' });
    fireEvent.keyDown(document.body, { key: '3' });
    expect(cell('월').textContent).toBe('03');
    expect(screen.getByLabelText('칸 이름').textContent).toBe('일');

    fireEvent.keyDown(document.body, { key: 'Backspace' });
    expect(cell('일').textContent).toBe('0');

    fireEvent.keyDown(document.body, { key: 'Delete' });
    expect(cell('일').textContent?.trim()).toBe('');
  });
});

describe('칸을 날짜 · 시각으로', () => {
  it('월 · 일이 한 자리면 앞에 0 을 붙인다', () => {
    expect(dateOfDigits('2026', '3', '9')).toBe('2026-03-09');
    expect(timeOfDigits('7', '5')).toBe('07:05');
  });

  it('덜 채웠으면 빈 글자다', () => {
    expect(dateOfDigits('202', '12', '09')).toBe('');
    expect(dateOfDigits('2026', '', '09')).toBe('');
    expect(timeOfDigits('14', '')).toBe('');
  });

  it('없는 날 · 없는 시각은 빈 글자다', () => {
    expect(dateOfDigits('2026', '02', '31')).toBe('');
    expect(dateOfDigits('2026', '13', '01')).toBe('');
    expect(dateOfDigits('2028', '02', '29')).toBe('2028-02-29');
    expect(timeOfDigits('24', '00')).toBe('');
    expect(timeOfDigits('23', '60')).toBe('');
    expect(timeOfDigits('23', '59')).toBe('23:59');
  });
});
