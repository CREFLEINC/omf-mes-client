import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDate } from '../../test/date-picker';
import { DashboardFilterBar, type DashboardFilterBarProps } from './dashboard-filter-bar';

const t = messages.dashboard.filters;

const renderBar = (overrides: Partial<DashboardFilterBarProps> = {}) => {
  const onRefresh = vi.fn();
  render(
    <DashboardFilterBar
      filters={{ dateFrom: '', dateTo: '', plant: '' }}
      onChange={() => undefined}
      onRefresh={onRefresh}
      isRefreshing={false}
      today="2026-10-16"
      {...overrides}
    />,
  );

  return { onRefresh };
};

/** 접힌 기간 단추를 눌러 기간 칸을 편다. */
const openPeriod = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: /^기간 / }));
};

/**
 * 「갱신」은 아이콘 하나뿐이다 — 공장 칸 · 「N분마다 자동 갱신 · 마지막 갱신 …」 안내는 걷었다(사용자 지시 2026-12-05).
 */
describe('DashboardFilterBar — 갱신', () => {
  it('글자 없는 아이콘 단추 하나 · 공장 칸 · 갱신 안내 글은 없다', async () => {
    const user = userEvent.setup();
    renderBar();

    const button = screen.getByRole('button', { name: t.refresh });
    expect(button).not.toHaveTextContent(t.refresh);
    expect(screen.queryByText(/자동 갱신|마지막 갱신/)).not.toBeInTheDocument();
    await openPeriod(user);
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
  });

  it('누르면 다시 부른다', async () => {
    const user = userEvent.setup();
    const { onRefresh } = renderBar();
    await user.click(screen.getByRole('button', { name: t.refresh }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('재조회 중(자동 갱신 포함)에는 눌리지 않는다 — 요청을 겹쳐 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { onRefresh } = renderBar({ isRefreshing: true });

    const button = screen.getByRole('button', { name: t.refresh });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await user.click(button);
    expect(onRefresh).not.toHaveBeenCalled();
  });
});

describe('DashboardFilterBar — 기간', () => {
  /* 기간 칸은 접힌 채로 들어온다(사용자 지시 2026-12-05) — 단추에는 지금 기간만. */
  it('접힌 채로 들어오고 단추에 지금 기간이 보인다 · 누르면 펴고, 빠른 항목을 고르거나 Esc 면 접힌다', async () => {
    const user = userEvent.setup();
    renderBar({ filters: { dateFrom: '2026-10-01', dateTo: '2026-10-16', plant: '' } });

    const toggle = screen.getByRole('button', { name: t.periodButton(t.quick.thisMonth) });
    expect(toggle).toHaveTextContent(t.quick.thisMonth);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: t.period })).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('combobox', { name: t.period }));
    await user.click(screen.getByRole('option', { name: t.quick.today }));
    expect(screen.queryByRole('combobox', { name: t.period })).not.toBeInTheDocument();

    await user.click(toggle);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('combobox', { name: t.period })).not.toBeInTheDocument();
  });

  it('빠른 항목이 아닌 기간이면 단추에 날짜 범위가 보인다', () => {
    renderBar({ filters: { dateFrom: '2026-10-02', dateTo: '2026-10-05', plant: '' } });

    expect(screen.getByRole('button', { name: /^기간 / })).toHaveTextContent(
      '2026-10-02 ~ 2026-10-05',
    );
  });

  it('드롭다운 기본은 「오늘」이고 날짜 칸은 꺼져 있다 · 「최근 7일」을 고르면 그 기간으로 바꾼다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderBar({ onChange });
    await openPeriod(user);

    const select = screen.getByRole('combobox', { name: t.period });
    expect(select).toHaveTextContent(t.quick.today);
    expect(screen.getByRole('button', { name: messages.common.startDate })).toBeDisabled();
    expect(screen.getByRole('button', { name: messages.common.endDate })).toBeDisabled();

    await user.click(select);
    await user.click(screen.getByRole('option', { name: t.quick.last7 }));
    expect(onChange).toHaveBeenCalledWith({
      dateFrom: '2026-10-10',
      dateTo: '2026-10-16',
      plant: '',
    });
  });

  it('주소 기간이 빠른 항목과 다르면 「직접 지정」이고 날짜 칸이 켜진다', async () => {
    const user = userEvent.setup();
    renderBar({ filters: { dateFrom: '2026-10-02', dateTo: '2026-10-05', plant: '' } });
    await openPeriod(user);

    expect(screen.getByRole('combobox', { name: t.period })).toHaveTextContent(t.customPeriod);
    expect(screen.getByRole('button', { name: messages.common.startDate })).toBeEnabled();
    expect(screen.getByRole('button', { name: messages.common.endDate })).toBeEnabled();
  });

  it('「직접 지정」을 고르면 지금 기간 그대로 날짜 칸을 켠다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderBar({ onChange });
    await openPeriod(user);

    await user.click(screen.getByRole('combobox', { name: t.period }));
    await user.click(screen.getByRole('option', { name: t.customPeriod }));
    expect(screen.getByRole('button', { name: messages.common.startDate })).toBeEnabled();
    expect(screen.getByRole('button', { name: messages.common.endDate })).toBeEnabled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('한 칸만 바꿔 92일을 넘으면 값을 버리지 않고 안내만 한다 · 나머지 칸을 고쳐 맞으면 그때 한 번 적용한다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderBar({ onChange, filters: { dateFrom: '2026-10-02', dateTo: '2026-10-05', plant: '' } });
    await openPeriod(user);
    const start = screen.getByRole('button', { name: messages.common.startDate });
    const end = screen.getByRole('button', { name: messages.common.endDate });

    await pickDate(user, start, '2026-06-01');
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(t.periodTooLong(92));
    expect(start).toHaveTextContent('2026-06-01');

    /* 종료 칸 하한은 초안 시작일(06-01) — 기존 시작일(10-02)보다 앞도 고를 수 있다. */
    await pickDate(user, end, '2026-06-30');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({
      dateFrom: '2026-06-01',
      dateTo: '2026-06-30',
      plant: '',
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('서버가 기간을 거절하면 기간 칸을 펴고 이유를 날짜 칸 옆에 보인다', () => {
    renderBar({ periodError: '기간이 너무 깁니다.' });

    expect(screen.getByRole('alert')).toHaveTextContent('기간이 너무 깁니다.');
  });
});
