import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDateRange } from '../../test/date-picker';
import { EventFilterBar, type EventFilterBarProps } from './event-filter-bar';
import { EMPTY_FILTERS } from './filters';

const baseProps = (): EventFilterBarProps => ({
  appliedPeriod: { from: '2026-08-01', to: '2026-08-07' },
  appliedFilters: EMPTY_FILTERS,
  targetTypeOptions: ['ITEM', 'WORKER'],
  eventTypeOptions: ['SAMPLE_EVENT_A'],
  onSearch: vi.fn(),
  onRemoveFilter: vi.fn(),
  onReset: vi.fn(),
});

const renderBar = (overrides: Partial<EventFilterBarProps> = {}) => {
  const props = { ...baseProps(), ...overrides };

  render(<EventFilterBar {...props} />);

  return { ...props, user: userEvent.setup() };
};

describe('EventFilterBar — 조회 기간', () => {
  it('고친 기간은 조회를 눌러야 올라간다', async () => {
    const { onSearch, user } = renderBar();

    await pickDateRange(
      user,
      screen.getByLabelText('조회 시작일'),
      screen.getByLabelText('조회 종료일'),
      '2026-07-20',
      '2026-07-25',
    );

    expect(onSearch).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onSearch).toHaveBeenCalledWith({ from: '2026-07-20', to: '2026-07-25' }, EMPTY_FILTERS);
  });

  it('기간이 비어 있으면 조회가 잠기고 사유가 보이며 조회가 올라가지 않는다', () => {
    const { onSearch } = renderBar({ appliedPeriod: { from: '', to: '' } });

    const searchButton = screen.getByRole('button', { name: '조회' });
    expect(searchButton).toBeDisabled();

    const reasonId = searchButton.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(reasonId)).toHaveTextContent(
      '조회는 기간을 모두 채운 뒤에 쓸 수 있습니다.',
    );
    expect(onSearch).not.toHaveBeenCalled();
  });

  it('초기화는 화면이 처리하도록 그대로 올린다', async () => {
    const { onReset, user } = renderBar();

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onReset).toHaveBeenCalledTimes(1);
  });
});

describe('EventFilterBar — 조건 5종', () => {
  it('고른 조건이 조회에 함께 올라간다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText('대상'), '9101');
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.type(screen.getByLabelText('상관 식별자'), 'SAMPLE-CORR-0001');
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onSearch).toHaveBeenCalledWith(
      { from: '2026-08-01', to: '2026-08-07' },
      { ...EMPTY_FILTERS, targetId: '9101', correlationId: 'SAMPLE-CORR-0001' },
    );
  });
});

describe('EventFilterBar — 조건 칩', () => {
  it('×를 누르면 그 조건만 풀린다', async () => {
    const { onRemoveFilter, user } = renderBar({
      appliedFilters: { ...EMPTY_FILTERS, targetType: 'ITEM', performedBy: '9201' },
    });

    await user.click(screen.getByRole('button', { name: '수행자 조건 제거' }));

    expect(onRemoveFilter).toHaveBeenCalledWith('performedBy');
  });
});
