import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDateRange } from '../../test/date-picker';
import { DEFAULT_FILTERS, type ReceiptFilters } from './filters';
import { GrFilterBar, type GrFilterBarProps } from './gr-filter-bar';

const t = messages.supplierReturn;

const WAREHOUSE_LABEL = 'SAMPLE-WH-01 · 합성 창고 가';
const OTHER_WAREHOUSE_LABEL = 'SAMPLE-WH-02 · 합성 창고 나';

const baseProps = (overrides: Partial<GrFilterBarProps> = {}): GrFilterBarProps => ({
  appliedFilters: DEFAULT_FILTERS,
  warehouseOptions: [{ value: '9701', label: WAREHOUSE_LABEL }],
  receiptTypeOptions: [],
  statusOptions: [],
  chipNames: { warehouse: WAREHOUSE_LABEL },
  isLocked: false,
  onSearch: vi.fn(),
  onRemoveFilter: vi.fn(),
  onReset: vi.fn(),
  ...overrides,
});

const renderBar = (overrides: Partial<GrFilterBarProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<GrFilterBar {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

const startTrigger = (): HTMLElement => screen.getByLabelText(t.fields.periodFrom);
const endTrigger = (): HTMLElement => screen.getByLabelText(t.fields.periodTo);

describe('GrFilterBar — 모아서 적용', () => {
  it('적용된 조건이 컨트롤에 서 있다', () => {
    renderBar({ appliedFilters: { ...DEFAULT_FILTERS, q: 'GR-2026' } });

    expect(screen.getByLabelText(t.fields.q)).toHaveValue('GR-2026');
  });

  it('입력만으로는 조회하지 않는다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.fields.q), 'GR');

    expect(onSearch).not.toHaveBeenCalled();
  });

  it('조회를 누르면 지금 고친 조건이 통째로 나간다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith({ ...DEFAULT_FILTERS, q: 'GR-2026' });
  });

  it('기간을 시작일 · 종료일 두 칸에서 고르고 조회에 함께 싣는다', async () => {
    const { onSearch, user } = renderBar();

    await pickDateRange(user, startTrigger(), endTrigger(), '2026-08-01', '2026-08-05');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith({
      ...DEFAULT_FILTERS,
      from: '2026-08-01',
      to: '2026-08-05',
    });
  });

  it('기간이 시작일 · 종료일 두 칸이다', () => {
    renderBar();

    expect(screen.getAllByLabelText(t.fields.periodFrom)).toHaveLength(1);
    expect(screen.getAllByLabelText(t.fields.periodTo)).toHaveLength(1);
  });
});

