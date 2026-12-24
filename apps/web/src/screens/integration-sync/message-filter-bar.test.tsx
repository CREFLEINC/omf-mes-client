import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDate } from '../../test/date-picker';
import { EMPTY_FILTERS, type MessageFilters } from './filters';
import { MessageFilterBar } from './message-filter-bar';
import { type PeriodInput } from './period';

const clearDate = async (
  user: ReturnType<typeof userEvent.setup>,
  trigger: HTMLElement,
): Promise<void> => {
  await user.click(trigger);
  await user.click(screen.getByRole('button', { name: '지우기' }));
};

const APPLIED: PeriodInput = { from: '2026-08-01', to: '2026-08-06' };

interface BarOptions {
  period?: PeriodInput;
  filters?: MessageFilters;
  statusOptions?: string[];
  interfaceOptions?: string[];
  directionOptions?: string[];
}

const renderBar = ({
  period = APPLIED,
  filters = EMPTY_FILTERS,
  statusOptions = [],
  interfaceOptions = [],
  directionOptions = [],
}: BarOptions = {}) => {
  const onSearch = vi.fn();
  const onRemoveFilter = vi.fn();
  const onReset = vi.fn();

  const element = (nextPeriod: PeriodInput, nextFilters: MessageFilters) => (
    <MessageFilterBar
      appliedPeriod={nextPeriod}
      appliedFilters={nextFilters}
      statusOptions={statusOptions}
      interfaceOptions={interfaceOptions}
      directionOptions={directionOptions}
      onSearch={onSearch}
      onRemoveFilter={onRemoveFilter}
      onReset={onReset}
    />
  );

  const view = render(element(period, filters));

  return {
    onSearch,
    onRemoveFilter,
    onReset,
    user: userEvent.setup(),
    rerenderWithPeriod: (next: PeriodInput) => {
      view.rerender(element(next, filters));
    },
    rerenderWithApplied: (nextPeriod: PeriodInput, nextFilters: MessageFilters) => {
      view.rerender(element(nextPeriod, nextFilters));
    },
  };
};

describe('MessageFilterBar — 기간', () => {
  it('고치는 동안에는 조회가 나가지 않고 조회를 누를 때 고친 값이 넘어간다', async () => {
    const { onSearch, user } = renderBar();

    await pickDate(user, screen.getByLabelText('연동 종료일'), '2026-08-10');
    expect(onSearch).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onSearch).toHaveBeenCalledWith({ from: '2026-08-01', to: '2026-08-10' }, EMPTY_FILTERS);
  });

  it('기간이 갖춰지지 않으면 조회를 잠그고 사유를 이어 준다', async () => {
    const { onSearch, user } = renderBar();

    await clearDate(user, screen.getByLabelText('연동 시작일'));

    const button = screen.getByRole('button', { name: '조회' });
    expect(button).toBeDisabled();
    expect(button.getAttribute('aria-describedby')).not.toBeNull();
    expect(onSearch).not.toHaveBeenCalled();
  });

  it('초기화는 기간이 잠긴 상태에서도 쓸 수 있다 — 되돌릴 수단까지 막으면 갇힌다', async () => {
    const { onReset, user } = renderBar({ period: { from: '', to: '' } });

    expect(screen.getByRole('button', { name: '조회' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onReset).toHaveBeenCalledTimes(1);
  });
});

describe('MessageFilterBar — 조건 4종', () => {
  it('시도 하한을 고쳐 조회하면 그 값이 함께 넘어간다', async () => {
    const { onSearch, user } = renderBar();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.type(screen.getByLabelText('최소 재시도 횟수'), '3');
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onSearch).toHaveBeenCalledWith(APPLIED, { ...EMPTY_FILTERS, retryMin: '3' });
  });

  it('접힌 칸(구분 · 재시도 횟수)에 걸린 조건만 칩이 되고 ×를 누르면 그 조건만 푼다', async () => {
    const { onRemoveFilter, user } = renderBar({
      filters: { ...EMPTY_FILTERS, status: 'FAILED', direction: 'OUTBOUND', retryMin: '2' },
      statusOptions: ['FAILED'],
      directionOptions: ['OUTBOUND'],
    });

    expect(screen.getByText('송수신 구분: 송신')).toBeInTheDocument();
    expect(screen.getByText('재시도 2회 이상')).toBeInTheDocument();
    expect(screen.queryByText('상태: 실패')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '재시도 횟수 조건 제거' }));

    expect(onRemoveFilter).toHaveBeenCalledWith('retryMin');
  });
});
