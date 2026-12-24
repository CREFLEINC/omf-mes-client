import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { pickDate } from '../../test/date-picker';
import { FilterBar, type FilterBarProps } from './filter-bar';
import type { PendingFilters } from './filters';
import type { DispositionLookup } from './lookups';

vi.mock('../iqc-inspection/item-filter-field', () => ({
  ItemFilterField: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <button
      type="button"
      aria-label="품목 검색"
      data-value={value}
      onClick={() => onChange('5001')}
    >
      {value}
    </button>
  ),
}));

const t = messages.dispositionDecision;

const applied: PendingFilters = {
  from: '2026-07-14',
  to: '2026-08-12',
  itemId: '',
  severityCode: '',
  statusCode: '',
  sourceCode: '',
};

const emptyLookup = (): DispositionLookup => ({
  entries: [],
  truncated: false,
  isError: false,
  isLoading: false,
});
const codes = (pairs: [string, string][]): DispositionLookup => ({
  ...emptyLookup(),
  entries: pairs.map(([value, label]) => ({ value, label, isActive: true })),
});

const baseProps = (): FilterBarProps => ({
  applied,
  defaults: applied,
  severity: emptyLookup(),
  onApply: vi.fn(),
  onReset: vi.fn(),
});

const renderBar = (overrides: Partial<FilterBarProps> = {}) => {
  const props = { ...baseProps(), ...overrides };
  return { ...render(<FilterBar {...props} />), props, user: userEvent.setup() };
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('FilterBar', () => {
  it('기간과 품목을 함께 적용한다', async () => {
    const { props, user } = renderBar();

    await pickDate(user, screen.getByLabelText(t.fields.openedFrom), '2026-08-01');
    await pickDate(user, screen.getByLabelText(t.fields.openedTo), '2026-08-05');
    await user.click(screen.getByRole('button', { name: '품목 검색' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(props.onApply).toHaveBeenCalledWith({
      from: '2026-08-01',
      to: '2026-08-05',
      itemId: '5001',
      severityCode: '',
      statusCode: '',
      sourceCode: '',
    });
  });

  it('초기화는 처음 값에서는 없고, 바꾼 것이 생기면 나타나 누르면 알린다(C-6)', async () => {
    const { props, user } = renderBar();

    expect(screen.queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.click(screen.getByRole('button', { name: '품목 검색' }));
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    expect(props.onReset).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: '품목 검색' })).toHaveAttribute('data-value', '');
  });

  it('접힌 칸에 걸린 조건만 칩이 되고 × 가 그 조건만 풀어 조회한다 — 보이는 칸은 칩으로 겹쳐 적지 않는다', async () => {
    const { props, user } = renderBar({
      applied: { ...applied, itemId: '5001', severityCode: 'CODE-B', sourceCode: 'RETURN' },
      severity: codes([['CODE-B', '합성 심각도 B']]),
    });

    expect(screen.getByText('심각도: 합성 심각도 B')).toBeInTheDocument();
    expect(screen.getByText(`발생 구분: ${t.values.sourceCode.RETURN}`)).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(`^${t.fields.item}: `))).toBeNull();
    expect(
      screen.getAllByRole('button', { name: /./ }).filter((b) => b.closest('.filter-more-chips')),
    ).toHaveLength(2);

    await user.click(
      screen.getByRole('button', { name: messages.common.filterMore.remove('발생 구분') }),
    );

    expect(props.onApply).toHaveBeenCalledWith({
      ...applied,
      itemId: '5001',
      severityCode: 'CODE-B',
      sourceCode: '',
    });
  });

  it('⭐ 원천으로 거른다 — 고른 값이 적용 조건에 실린다', async () => {
    const { props, user } = renderBar();

    await user.click(screen.getByLabelText(t.fields.sourcePick));
    await user.click(screen.getByRole('option', { name: t.values.sourceCode.RETURN }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(props.onApply).toHaveBeenCalledWith(expect.objectContaining({ sourceCode: 'RETURN' }));
  });

  it('기준값이 오면 이름으로 고르고 코드를 적용값에 싣는다', async () => {
    const { props, user } = renderBar({ severity: codes([['CODE-B', '합성 심각도 B']]) });

    await user.click(screen.getByLabelText(t.fields.severityPick));
    await user.click(screen.getByRole('option', { name: '합성 심각도 B' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(props.onApply).toHaveBeenCalledWith(expect.objectContaining({ severityCode: 'CODE-B' }));
  });
});
