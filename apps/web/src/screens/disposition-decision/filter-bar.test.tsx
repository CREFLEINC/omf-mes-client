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

const stubLayout = (childWidth: number, rowWidth: number): void => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(childWidth);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(rowWidth);
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('FilterBar', () => {
  it('앞 칸(구분 선택)을 조회 조건 줄 안 첫 칸에 둔다(omf-all-around#511)', () => {
    const { container } = renderBar({ leading: <div data-testid="kind">구분</div> });

    const row = container.querySelector('.filter-bar.disposition-filter');
    expect(row?.firstElementChild).toBe(screen.getByTestId('kind'));
  });

  it('한 줄에 다 안 들어가면 줄바꿈 표시를 달고, 들어가면 달지 않는다(omf-all-around#511)', () => {
    stubLayout(200, 500);
    const narrow = renderBar();
    expect(narrow.container.querySelector('.filter-bar.disposition-filter')).toHaveAttribute(
      'data-wrapped',
      'true',
    );
    narrow.unmount();

    stubLayout(100, 5000);
    const wide = renderBar();
    expect(wide.container.querySelector('.filter-bar.disposition-filter')).not.toHaveAttribute(
      'data-wrapped',
    );
  });

  it('접수 시작일 · 종료일 칸이 따로 선다 — 기간 필수 안내 문구는 두지 않는다(#223)', () => {
    renderBar();

    expect(screen.getByLabelText(t.fields.openedFrom)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.openedTo)).toBeInTheDocument();
    expect(screen.queryByText(t.values.periodRequired)).toBeNull();
  });

  it('값 목록이 없는 코드 칸은 감추지 않고 사유를 붙인다(G-2)', () => {
    renderBar();

    const severity = screen.getByLabelText(t.fields.severityPick);
    expect(severity).toHaveTextContent(t.codePlaceholder);
    expect(severity).toHaveAccessibleDescription(t.codeLock.empty);
  });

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

  it('심각도 · 원천은 「조건 더보기」에 접힌 채로 들어온다 — 걸려 있어도', async () => {
    const { user } = renderBar({
      applied: { ...applied, sourceCode: 'RETURN' },
    });
    const more = screen.getByRole('button', { name: messages.common.filterMore.open });

    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: t.fields.sourcePick })).toBeNull();

    await user.click(more);

    expect(screen.getByLabelText(t.fields.sourcePick)).toBeVisible();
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

  it('펼치면 칸에 값이 보이므로 칩을 거둔다', async () => {
    const { user } = renderBar({ applied: { ...applied, sourceCode: 'RETURN' } });

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));

    expect(screen.queryByText(`발생 구분: ${t.values.sourceCode.RETURN}`)).toBeNull();
  });

  it('적용된 조건이 바뀌면 편집 중 값을 그것으로 맞춘다', () => {
    const props = baseProps();
    const { rerender } = render(<FilterBar {...props} />);

    rerender(<FilterBar {...props} applied={{ ...applied, itemId: '5001' }} />);

    expect(screen.getByRole('button', { name: '품목 검색' })).toHaveAttribute('data-value', '5001');
  });

  it('⭐ 원천으로 거른다 — 고른 값이 적용 조건에 실린다', async () => {
    const { props, user } = renderBar();

    await user.click(screen.getByLabelText(t.fields.sourcePick));
    await user.click(screen.getByRole('option', { name: t.values.sourceCode.RETURN }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(props.onApply).toHaveBeenCalledWith(expect.objectContaining({ sourceCode: 'RETURN' }));
  });

  it('원천 칸은 선택지가 채워져 있다 — 「두 갈래만」 상시 안내는 걷었다(#223)', () => {
    renderBar();

    const source = screen.getByLabelText(t.fields.sourcePick);

    expect(source).not.toHaveAccessibleDescription();
    expect(source).not.toHaveTextContent(t.codePlaceholder);
  });

  it('⛔ 원천에 계약이 열거하지 않은 선택지를 짓지 않는다', async () => {
    const { user } = renderBar();

    await user.click(screen.getByLabelText(t.fields.sourcePick));

    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByRole('option', { name: t.all })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: t.values.sourceCode.PRODUCT })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: t.values.sourceCode.RETURN })).toBeInTheDocument();
  });

  it.each([
    ['조회 중', { isLoading: true }, t.codeLock.loading],
    ['실패', { isError: true }, t.codeLock.failed],
  ])('심각도 기준값이 %s이면 칸을 잠그고 그 사유를 밝힌다(G-2)', (_state, overrides, message) => {
    renderBar({ severity: { ...emptyLookup(), ...overrides } });

    const severity = screen.getByLabelText(t.fields.severityPick);
    expect(severity).toHaveTextContent(t.codePlaceholder);
    expect(severity).toHaveAccessibleDescription(message);
  });

  it('기준값이 오면 이름으로 고르고 코드를 적용값에 싣는다', async () => {
    const { props, user } = renderBar({ severity: codes([['CODE-B', '합성 심각도 B']]) });

    await user.click(screen.getByLabelText(t.fields.severityPick));
    await user.click(screen.getByRole('option', { name: '합성 심각도 B' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(props.onApply).toHaveBeenCalledWith(expect.objectContaining({ severityCode: 'CODE-B' }));
  });

  it('잘려 온 기준값은 고를 수 있되 안내를 단다', () => {
    renderBar({ severity: { ...codes([['CODE-B', '합성 심각도 B']]), truncated: true } });

    expect(screen.getByLabelText(t.fields.severityPick)).toHaveAccessibleDescription(
      t.codeTruncated,
    );
  });
});
