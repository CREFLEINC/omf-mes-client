import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDateRange } from '../../test/date-picker';
import { EventFilterBar, type EventFilterBarProps } from './event-filter-bar';
import { EMPTY_FILTERS } from './filters';
import { defaultPeriod } from './period';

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
  it('주소에 반영된 기간이 컨트롤에 들어 있다', () => {
    renderBar();

    expect(screen.getByLabelText('조회 시작일')).toHaveTextContent('2026-08-01');
    expect(screen.getByLabelText('조회 종료일')).toHaveTextContent('2026-08-07');
  });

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

  it('기간이 역전되면 잠기고 다른 사유가 보인다', () => {
    renderBar({ appliedPeriod: { from: '2026-08-07', to: '2026-07-01' } });

    const searchButton = screen.getByRole('button', { name: '조회' });
    expect(searchButton).toBeDisabled();

    const reasonId = searchButton.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(reasonId)).toHaveTextContent(
      '기간 종료는 기간 시작보다 앞설 수 없습니다.',
    );
  });

  it('시작일은 종료일 뒤를, 종료일은 시작일 앞을 고를 수 없다', async () => {
    const { user } = renderBar({ appliedPeriod: { from: '2026-08-10', to: '2026-08-20' } });
    const cellIn = (trigger: HTMLElement, date: string): Element | null =>
      document
        .getElementById(trigger.getAttribute('aria-controls') ?? '')
        ?.querySelector(`td[data-date="${date}"]`) ?? null;

    const start = screen.getByLabelText('조회 시작일');
    await user.click(start);
    expect(cellIn(start, '2026-08-21')).toHaveAttribute('aria-disabled', 'true');
    expect(cellIn(start, '2026-08-20')).not.toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}');

    const end = screen.getByLabelText('조회 종료일');
    await user.click(end);
    expect(cellIn(end, '2026-08-09')).toHaveAttribute('aria-disabled', 'true');
    expect(cellIn(end, '2026-08-10')).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('기간이 갖춰지면 사유가 사라지고 잠금도 풀린다', () => {
    renderBar();

    const searchButton = screen.getByRole('button', { name: '조회' });

    expect(searchButton).toBeEnabled();
    expect(searchButton).not.toHaveAttribute('aria-describedby');
  });

  it('바깥에서 기간이 바뀌면 컨트롤이 따라간다 — 뒤로가기가 값을 되돌린다', () => {
    const props = baseProps();
    const { rerender } = render(<EventFilterBar {...props} />);

    expect(screen.getByLabelText('조회 시작일')).toHaveTextContent('2026-08-01');
    expect(screen.getByLabelText('조회 종료일')).toHaveTextContent('2026-08-07');

    rerender(
      <EventFilterBar {...props} appliedPeriod={{ from: '2026-07-01', to: '2026-07-31' }} />,
    );

    expect(screen.getByLabelText('조회 시작일')).toHaveTextContent('2026-07-01');
    expect(screen.getByLabelText('조회 종료일')).toHaveTextContent('2026-07-31');
  });

  it('같은 내용의 새 참조가 와도 편집 중인 값을 건드리지 않는다', async () => {
    const props = baseProps();
    const { rerender } = render(<EventFilterBar {...props} />);
    const user = userEvent.setup();

    await pickDateRange(
      user,
      screen.getByLabelText('조회 시작일'),
      screen.getByLabelText('조회 종료일'),
      '2026-07-20',
      '2026-07-25',
    );
    await user.type(screen.getByLabelText('대상'), '9101');

    rerender(
      <EventFilterBar
        {...props}
        appliedPeriod={{ from: '2026-08-01', to: '2026-08-07' }}
        appliedFilters={{ ...EMPTY_FILTERS }}
      />,
    );

    expect(screen.getByLabelText('조회 시작일')).toHaveTextContent('2026-07-20');
    expect(screen.getByLabelText('조회 종료일')).toHaveTextContent('2026-07-25');
    expect(screen.getByLabelText('대상')).toHaveValue(9101);
  });

  it('초기화는 화면이 처리하도록 그대로 올린다', async () => {
    const { onReset, user } = renderBar();

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('초기화는 처음 값(오늘까지 7일 · 조건 없음)과 달라진 것이 있을 때만 보인다', async () => {
    const { user } = renderBar({ appliedPeriod: defaultPeriod(new Date()) });

    expect(screen.queryByRole('button', { name: '초기화' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('대상'), '9101');
    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(screen.getByLabelText('대상')).toHaveValue(null);
    expect(screen.queryByRole('button', { name: '초기화' })).not.toBeInTheDocument();
  });
});

describe('EventFilterBar — 조건 5종', () => {
  it('다섯 조건 칸이 모두 이름을 갖는다', () => {
    renderBar();

    expect(screen.getByLabelText('대상 종류')).toBeInTheDocument();
    expect(screen.getByLabelText('사건 종류')).toBeInTheDocument();
    expect(screen.getByLabelText('대상')).toBeInTheDocument();
    expect(screen.getByLabelText('수행자')).toBeInTheDocument();
    expect(screen.getByLabelText('상관 식별자')).toBeInTheDocument();
  });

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

  it('선택지에 조회 결과에서 만든 값이 들어 있다', async () => {
    const { user } = renderBar();

    await user.click(screen.getByLabelText('대상 종류'));

    expect(screen.getByRole('option', { name: 'WORKER' })).toBeInTheDocument();
  });

  it('선택칸에 「전체」가 있다', async () => {
    const { user } = renderBar();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.click(screen.getByLabelText('사건 종류'));

    expect(screen.getByRole('option', { name: '전체' })).toBeInTheDocument();
  });

  it('선택지 안내에 「임시 목록」이 들어 있다', () => {
    renderBar();

    expect(screen.getByText(/임시 목록/)).toBeInTheDocument();
  });

  it('선택지 안내가 기간의 한계도 밝힌다', () => {
    renderBar();

    expect(screen.getByText(/이 기간에 없는 값은 목록에 없습니다/)).toBeInTheDocument();
  });
});

describe('EventFilterBar — 조건 더보기(C-6)', () => {
  it('보이는 칸은 조회 기간 · 대상 종류 · 대상, 나머지 셋은 「조건 더보기」 안에 접혀 있다', async () => {
    const { user } = renderBar();
    const more = screen.getByRole('button', { name: messages.common.filterMore.open });

    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('combobox', { name: '대상 종류' })).toBeVisible();
    expect(screen.getByRole('spinbutton', { name: '대상' })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: '사건 종류' })).toBeNull();
    expect(screen.queryByRole('spinbutton', { name: '수행자' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: '상관 식별자' })).toBeNull();

    await user.click(more);

    expect(screen.getByRole('combobox', { name: '사건 종류' })).toBeVisible();
    expect(screen.getByRole('spinbutton', { name: '수행자' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: '상관 식별자' })).toBeVisible();
  });

  it('펼치면 칸에 값이 보이므로 칩을 거둔다', async () => {
    const { user } = renderBar({ appliedFilters: { ...EMPTY_FILTERS, performedBy: '9201' } });

    expect(screen.getByText('수행자: 9201')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));

    expect(screen.queryByText('수행자: 9201')).toBeNull();
    expect(screen.getByLabelText('수행자')).toHaveValue(9201);
  });
});

describe('EventFilterBar — 조건 칩', () => {
  it('접힌 칸에 걸린 조건만 칩이 나오고 보이는 칸의 조건은 칩으로 겹쳐 적지 않는다', () => {
    renderBar({
      appliedFilters: { ...EMPTY_FILTERS, targetType: 'ITEM', performedBy: '9201' },
    });

    expect(screen.getByText('수행자: 9201')).toBeInTheDocument();
    expect(screen.queryByText('대상 종류: ITEM')).not.toBeInTheDocument();
  });

  it('×를 누르면 그 조건만 풀린다', async () => {
    const { onRemoveFilter, user } = renderBar({
      appliedFilters: { ...EMPTY_FILTERS, targetType: 'ITEM', performedBy: '9201' },
    });

    await user.click(screen.getByRole('button', { name: '수행자 조건 제거' }));

    expect(onRemoveFilter).toHaveBeenCalledWith('performedBy');
  });

  it('걸린 조건이 없으면 칩 줄도 없다', () => {
    renderBar();

    expect(screen.queryByText(/조건 제거$/)).not.toBeInTheDocument();
  });
});
