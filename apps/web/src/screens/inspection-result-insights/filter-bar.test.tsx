import { createApiClient } from '@omf-mes/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ApiClientProvider } from '../../patterns/api-context';
import { pickDate, pickDateRange } from '../../test/date-picker';
import { jsonResponse } from '../../test/api-harness';
import { EMPTY_INSPECTION_INSIGHT_FILTERS } from './filters';
import { InspectionInsightFilterBar } from './filter-bar';

const options = {
  inspectionType: [{ value: 'PQC', label: '공정검사' }],
  process: [{ value: '501', label: '합성 공정' }],
  judgment: [{ value: 'REJECTED', label: '불합격' }],
};

/* 품목 칸(`ItemSelect`)은 펼칠 때 `/mdm/items` 를 부른다 — 한 건만 돌려준다. 다시 그려도 남게 wrapper 로 감싼다. */
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <ApiClientProvider
      client={createApiClient({
        baseUrl: 'http://test.invalid',
        fetch: async () =>
          jsonResponse({
            items: [{ itemId: 101, itemCode: 'ITEM-101', itemName: '합성 품목', isActive: true }],
            page: { page: 1, size: 50, total: 1 },
          }),
      })}
    >
      {children}
    </ApiClientProvider>
  </QueryClientProvider>
);

/** 처음 값 — 화면은 오늘 · 오늘로 연다. */
const TODAY = { ...EMPTY_INSPECTION_INSIGHT_FILTERS, from: '2026-08-31', to: '2026-08-31' };

