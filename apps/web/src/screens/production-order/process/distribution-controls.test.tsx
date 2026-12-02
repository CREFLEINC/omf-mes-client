import { useState } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { plantToday } from '../../../patterns/plant-time';
import { DistributionControls } from './distribution-controls';
import type { DistributionTarget } from './segmented-distribution-model';
const orders: DistributionTarget[] = [
  {
    id: 'A',
    label: 'ERP W/O A / 품목 A',
    unit: 'EA',
    pending: 3,
    decimalScale: 0,
    lines: [{ id: 31, name: '라인 1', code: 'L1' }],
  },
];
/**
 * 공장 1 의 교대(주간 41 · 야간 42)와 다른 ERP W/O 계획(라인 · 날 · 교대 겹침 검사)을 답하고, 나머지(근무일)는 `fallback` 에
 * 넘긴다. `plans` 는 ERP W/O 900 의 계획이다 — 번호는 「PD-900」으로 보인다.
 */
const SHIFTS = [
  {
    shiftId: 41,
    plantId: 1,
    shiftCode: 'D',
    shiftName: '주간',
    startTime: '08:00:00',
    endTime: '20:00:00',
    crossesMidnight: false,
    isActive: true,
  },
  {
    shiftId: 42,
    plantId: 1,
    shiftCode: 'N',
    shiftName: '야간',
    startTime: '20:00:00',
    endTime: '08:00:00',
    crossesMidnight: true,
    isActive: true,
  },
];
const withOtherPlans =
  (
    fallback: (request: Request) => Promise<Response>,
    plans: { planDate: string; plannedLineId: number; plannedShiftId: number | null }[] = [],
  ) =>
  async (request: Request) => {
    const url = new URL(request.url);
    const page = (items: unknown[]) =>
      jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    if (request.method !== 'GET') return fallback(request);
    if (url.pathname === '/mdm/shifts') return page(SHIFTS);
    if (url.pathname === '/planning/production-plans')
      return page(
        plans.map((plan, index) => ({
          ...plan,
          productionPlanId: 9000 + index,
          productionOrderId: 900,
          planNo: `PP-${9000 + index}`,
          plannedQty: 10,
          uomId: 1,
          bomId: 1,
          routingId: 1,
          statusCode: 'DRAFT',
          confirmedAt: null,
          remarks: null,
        })),
      );
    if (url.pathname === '/planning/production-orders/900')
      return jsonResponse({
        productionOrderId: 900,
        productionOrderNo: 'PD-900',
        plantId: 1,
        itemId: 1,
        statusCode: 'RECEIVED',
      });
    if (url.pathname === '/mdm/items/1')
      return jsonResponse({ item: { itemCode: 'ITEM-1', itemName: '다른 품목' } });
    if (url.pathname === '/production/work-orders') return page([]);
    throw new Error(url.pathname);
  };
