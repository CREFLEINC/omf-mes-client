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

const openPeriod = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: /^기간 / }));
};

describe('DashboardFilterBar — 갱신', () => {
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

    await pickDate(user, end, '2026-06-30');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({
      dateFrom: '2026-06-01',
      dateTo: '2026-06-30',
      plant: '',
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
