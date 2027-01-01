import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useScannerSubmit } from './pop-scanner-submit';

const CODE = 'MLOT-2026-000123';

const openField = () => {
  const sent: string[] = [];
  const field = { value: '' };
  const { result } = renderHook(() =>
    useScannerSubmit(
      (value) => sent.push(value),
      () => field.value,
    ),
  );
  const pressEnter = () => {
    result.current.onKeyDown({
      key: 'Enter',
      code: 'Enter',
      preventDefault: () => undefined,
      currentTarget: { value: field.value },
    } as never);
  };
  const type = (code: string, gapMs: number, stall?: { at: number; ms: number }) => {
    [...code].forEach((letter, index) => {
      vi.advanceTimersByTime(index === stall?.at ? stall.ms : gapMs);
      const before = field.value;
      field.value += letter;
      result.current.noteInput(field.value, {
        before,
        after: field.value,
        caret: field.value.length,
      });
    });
  };

  return { sent, type, pressEnter };
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('POP 스캐너 입력', () => {
  it('Enter 를 보내는 스캐너는 글자가 중간에 멈춰도 한 번에 보낸다', () => {
    const { sent, type, pressEnter } = openField();
    type(CODE, 10);
    pressEnter();

    for (const at of [3, 10]) {
      type(CODE, 10, { at, ms: 400 });
      pressEnter();
    }

    expect(sent).toEqual([CODE, CODE, CODE]);
  });

  it('첫 스캔이 끊겨도 뒤따른 Enter 로 스캐너를 알아보고 다음부터 나누지 않는다', () => {
    const { sent, type, pressEnter } = openField();
    type(CODE, 10, { at: 10, ms: 400 });
    pressEnter();
    sent.length = 0;

    type(CODE, 10, { at: 10, ms: 400 });
    pressEnter();

    expect(sent).toEqual([CODE]);
  });

  it('Enter 를 보내지 않는 스캐너는 지금처럼 바로 보낸다', () => {
    const { sent, type } = openField();
    type(CODE, 10);
    vi.advanceTimersByTime(150);

    expect(sent).toEqual([CODE]);
  });

  it('사람이 천천히 치고 누른 Enter 로는 기다리는 시간을 늘리지 않는다', () => {
    const { sent, type, pressEnter } = openField();
    type('MLOT-1', 200);
    pressEnter();
    type(CODE, 10);
    vi.advanceTimersByTime(150);

    expect(sent).toHaveLength(2);
  });
});