const configure = async () => {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: '자동 분배' }));
  await user.click(screen.getByRole('combobox', { name: '조건 1 생산 라인 선택' }));
  await user.click(await screen.findByRole('option', { name: /^라인 1/ }));
  await user.click(screen.getByRole('button', { name: '분배 미리보기' }));
  return user;
};
describe('분배 조건과 미리보기 적용', () => {
  it('표 머리글에서 전체 선택·해제하고 일부 선택 상태를 표시한다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <DistributionControls
        orders={[...orders, { ...orders[0]!, id: 'B', label: 'ERP W/O B' }]}
        existing={[]}
        disabled={false}
        onApply={() => {}}
      />,
    );
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    const all = screen.getByRole('checkbox', { name: '분배 조건 전체 선택' });
    expect(all).toBeVisible();
    await user.click(all);
    expect(screen.getByRole('checkbox', { name: '분배 조건 1 선택' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'ERP W/O B 전체 선택' })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'ERP W/O B 전체 선택' }));
    expect(all).toBePartiallyChecked();
    await user.click(all);
    expect(all).toBeChecked();
    await user.click(all);
    expect(screen.getByRole('checkbox', { name: '분배 조건 1 선택' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'ERP W/O B 전체 선택' })).not.toBeChecked();
    expect(screen.getByRole('heading', { name: 'ERP W/O A / 품목 A 분배 조건' })).toBeVisible();
  });
  it('ERP 시작일과 추천 라인을 채우고 사용자의 조건 변경은 다시 열어도 유지한다', async () => {
    const user = userEvent.setup();
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls
        orders={[{ ...orders[0]!, startDate: '2099-11-10', lineId: '31' }]}
        existing={[]}
        disabled={false}
        onApply={apply}
      />,
    );
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    expect(screen.queryByRole('checkbox', { name: '분배 조건 1 선택' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '일괄 변경' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('조건 1 분배 기간')).toHaveTextContent('2099-11-10');
    expect(screen.getByLabelText('조건 1 분배 기간')).toHaveTextContent('2099-11-16');
    expect(
      screen
        .getByRole('combobox', { name: '조건 1 생산 라인 선택' })
        .closest('.erp-wo-distribution-line-field'),
    ).toHaveTextContent('라인 1');
    const quantity = screen.getByRole('textbox', { name: '조건 1 수량' });
    await user.clear(quantity);
    await user.type(quantity, '2');
    expect(screen.getByRole('dialog', { name: '자동 분배' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(screen.queryByRole('dialog', { name: '자동 분배' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    expect(screen.getByRole('textbox', { name: '조건 1 수량' })).toHaveValue('2');
    expect(apply).not.toHaveBeenCalled();
  });
  it('날짜별 직접 입력은 날짜 칸이 하나라도 비면 미리보기를 막는다(#360)', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <DistributionControls
        orders={[{ ...orders[0]!, startDate: '2099-11-10', lineId: '31' }]}
        existing={[]}
        disabled={false}
        onApply={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    await user.click(screen.getByRole('combobox', { name: '조건 1 분배 방식' }));
    await user.click(await screen.findByRole('option', { name: '날짜별 직접 입력' }));
    const preview = screen.getByRole('button', { name: '분배 미리보기' });
    const first = screen.getAllByRole('textbox', { name: /^조건 1 \d{4}-\d{2}-\d{2} 수량$/ })[0]!;
    await waitFor(() => expect(preview).toBeEnabled());
    await user.clear(first);
    expect(preview).toBeDisabled();
    await user.type(first, '0');
    expect(preview).toBeEnabled();
  });
  it('조건은 하나만 편집하고 미리보기에서 돌아와도 입력을 유지한다', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls
        orders={[...orders, { ...orders[0]!, id: 'B', label: 'ERP W/O B / 품목 B' }]}
        existing={[]}
        disabled={false}
        onApply={apply}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    expect(screen.getAllByRole('group', { name: /^분배 조건 \d+$/ })).toHaveLength(1);
    const secondOrder = screen.getByRole('row', { name: 'ERP W/O B / 품목 B 분배 조건' });
    secondOrder.focus();
    await user.keyboard('{Enter}');
    expect(secondOrder).toHaveAttribute('aria-current', 'true');
    expect(screen.queryByLabelText('조건 1 수량')).toBeNull();
    const quantity = screen.getByRole('textbox', { name: '조건 2 수량' });
    await user.clear(quantity);
    await user.type(quantity, '2');
    await user.click(screen.getByRole('button', { name: '분배 미리보기' }));
    expect(screen.queryByRole('textbox', { name: '조건 2 수량' })).toBeNull();
    expect(screen.queryByRole('button', { name: '분배 미리보기' })).toBeNull();
    expect(screen.getByRole('region', { name: '분배 미리보기 결과' })).toBeVisible();
    expect(screen.getByRole('table', { name: '날짜와 라인별 결과' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: '분배 조건 수정' }));
    expect(screen.getByRole('textbox', { name: '조건 2 수량' })).toHaveValue('2');
    expect(screen.queryByRole('region', { name: '분배 미리보기 결과' })).toBeNull();
    expect(apply).not.toHaveBeenCalled();
  });
  it('조건과 결과 목록은 페이지로 나누되 적용 수량은 모든 페이지를 포함한다', async () => {
    const apply = vi.fn();
    /* 한 라인의 하루에는 계획 하나 — 대상마다 라인을 달리 둔다. */
    const targets = Array.from({ length: 6 }, (_, i) => ({
      ...orders[0]!,
      id: `P${i}`,
      label: `ERP W/O ${i + 1}`,
      lines: [{ id: 40 + i, name: `라인 ${i + 1}`, code: `L${i + 1}` }],
    }));
    renderWithProviders(
      <DistributionControls orders={targets} existing={[]} disabled={false} onApply={apply} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    expect(screen.queryByRole('button', { name: '조건 6' })).toBeNull();
    await user.click(screen.getByRole('row', { name: 'ERP W/O 6 분배 조건' }));
    expect(screen.getByRole('textbox', { name: '조건 6 수량' })).toHaveValue('3');
    await user.click(screen.getByRole('button', { name: '분배 미리보기' }));
    const table = screen.getByRole('table', { name: '날짜와 라인별 결과' });
    expect(within(table).getAllByRole('textbox')).toHaveLength(10);
    await user.click(screen.getByRole('button', { name: '다음' }));
    expect(within(table).getAllByRole('textbox')).toHaveLength(8);
    await user.click(screen.getByRole('button', { name: '분배안 적용' }));
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0]?.[0]).toHaveLength(18);
  });

  it('도움말은 조건과 계획을 변경하지 않고 열고 닫는다', async () => {
    const user = userEvent.setup();
    const apply = vi.fn();
    const dirty = vi.fn();
    renderWithProviders(
      <DistributionControls
        orders={orders}
        existing={[]}
        disabled={false}
        onApply={apply}
        onDirtyChange={dirty}
      />,
    );
    await user.click(screen.getByRole('button', { name: '자동 분배 도움말' }));
    const dialog = screen.getByRole('dialog', { name: '자동 분배 도움말' });
    expect(within(dialog).getByRole('heading', { name: '균등 배분' })).toBeVisible();
    expect(within(dialog).getByRole('heading', { name: '날짜별 수량' })).toBeVisible();
    expect(within(dialog).getByText('34 EA')).toBeVisible();
    expect(
      within(dialog).getByText(/균등 배분은 기존 휴일 설정을 적용해 휴일을 제외/),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: '자동 분배' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(apply).not.toHaveBeenCalled();
    expect(dirty).not.toHaveBeenCalledWith(true);
    await user.click(within(dialog).getAllByRole('button', { name: '닫기' }).at(-1)!);
    expect(screen.queryByRole('dialog', { name: '자동 분배 도움말' })).toBeNull();
  });

  it('미리보기는 변경을 전송하지 않고 적용 후에만 계획을 추가하며 재실행을 막는다', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls orders={orders} existing={[]} disabled={false} onApply={apply} />,
    );
    const user = await configure();
    expect(apply).not.toHaveBeenCalled();
    expect(screen.getByRole('region', { name: '분배 미리보기 결과' })).toHaveTextContent(
      'ERP W/O A / 품목 A',
    );
    await user.click(screen.getByRole('button', { name: '분배안 적용' }));
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0]?.[0]).toHaveLength(3);
    expect(screen.queryByRole('dialog', { name: '자동 분배' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    expect(screen.getByRole('button', { name: '분배 미리보기' })).toBeDisabled();
  });
  it('이 화면의 계획이 있는 날은 건너뛰고 건너뛴 날을 결과에 알린다(사용자 지시 2026-12-02)', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls
        orders={orders}
        existing={[
          {
            owner: 'A',
            planDate: plantToday(),
            plannedLineId: '31',
            plannedShiftId: '',
            plannedQty: '1',
          },
        ]}
        disabled={false}
        onApply={apply}
      />,
    );
    const user = await configure();
    const result = screen.getByRole('region', { name: '분배 미리보기 결과' });
    expect(within(result).getByText('계획 있는 날 제외 1일')).toBeVisible();
    expect(within(result).getByText(`${plantToday()} ERP W/O A / 품목 A`)).toBeVisible();
    await user.click(screen.getByRole('button', { name: '분배안 적용' }));
    expect(apply).toHaveBeenCalledTimes(1);
    const drafts = apply.mock.calls[0]![0] as { planDate: string }[];
    expect(drafts.map((row) => row.planDate)).not.toContain(plantToday());
  });
  it('미리보기 뒤 대상 수량이 바뀌면 기존 결과를 적용하지 않는다', async () => {
    const apply = vi.fn();
    const Harness = () => {
      const [pending, setPending] = useState(3);
      return (
        <>
          <button onClick={() => setPending(2)}>대상 수량 변경</button>
          <DistributionControls
            orders={[{ ...orders[0]!, pending }]}
            existing={[]}
            disabled={false}
            onApply={apply}
          />
        </>
      );
    };
    renderWithProviders(<Harness />);
    const user = await configure();
    await user.click(screen.getByRole('button', { name: '대상 수량 변경' }));
    expect(
      screen.getByText('계획이나 대상 수량이 바뀌었습니다. 미리보기를 다시 만드세요.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: '분배안 적용' })).toBeDisabled();
    expect(apply).not.toHaveBeenCalled();
  });
  it('적용하지 않은 조건은 취소할 수 있고 편집 상태를 알린다', async () => {
    const dirty = vi.fn();
    renderWithProviders(
      <DistributionControls
        orders={orders}
        existing={[]}
        disabled={false}
        onApply={() => {}}
        onDirtyChange={dirty}
      />,
    );
    const user = await configure();
    expect(dirty).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole('button', { name: '분배 조건 수정' }));
    await user.click(screen.getByRole('button', { name: '조건 초기화' }));
    expect(dirty).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole('region', { name: '분배 미리보기 결과' })).toBeNull();
  });
  it('공통 조건은 선택한 분배 조건에만 입력한다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <DistributionControls
        orders={[
          { ...orders[0]!, startDate: '2027-01-04' },
          {
            ...orders[0]!,
            id: 'B',
            label: 'ERP W/O B / 품목 B',
            lines: [...orders[0]!.lines, { id: 32, code: 'L2', name: '라인 2' }],
          },
        ]}
        existing={[]}
        disabled={false}
        onApply={() => {}}
      />,
    );
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    expect(screen.getByRole('button', { name: '일괄 변경' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: '적용' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: '분배 조건 1 선택' }));
    await user.click(screen.getByRole('button', { name: '일괄 변경' }));
    await user.click(screen.getByRole('combobox', { name: '공통 생산 라인 선택' }));
    await user.click(await screen.findByRole('option', { name: /^라인 1/ }));
    expect(screen.getByRole('button', { name: '공통 분배 기간' })).toHaveTextContent(
      '변경하지 않음',
    );
    await user.click(screen.getByRole('button', { name: '적용' }));
    expect(screen.getByRole('button', { name: '조건 1 분배 기간' })).toHaveTextContent(
      '2027-01-04',
    );
    expect(
      screen
        .getByRole('combobox', { name: '조건 1 생산 라인 선택' })
        .closest('.erp-wo-distribution-line-field'),
    ).toHaveTextContent('라인 1');
    await user.click(screen.getByRole('row', { name: 'ERP W/O B / 품목 B 분배 조건' }));
    expect(
      screen
        .getByRole('combobox', { name: '조건 2 생산 라인 선택' })
        .closest('.erp-wo-distribution-line-field'),
    ).not.toHaveTextContent('라인 1');
  });
});

