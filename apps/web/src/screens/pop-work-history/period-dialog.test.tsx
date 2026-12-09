import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PeriodDialog } from './period-dialog';
import { MAX_PERIOD_DAYS } from './period';

const t = messages.popWorkHistory.period;

const press = (digits: string): void => {
  const keypad = screen.getByRole('group', { name: messages.popUniform.keypad.region });
  for (const digit of digits) fireEvent.click(within(keypad).getByRole('button', { name: digit }));
};

const cell = (field: string, part: string): HTMLElement =>
  screen.getByRole('button', { name: `${field} ${part}` });

const apply = (): HTMLElement => screen.getByRole('button', { name: t.apply });

const open = () => {
  const onConfirm = vi.fn();
  render(
    <PeriodDialog
      initial={{ from: '2026-12-03', to: '2026-12-09' }}
      onCancel={vi.fn()}
      onConfirm={onConfirm}
    />,
  );

  return onConfirm;
};

describe('작업 이력 › 기간 선택 창 — 숫자 판으로 날짜를 넣는다', () => {
  it('지금 기간을 칸에 채워 열고, 처음 숫자는 시작일의 일 칸에 들어간다', () => {
    const onConfirm = open();

    expect(cell(t.from, t.part.year)).toHaveTextContent('2026');
    expect(cell(t.from, t.part.day)).toHaveAttribute('aria-pressed', 'true');

    press('01');
    expect(cell(t.from, t.part.day)).toHaveTextContent('01');

    fireEvent.click(apply());
    expect(onConfirm).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-09' });
  });

  it('월 칸을 누르고 네 자리를 누르면 일 칸까지 이어서 들어간다', () => {
    const onConfirm = open();

    fireEvent.click(cell(t.from, t.part.month));
    press('1125');
    expect(cell(t.from, t.part.month)).toHaveTextContent('11');
    expect(cell(t.from, t.part.day)).toHaveTextContent('25');

    fireEvent.click(apply());
    expect(onConfirm).toHaveBeenCalledWith({ from: '2026-11-25', to: '2026-12-09' });
  });

  it('없는 날이거나 덜 채웠으면 [조회]가 꺼진다', () => {
    const onConfirm = open();

    fireEvent.click(cell(t.from, t.part.month));
    press('0231');
    expect(apply()).toBeDisabled();

    fireEvent.click(cell(t.from, t.part.day));
    press('0');
    expect(apply()).toBeDisabled();
    fireEvent.click(apply());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('거꾸로 됐거나 너무 길면 까닭을 말하고 [조회]가 꺼진다', () => {
    open();

    fireEvent.click(cell(t.to, t.part.day));
    press('01');
    expect(screen.getByText(t.invalidOrder)).toBeInTheDocument();
    expect(apply()).toBeDisabled();

    press('09');
    fireEvent.click(cell(t.from, t.part.month));
    press('0801');
    expect(screen.getByText(t.tooLong(MAX_PERIOD_DAYS))).toBeInTheDocument();
    expect(apply()).toBeDisabled();
  });
});
