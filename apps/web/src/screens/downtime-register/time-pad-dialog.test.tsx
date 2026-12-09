import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TimePadDialog } from './time-pad-dialog';

const t = messages.downtimeRegister.interval;

const press = (digits: string): void => {
  const keypad = screen.getByRole('group', { name: messages.popUniform.keypad.region });
  for (const digit of digits) fireEvent.click(within(keypad).getByRole('button', { name: digit }));
};

const cell = (name: string): HTMLElement =>
  within(screen.getByRole('dialog')).getByRole('button', { name });

const confirm = (): HTMLElement =>
  screen.getByRole('button', { name: messages.popUniform.dialog.confirm });

const open = (initial: { date: string; time: string }, first: 'day' | 'hour' = 'hour') => {
  const onConfirm = vi.fn();
  render(
    <TimePadDialog
      title={t.startedAtLabel}
      initial={initial}
      first={first}
      onCancel={vi.fn()}
      onConfirm={onConfirm}
    />,
  );

  return onConfirm;
};

describe('비가동 › 날짜 · 시각 입력 창', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('날짜가 비어 있으면 오늘(공장 날짜)을 채워 열고, 시 · 분 네 자리만 누르면 된다', () => {
    /* 공장 시각(UTC+7)으로 2026-12-10 00:30 — UTC 로는 아직 12-09 다. */
    vi.useFakeTimers({ now: new Date('2026-12-09T17:30:00Z'), toFake: ['Date'] });
    const onConfirm = open({ date: '', time: '' });

    expect(cell(t.pad.year)).toHaveTextContent('2026');
    expect(cell(t.pad.month)).toHaveTextContent('12');
    expect(cell(t.pad.day)).toHaveTextContent('10');
    expect(cell(t.pad.hour)).toHaveAttribute('aria-pressed', 'true');

    press('1430');
    fireEvent.click(confirm());
    expect(onConfirm).toHaveBeenCalledWith({ date: '2026-12-10', time: '14:30' });
  });

  it('날짜 칸을 눌러 열면 일 칸부터 받고, 일이 차면 시 칸으로 넘어간다', () => {
    const onConfirm = open({ date: '2026-08-11', time: '14:20' }, 'day');

    expect(cell(t.pad.day)).toHaveAttribute('aria-pressed', 'true');
    press('10');
    expect(cell(t.pad.hour)).toHaveAttribute('aria-pressed', 'true');
    press('0905');

    fireEvent.click(confirm());
    expect(onConfirm).toHaveBeenCalledWith({ date: '2026-08-10', time: '09:05' });
  });

  it('없는 날 · 없는 시각이면 까닭을 말하고 [확인]이 꺼진다', () => {
    const onConfirm = open({ date: '2026-08-11', time: '14:20' });

    press('25');
    expect(screen.getByText(t.pad.invalidTime)).toBeInTheDocument();
    expect(confirm()).toBeDisabled();

    fireEvent.click(cell(t.pad.hour));
    press('14');
    fireEvent.click(cell(t.pad.month));
    press('0231');
    expect(screen.getByText(t.pad.invalidDate)).toBeInTheDocument();
    expect(confirm()).toBeDisabled();
    fireEvent.click(confirm());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('시각을 비운 채로도 [확인]할 수 있다 — 「마저 입력」은 화면이 말한다', () => {
    const onConfirm = open({ date: '2026-08-11', time: '' });

    expect(confirm()).toBeEnabled();
    fireEvent.click(confirm());
    expect(onConfirm).toHaveBeenCalledWith({ date: '2026-08-11', time: '' });
  });

  it('시만 넣고 분이 비면 말없이 [확인]만 꺼 둔다', () => {
    open({ date: '2026-08-11', time: '' });

    press('14');
    expect(confirm()).toBeDisabled();
    expect(screen.queryByText(t.pad.invalidTime)).not.toBeInTheDocument();
  });
});