it('계산 요약은 최종 하루 수량으로 풀어 쓰고 휴일 포함 · 수량이 바뀌면 다시 쓴다', async () => {
  const { planningDaysResponse } = await import('../../../test/planning-day-fixture');
  const user = userEvent.setup();
  renderWithProviders(
    <DistributionControls
      orders={[{ ...orders[0]!, plantId: 1 }]}
      existing={[]}
      disabled={false}
      onApply={() => {}}
    />,
    {
      fetch: (request) =>
        planningDaysResponse(request, (date) =>
          [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay()) ? 'HOLIDAY' : 'WORKING',
        ),
    },
  );
  await user.click(screen.getByRole('button', { name: '자동 분배' }));
  // 7일 중 주말 2일 제외 → 5일, 3 EA 는 앞 3일에 1 EA씩.
  expect(await screen.findByRole('status')).toHaveTextContent(
    '5일에 분배(휴일 2일 제외) · 처음 3일은 하루 1 EA, 나머지 2일은 하루 0 EA',
  );
  await user.click(screen.getByRole('checkbox', { name: '분배 조건 1 휴일 포함' }));
  expect(screen.getByRole('status')).toHaveTextContent(
    '7일에 분배(휴일 2일 포함) · 처음 3일은 하루 1 EA, 나머지 4일은 하루 0 EA',
  );
  await user.click(screen.getByRole('checkbox', { name: '분배 조건 1 휴일 포함' }));
  const quantity = screen.getByRole('textbox', { name: '조건 1 수량' });
  await user.clear(quantity);
  await user.type(quantity, '10');
  expect(screen.getByRole('status')).toHaveTextContent('5일에 분배(휴일 2일 제외) · 하루 2 EA');
});