describe('검사 결과 공통 필터', () => {
  it('기간 전에는 조회를 막고 무관한 rerender에 편집 초안을 보존한다', async () => {
    const user = userEvent.setup();
    const props = {
      appliedFilters: EMPTY_INSPECTION_INSIGHT_FILTERS,
      defaults: TODAY,
      options,
      onSearch: vi.fn(),
      onReset: vi.fn(),
    };
    const { rerender } = render(<InspectionInsightFilterBar {...props} />, { wrapper });

    expect(screen.getByRole('button', { name: '조회' })).toBeDisabled();
    expect(screen.getByText('조회 기간을 선택하세요.')).toBeInTheDocument();
    await pickDate(user, screen.getByLabelText('시작일'), '2026-08-01');
    rerender(
      <InspectionInsightFilterBar
        {...props}
        appliedFilters={{ ...EMPTY_INSPECTION_INSIGHT_FILTERS }}
      />,
    );
    /* 시작일만 고르면 아직 막힌다 — 편집 초안은 다시 그려도 남는다. */
    expect(screen.getByText('기간은 시작일과 종료일을 함께 선택하세요.')).toBeInTheDocument();
    await pickDate(user, screen.getByLabelText('종료일'), '2026-08-31');
    expect(screen.getByRole('button', { name: '조회' })).toBeEnabled();
    expect(screen.getByLabelText('검사 유형')).toHaveTextContent('전체');
    await user.click(screen.getByRole('button', { name: '조회' }));
    expect(props.onSearch).toHaveBeenCalledWith({
      ...EMPTY_INSPECTION_INSIGHT_FILTERS,
      from: '2026-08-01',
      to: '2026-08-31',
    });
  });

  it('윗줄은 시작일 → 종료일 → 검사 유형 → 판정 → LOT 번호, 나머지는 조건 더보기 안이다', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    render(
      <InspectionInsightFilterBar
        appliedFilters={EMPTY_INSPECTION_INSIGHT_FILTERS}
        defaults={TODAY}
        options={options}
        onSearch={onSearch}
        onReset={() => undefined}
      />,
      { wrapper },
    );

    await pickDateRange(
      user,
      screen.getByLabelText('시작일'),
      screen.getByLabelText('종료일'),
      '2026-08-01',
      '2026-08-31',
    );
    // 칸 이름은 대상 이름만 — 「선택 · 검색 · 스캔」을 붙이지 않는다(사용자 2026-12-07 개편 안 A).
    const order = ['시작일', '종료일', '검사 유형', '판정', 'LOT 번호'].map((label) =>
      screen.getByLabelText(label),
    );
    for (let index = 1; index < order.length; index += 1)
      expect(
        order[index - 1]!.compareDocumentPosition(order[index]!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    // LOT 옆 따로 서던 [검색]은 [조회]와 같은 일이라 없다.
    expect(screen.queryByRole('button', { name: '검색' })).toBeNull();
    const toggle = screen.getByRole('button', { name: '조건 더보기' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('checkbox', { name: '최종 회차만', hidden: true })).not.toBeVisible();
    await user.click(toggle);
    for (const [field, option] of [
      ['검사 유형', '공정검사'],
      ['판정', '불합격'],
      ['품목', 'ITEM-101 · 합성 품목'],
      ['공정', '합성 공정'],
      ['교정 상태', '검교정 만료만'],
    ]) {
      await user.click(screen.getByLabelText(field!));
      await user.click(await screen.findByRole('option', { name: option! }));
    }
    await user.click(screen.getByRole('checkbox', { name: '최종 회차만' }));
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onSearch).toHaveBeenCalledWith({
      from: '2026-08-01',
      to: '2026-08-31',
      inspectionTypeCode: 'PQC',
      itemId: '101',
      processId: '501',
      overallJudgmentCode: 'REJECTED',
      lotNo: '',
      finalRoundOnly: false,
      calibrationExpired: 'only',
    });
    expect(screen.queryByText('101')).not.toBeInTheDocument();
  });

  /* 「불량 분석」 탭 — 분석이 쓰지 않는 판정 · LOT 번호 칸이 없다(사용자 지시 2026-12-09 탭 분리). */
  it('불량 분석 탭의 조회 줄에는 판정 · LOT 번호 칸이 없고, 기간이 비면 조회를 막는다', () => {
    render(
      <InspectionInsightFilterBar
        tab="analysis"
        appliedFilters={EMPTY_INSPECTION_INSIGHT_FILTERS}
        defaults={TODAY}
        options={options}
        onSearch={() => undefined}
        onReset={() => undefined}
      />,
      { wrapper },
    );

    expect(screen.getByLabelText('검사 유형')).toBeInTheDocument();
    expect(screen.queryByLabelText('판정')).toBeNull();
    expect(screen.queryByLabelText('LOT 번호')).toBeNull();
    expect(screen.getByRole('button', { name: '조회' })).toBeDisabled();
  });

  /* LOT 번호가 있으면 기간 없이 조회된다 — 바코드 스캐너는 번호 뒤에 Enter 를 보낸다(#217). */
  it('LOT 번호를 넣고 Enter 를 누르면 기간 없이 그 LOT 로 조회하고, 단추는 조회 → 초기화 차례다', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    render(
      <InspectionInsightFilterBar
        appliedFilters={EMPTY_INSPECTION_INSIGHT_FILTERS}
        defaults={TODAY}
        options={options}
        onSearch={onSearch}
        onReset={vi.fn()}
      />,
      { wrapper },
    );

    expect(screen.getByRole('button', { name: '조회' })).toBeDisabled();
    await user.type(screen.getByLabelText('LOT 번호'), 'LOT-0001{Enter}');

    expect(onSearch).toHaveBeenCalledWith(expect.objectContaining({ lotNo: 'LOT-0001', from: '' }));
    const [search, reset] = [
      screen.getByRole('button', { name: '조회' }),
      screen.getByRole('button', { name: '초기화' }),
    ];
    expect(search.compareDocumentPosition(reset) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('「초기화」는 처음 값(오늘 · 오늘)에서는 없고, 바꾼 것이 생기면 나타난다(C-6)', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    render(
      <InspectionInsightFilterBar
        appliedFilters={TODAY}
        defaults={TODAY}
        options={options}
        onSearch={vi.fn()}
        onReset={onReset}
      />,
      { wrapper },
    );

    expect(screen.queryByRole('button', { name: '초기화' })).toBeNull();

    await user.type(screen.getByLabelText('LOT 번호'), 'L');
    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onReset).toHaveBeenCalledOnce();
    /* 치던 값도 처음으로 — 조회에 쓰인 값이 이미 처음 값이면 주소가 바뀌지 않는다. */
    expect(screen.getByLabelText('LOT 번호')).toHaveValue('');
  });

  it('접힌 칸에 걸린 조건은 칩으로 보이고, × 는 그 조건만 풀어 조회한다 — 펼치면 칩을 거둔다', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    const applied = {
      ...TODAY,
      processId: '501',
      calibrationExpired: 'only' as const,
      finalRoundOnly: false,
    };
    render(
      <InspectionInsightFilterBar
        appliedFilters={applied}
        defaults={TODAY}
        options={options}
        onSearch={onSearch}
        onReset={vi.fn()}
      />,
      { wrapper },
    );

    expect(screen.getByRole('button', { name: '조건 더보기' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.getByText('검사 공정: 합성 공정')).toBeInTheDocument();
    expect(screen.getByText('교정 상태: 검교정 만료만')).toBeInTheDocument();
    // 「최종 회차만」을 끈 채 접혀 있으면 「모든 회차」 칩 — × 는 다시 켠다.
    expect(screen.getByText('모든 회차')).toBeInTheDocument();
    /* 보이는 칸(기간 · 검사 유형 · 판정 · LOT)은 칩으로 겹쳐 적지 않는다. */
    expect(screen.queryByText(/^시작일: /)).toBeNull();

    await user.click(screen.getByRole('button', { name: '검사 공정 조건 제거' }));
    expect(onSearch).toHaveBeenCalledWith({ ...applied, processId: '' });
    await user.click(screen.getByRole('button', { name: '최종 회차만 조건 제거' }));
    expect(onSearch).toHaveBeenLastCalledWith({ ...applied, finalRoundOnly: true });

    await user.click(screen.getByRole('button', { name: '조건 더보기' }));
    expect(screen.queryByText('검사 공정: 합성 공정')).toBeNull();
  });
});