describe('GrFilterBar — 초기화', () => {
  it('초기화가 아직 조회하지 않은 기간까지 비운다', async () => {
    const { onReset, user } = renderBar();

    await pickDateRange(user, startTrigger(), endTrigger(), '2026-08-01', '2026-08-05');

    expect(startTrigger().textContent).toContain('2026-08-01');
    expect(endTrigger().textContent).toContain('2026-08-05');

    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    expect(startTrigger().textContent).not.toContain('2026-08-01');
    expect(endTrigger().textContent).not.toContain('2026-08-05');
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('초기화가 다른 조건도 함께 비운다', async () => {
    const { user } = renderBar();

    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    expect(screen.getByLabelText(t.fields.q)).toHaveValue('');
  });
});

describe('GrFilterBar — 되돌림', () => {
  it('같은 조건으로 다시 그려도 치던 값이 남는다', async () => {
    const props = baseProps();
    const { rerender } = render(<GrFilterBar {...props} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');

    rerender(<GrFilterBar {...props} appliedFilters={{ ...DEFAULT_FILTERS }} />);

    expect(screen.getByLabelText(t.fields.q)).toHaveValue('GR-2026');
  });

  it('주소가 실제로 바뀌면 그 값으로 되돌아간다', async () => {
    const props = baseProps();
    const { rerender } = render(<GrFilterBar {...props} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');

    rerender(<GrFilterBar {...props} appliedFilters={{ ...DEFAULT_FILTERS, q: 'GR-2027' }} />);

    expect(screen.getByLabelText(t.fields.q)).toHaveValue('GR-2027');
  });
});

describe('GrFilterBar — 값 목록이 확정되지 않은 코드', () => {
  it.each([[t.fields.receiptType], [t.fields.status]])(
    '%s 선택지가 비어도 칸 아래에 안내문을 달지 않는다',
    (label) => {
      renderBar();

      const field = screen.getByLabelText(label);

      expect(field).toHaveTextContent(messages.pendingCode.placeholder);
      expect(screen.queryByText(messages.pendingCode.note)).not.toBeInTheDocument();
    },
  );

  it('비어 있는 코드 칸에는 「전체」도 붙지 않는다', () => {
    renderBar();

    expect(screen.getByLabelText(t.fields.receiptType)).not.toHaveTextContent(t.filters.all);
    expect(screen.getByLabelText(t.fields.status)).not.toHaveTextContent(t.filters.all);
    expect(screen.getByLabelText(t.fields.warehouse)).toHaveTextContent(t.filters.all);
  });

  it('선택지가 차면 안내를 거둔다', () => {
    renderBar({
      receiptTypeOptions: [{ value: 'SAMPLE_TY_A', label: 'SAMPLE_TY_A' }],
      statusOptions: [{ value: 'SAMPLE_ST_A', label: 'SAMPLE_ST_A' }],
    });

    expect(screen.queryByText(messages.pendingCode.note)).not.toBeInTheDocument();
  });
});

describe('GrFilterBar — 조건 칩', () => {
  const applied: ReceiptFilters = {
    warehouse: '9701',
    from: '2026-08-01',
    to: '2026-08-05',
    receiptType: 'SAMPLE_TY_A',
    status: 'SAMPLE_ST_A',
    q: 'GR-2026',
  };

  it('접힌 칸에 걸린 조건만 칩이 되고, 보이는 칸의 조건은 칩이 없다', () => {
    renderBar({ appliedFilters: applied });

    expect(screen.getByText(t.filters.chipReceiptType('SAMPLE_TY_A'))).toBeInTheDocument();
    expect(screen.getByText(t.filters.chipStatus('SAMPLE_ST_A'))).toBeInTheDocument();
    expect(screen.queryByText(t.filters.chipWarehouse(WAREHOUSE_LABEL))).not.toBeInTheDocument();
    expect(
      screen.queryByText(t.filters.chipPeriodBoth('2026-08-01', '2026-08-05')),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(t.filters.chipQ('GR-2026'))).not.toBeInTheDocument();
  });

  it('×가 그 조건 하나만 푼다', async () => {
    const { onRemoveFilter, user } = renderBar({ appliedFilters: applied });

    await user.click(screen.getByRole('button', { name: t.filters.chipRemoveStatus }));

    expect(onRemoveFilter).toHaveBeenCalledWith('status');
  });

  it('입고 유형 · 상태는 「조건 더보기」에 접혀 있고, 펼치면 칸에 값이 보이므로 칩을 거둔다', async () => {
    const { user } = renderBar({ appliedFilters: applied });
    const more = screen.getByRole('button', { name: messages.common.filterMore.open });

    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: t.fields.status })).not.toBeInTheDocument();

    await user.click(more);

    expect(screen.getByLabelText(t.fields.receiptType)).toBeVisible();
    expect(screen.getByLabelText(t.fields.status)).toBeVisible();
    expect(screen.queryByText(t.filters.chipStatus('SAMPLE_ST_A'))).not.toBeInTheDocument();
  });

  it('선택지에 없는 창고는 보이는 칸이어도 칩으로 이름을 말한다', () => {
    renderBar({
      appliedFilters: { ...DEFAULT_FILTERS, warehouse: '9799' },
      chipNames: { warehouse: OTHER_WAREHOUSE_LABEL },
    });

    const chip = screen.getByText(t.filters.chipWarehouse(OTHER_WAREHOUSE_LABEL));

    expect(chip).toBeInTheDocument();
    expect(chip.textContent).not.toContain('9799');
  });

  it('조건이 없으면 칩도 없다', () => {
    renderBar();

    expect(screen.getByRole('button', { name: messages.common.search })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: t.filters.chipRemoveStatus }),
    ).not.toBeInTheDocument();
  });
});

describe('GrFilterBar — 선택지의 한계', () => {
  it('기본 기간이 없다는 사실은 입고일 옆 ⓘ 의 설명으로 읽힌다', () => {
    renderBar();

    expect(screen.getByRole('button', { name: t.filters.periodNote })).toBeInTheDocument();
    expect(screen.queryByText(t.filters.periodNote)).not.toBeInTheDocument();
  });
});

describe('GrFilterBar — 전송 중 잠금', () => {
  it('초기화는 처음 조건에서는 없고, 칸을 고치면 나타난다', async () => {
    const { user } = renderBar();

    expect(screen.queryByRole('button', { name: messages.common.reset })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(t.fields.q), 'G');

    expect(screen.getByRole('button', { name: messages.common.reset })).not.toBeDisabled();
  });

  it('전송 중에는 조회와 초기화가 잠기고 조건 칸은 열려 있다', () => {
    renderBar({ isLocked: true, appliedFilters: { ...DEFAULT_FILTERS, q: 'GR-2026' } });

    expect(screen.getByRole('button', { name: messages.common.search })).toBeDisabled();
    expect(screen.getByRole('button', { name: messages.common.reset })).toBeDisabled();
    expect(screen.getByLabelText(t.fields.q)).not.toBeDisabled();
  });

  it('전송 중이 아니면 둘 다 열려 있다', () => {
    renderBar({ appliedFilters: { ...DEFAULT_FILTERS, q: 'GR-2026' } });

    expect(screen.getByRole('button', { name: messages.common.search })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: messages.common.reset })).not.toBeDisabled();
  });
});