it('분배 수량이 0인 휴일 행은 숨기고 제외 안내와 합계를 보존한다', async () => {
  const { planningDaysResponse } = await import('../../../test/planning-day-fixture');
  const onApply = vi.fn();
  renderWithProviders(
    <DistributionControls
      orders={[{ ...orders[0]!, plantId: 1 }]}
      existing={[]}
      disabled={false}
      onApply={onApply}
    />,
    {
      fetch: withOtherPlans((request) =>
        planningDaysResponse(request, (date) =>
          [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay()) ? 'HOLIDAY' : 'WORKING',
        ),
      ),
    },
  );
  const user = await configure();
  const resultTable = await screen.findByRole('table', { name: '날짜와 라인별 결과' });
  /* 단건은 휴일 안내를 표 아래 한 줄로(#360). */
  expect(
    within(screen.getByRole('region', { name: '분배 미리보기 결과' })).getByText('휴일 제외 2일'),
  ).toBeVisible();
  expect(screen.queryByRole('button', { name: '조건 초기화' })).not.toBeInTheDocument();
  for (const name of ['기존 수량', '추가 수량', '적용 후 합계']) {
    expect(within(resultTable).getByRole('columnheader', { name })).toBeVisible();
  }
  expect(within(resultTable).queryByText('주말 · 휴일')).not.toBeInTheDocument();
  expect(
    within(resultTable)
      .getAllByRole('textbox')
      .every((input) => Number((input as HTMLInputElement).value) > 0),
  ).toBe(true);
  await user.click(screen.getByRole('button', { name: '분배안 적용' }));
  expect(onApply).toHaveBeenCalledOnce();
  expect(
    onApply.mock.calls[0]![0].every((row: { plannedQty: string }) => Number(row.plannedQty) > 0),
  ).toBe(true);
  expect(
    onApply.mock.calls[0]![0].reduce(
      (sum: number, row: { plannedQty: string }) => sum + Number(row.plannedQty),
      0,
    ),
  ).toBe(3);
});

it('공통 휴일 설정은 선택한 조건만 바꾸며 기간은 유지한다', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <DistributionControls
      orders={[...orders, { ...orders[0]!, id: 'B', label: 'ERP W/O B' }]}
      existing={[]}
      disabled={false}
      onApply={() => {}}
    />,
  );
  await user.click(screen.getByRole('button', { name: '자동 분배' }));
  expect(screen.getByRole('button', { name: '일괄 변경' })).toBeDisabled();
  await user.click(screen.getByRole('checkbox', { name: '분배 조건 1 선택' }));
  await user.click(screen.getByRole('button', { name: '일괄 변경' }));
  await user.click(screen.getByRole('combobox', { name: '공통 휴일 편성' }));
  await user.click(screen.getByRole('option', { name: /^포함$/ }));
  await user.click(screen.getByRole('button', { name: '적용' }));
  expect(screen.getByRole('checkbox', { name: '분배 조건 1 휴일 포함' })).toBeChecked();
  expect(screen.getByRole('button', { name: '공통 분배 기간' })).toHaveTextContent('변경하지 않음');
  await user.click(screen.getByRole('row', { name: 'ERP W/O B 분배 조건' }));
  expect(screen.getByRole('checkbox', { name: '분배 조건 2 휴일 포함' })).not.toBeChecked();
});

it('ERP W/O의 여러 조건을 같은 화면에서 편집하고 분배 수량이 없는 대상의 추가를 막는다', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <DistributionControls
      orders={[...orders, { ...orders[0]!, id: 'B', label: 'ERP W/O B', pending: 0 }]}
      existing={[]}
      disabled={false}
      onApply={() => {}}
    />,
  );
  await user.click(screen.getByRole('button', { name: '자동 분배' }));
  await user.click(screen.getByRole('button', { name: '분배 조건 추가' }));
  expect(screen.getAllByRole('group', { name: /^분배 조건 \d+$/ })).toHaveLength(2);
  await user.clear(screen.getByRole('textbox', { name: '조건 1 수량' }));
  await user.type(screen.getByRole('textbox', { name: '조건 1 수량' }), '2');
  await user.clear(screen.getByRole('textbox', { name: '조건 2 수량' }));
  await user.type(screen.getByRole('textbox', { name: '조건 2 수량' }), '1');
  const row = screen.getByRole('row', { name: 'ERP W/O A / 품목 A 분배 조건' });
  expect(within(row).getAllByRole('cell')[3]).toHaveTextContent('3 EA');
  await user.click(screen.getByRole('row', { name: 'ERP W/O B 분배 조건' }));
  expect(screen.getByText('이 ERP W/O에 분배 조건이 없습니다.')).toBeVisible();
  expect(screen.getByRole('button', { name: '분배 조건 추가' })).toBeDisabled();
});

it('다른 ERP W/O 계획이 있는 라인의 하루는 건너뛰고 그 번호를 알린다(사용자 지시 2026-12-02)', async () => {
  const { planningDaysResponse } = await import('../../../test/planning-day-fixture');
  const onApply = vi.fn();
  renderWithProviders(
    <DistributionControls
      orders={[{ ...orders[0]!, plantId: 1 }]}
      orderIds={[101]}
      existing={[]}
      disabled={false}
      onApply={onApply}
    />,
    {
      fetch: withOtherPlans(
        (request) => planningDaysResponse(request, () => 'WORKING'),
        [
          { planDate: plantToday(), plannedLineId: 31, plannedShiftId: 41 },
          { planDate: plantToday(), plannedLineId: 31, plannedShiftId: 42 },
        ],
      ),
    },
  );
  const user = await configure();
  const result = await screen.findByRole('region', { name: '분배 미리보기 결과' });
  /* 주간(첫 교대)으로 분배한다 — 그날 주간이 찬 것만 건너뛴다. */
  expect(within(result).getByText(`${plantToday()} 주간 PD-900`)).toBeVisible();
  await user.click(screen.getByRole('button', { name: '분배안 적용' }));
  const drafts = onApply.mock.calls[0]![0] as { planDate: string }[];
  expect(drafts.map((row) => row.planDate)).not.toContain(plantToday());
});
