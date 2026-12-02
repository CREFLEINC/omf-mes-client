import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { planningDaysResponse } from '../../../test/planning-day-fixture';
import { plantToday } from '../../../patterns/plant-time';
import { shiftPlanDate } from './plan-view-model';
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
/** 라인이 둘 — 처음 열 때 라인을 미리 고르지 않는다. */
const twoLines: DistributionTarget = {
  ...orders[0]!,
  lines: [...orders[0]!.lines, { id: 32, name: '라인 2', code: 'L2' }],
};
/** 공장 1 — 교대 주간 41 · 야간 42(각 12시간). */
const planted: DistributionTarget = { ...orders[0]!, plantId: 1 };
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
type Status = 'WORKING' | 'HOLIDAY' | 'PARTIAL' | 'UNDETERMINED';
/** 근무일 — C/T 를 보내면 하루 24시간 ÷ C/T 를 최대 수량으로 답한다(휴일 0). */
const calendar =
  (status: (date: string) => Status = () => 'WORKING') =>
  async (request: Request) => {
    const body = (await request.clone().json()) as {
      targets: { capacity?: { cycleTimeSec: number } }[];
    };
    const data = (await (await planningDaysResponse(request, status)).json()) as {
      items: { days: { statusCode: string }[] }[];
    };
    return jsonResponse({
      items: data.items.map((item, index) => {
        const capacity = body.targets[index]?.capacity;
        return capacity
          ? {
              ...item,
              days: item.days.map((day) => ({
                ...day,
                capacityQty: day.statusCode === 'HOLIDAY' ? 0 : 86_400 / capacity.cycleTimeSec,
              })),
            }
          : item;
      }),
    });
  };
/**
 * 교대 · 다른 ERP W/O 계획(PD-900)을 답하고, 나머지(근무일)는 `fallback` 에 넘긴다.
 */
const server =
  (
    plans: { planDate: string; plannedLineId: number; plannedShiftId: number | null }[] = [],
    fallback: (request: Request) => Promise<Response> = calendar(),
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
const open = async () => {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: '자동 분배' }));
  return user;
};
const chooseLine = async (user: ReturnType<typeof userEvent.setup>, n = 1, line = '라인 1') => {
  await user.click(screen.getByRole('combobox', { name: `조건 ${n} 생산 라인 선택` }));
  await user.click(await screen.findByRole('option', { name: new RegExp(`^${line}`) }));
};
const setQuantity = async (user: ReturnType<typeof userEvent.setup>, n: number, value: string) => {
  const quantity = screen.getByRole('textbox', { name: `조건 ${n} 수량` });
  await user.clear(quantity);
  await user.type(quantity, value);
};
const applyButton = () => screen.getByRole('button', { name: '분배안 적용' });
const today = plantToday();
const tomorrow = shiftPlanDate(today, 1);

describe('자동 분배 — 교대 달력(C안)', () => {
  it('ERP 시작일과 추천 라인을 채우고 닫았다 열어도 조건을 유지한다', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls
        orders={[{ ...orders[0]!, startDate: '2099-11-10', lineId: '31' }]}
        existing={[]}
        disabled={false}
        onApply={apply}
      />,
    );
    const user = await open();
    expect(screen.queryByRole('checkbox', { name: '분배 조건 1 선택' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '일괄 변경' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('조건 1 분배 기간')).toHaveTextContent('2099-11-10');
    expect(screen.getByLabelText('조건 1 분배 기간')).toHaveTextContent('2099-11-16');
    expect(
      screen
        .getByRole('combobox', { name: '조건 1 생산 라인 선택' })
        .closest('.erp-wo-distribution-line-field'),
    ).toHaveTextContent('라인 1');
    await setQuantity(user, 1, '2');
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(screen.queryByRole('dialog', { name: '자동 분배' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    expect(screen.getByRole('textbox', { name: '조건 1 수량' })).toHaveValue('2');
    expect(apply).not.toHaveBeenCalled();
  });

  it('요약은 품목코드를 품목명 앞에 둔다(사용자 지시 2026-12-02)', async () => {
    renderWithProviders(
      <DistributionControls
        orders={[{ ...orders[0]!, orderNo: 'PD-1', itemCode: 'ITEM-9', itemName: '케이스 하판' }]}
        existing={[]}
        disabled={false}
        onApply={vi.fn()}
      />,
    );
    await open();
    expect(screen.getByRole('region', { name: '분배 수량' })).toHaveTextContent(
      /PD-1\s*ITEM-9\s*케이스 하판/,
    );
  });

  it('교대 달력은 생산 라인과 교대를 앞 두 열에 둔다(사용자 지시 2026-12-02)', async () => {
    renderWithProviders(
      <DistributionControls orders={[planted]} existing={[]} disabled={false} onApply={vi.fn()} />,
      { fetch: server() },
    );
    const user = await open();
    await chooseLine(user);
    const table = within(
      await screen.findByRole('region', { name: '교대별 분배 미리보기' }),
    ).getByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((th) => th.textContent);
    expect(headers.slice(0, 2)).toEqual(['생산 라인', '교대']);
    await waitFor(() =>
      expect(within(table).getByRole('rowheader', { name: '라인 1' })).toHaveAttribute(
        'rowspan',
        '2',
      ),
    );
  });

  it('미리보기 단추 없이 조건을 입력하면 교대 달력이 바로 나타나고 분배 수량을 크게 보인다', async () => {
    renderWithProviders(
      <DistributionControls orders={[twoLines]} existing={[]} disabled={false} onApply={vi.fn()} />,
    );
    const user = await open();
    expect(screen.queryByRole('button', { name: '분배 미리보기' })).toBeNull();
    expect(screen.getByText('조건을 모두 입력하면 교대별 분배가 나타납니다.')).toBeVisible();
    expect(applyButton()).toBeDisabled();
    expect(applyButton()).toHaveAccessibleDescription(
      '생산 라인, 분배 기간, 교대, 분배 수량을 모두 입력해 주세요.',
    );
    await chooseLine(user);
    const calendarRegion = screen.getByRole('region', { name: '교대별 분배 미리보기' });
    expect(within(calendarRegion).getByRole('table')).toBeVisible();
    const summary = screen.getByRole('region', { name: '분배 수량' });
    expect(summary).toHaveTextContent('분배 수량 / 미계획 수량');
    expect(summary).toHaveTextContent('3 / 3 EA');
    expect(summary).toHaveTextContent('미분배 0 EA');
    expect(applyButton()).toBeEnabled();
  });

  it('교대는 주야간 모두가 기본이고 하루를 주간 계획과 야간 계획으로 나눠 적용한다', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls
        orders={[{ ...planted, pending: 4 }]}
        existing={[]}
        disabled={false}
        onApply={apply}
      />,
      { fetch: server() },
    );
    const user = await open();
    const shifts = await screen.findByRole('combobox', { name: '조건 1 교대' });
    await waitFor(() => expect(shifts).toHaveTextContent('주야간 모두'));
    await user.click(shifts);
    expect(screen.getByRole('option', { name: '주야간 모두' })).toBeVisible();
    expect(screen.getByRole('option', { name: '주간 08:00~20:00' })).toBeVisible();
    expect(screen.getByRole('option', { name: '야간 20:00~08:00' })).toBeVisible();
    await user.click(screen.getByRole('option', { name: '주야간 모두' }));
    await chooseLine(user);
    await waitFor(() => expect(applyButton()).toBeEnabled());
    await user.click(applyButton());
    expect(apply).toHaveBeenCalledOnce();
    expect(
      (
        apply.mock.calls[0]![0] as {
          planDate: string;
          plannedShiftId: string;
          plannedQty: string;
        }[]
      )
        .map((row) => [row.planDate, row.plannedShiftId, row.plannedQty])
        .sort((a, b) => `${a[0]}${a[1]}`.localeCompare(`${b[0]}${b[1]}`)),
    ).toEqual([
      [today, '41', '1'],
      [today, '42', '1'],
      [tomorrow, '41', '1'],
      [tomorrow, '42', '1'],
    ]);
  });

  it('교대를 하나만 고르면 그 교대에만 분배한다', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls orders={[planted]} existing={[]} disabled={false} onApply={apply} />,
      { fetch: server() },
    );
    const user = await open();
    await chooseLine(user);
    await user.click(await screen.findByRole('combobox', { name: '조건 1 교대' }));
    await user.click(screen.getByRole('option', { name: '야간 20:00~08:00' }));
    await waitFor(() => expect(applyButton()).toBeEnabled());
    await user.click(applyButton());
    expect(
      (apply.mock.calls[0]![0] as { plannedShiftId: string }[]).every(
        (row) => row.plannedShiftId === '42',
      ),
    ).toBe(true);
  });

  it('표준 C/T가 있으면 칸마다 최대 생산 가능 수량을 보이고 교대 시간만큼 채운다', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls
        orders={[{ ...planted, pending: 30, bottleneckCycleTimeSec: 3600 }]}
        existing={[]}
        disabled={false}
        onApply={apply}
      />,
      { fetch: server() },
    );
    const user = await open();
    await chooseLine(user);
    const calendarRegion = await screen.findByRole('region', { name: '교대별 분배 미리보기' });
    await waitFor(() =>
      expect(
        within(calendarRegion).getByRole('textbox', { name: `${today} 라인 1 주간 분배 수량` }),
      ).toHaveValue('12'),
    );
    expect(
      within(calendarRegion).getByRole('textbox', { name: `${today} 라인 1 야간 분배 수량` }),
    ).toHaveValue('12');
    expect(
      within(calendarRegion).getByRole('textbox', { name: `${tomorrow} 라인 1 주간 분배 수량` }),
    ).toHaveValue('6');
    expect(within(calendarRegion).getAllByText('/ 12').length).toBeGreaterThan(2);
    expect(within(calendarRegion).getByRole('list', { name: '가동 시간 기준' })).toHaveTextContent(
      '주간 08:00~20:00 가동 12시간',
    );
    expect(screen.getByRole('textbox', { name: '조건 1 수량' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: '조건 1 기준 수량' })).toHaveValue('1');
    await user.click(applyButton());
    expect(apply.mock.calls[0]![0]).toHaveLength(3);
  });

  it('표준 C/T 동안 기준 수량만큼 만들면 칸 최대 수량도 그만큼 늘어난다(사용자 결정 2026-12-02)', async () => {
    renderWithProviders(
      <DistributionControls
        orders={[{ ...planted, pending: 30, bottleneckCycleTimeSec: 3600, cycleQty: 2 }]}
        existing={[]}
        disabled={false}
        onApply={vi.fn()}
      />,
      { fetch: server() },
    );
    const user = await open();
    await chooseLine(user);
    const calendarRegion = await screen.findByRole('region', { name: '교대별 분배 미리보기' });
    await waitFor(() =>
      expect(
        within(calendarRegion).getByRole('textbox', { name: `${today} 라인 1 주간 분배 수량` }),
      ).toHaveValue('24'),
    );
    expect(
      within(calendarRegion).getByRole('textbox', { name: `${today} 라인 1 야간 분배 수량` }),
    ).toHaveValue('6');
    expect(within(calendarRegion).getAllByText('/ 24').length).toBeGreaterThan(2);
    expect(screen.getByRole('textbox', { name: '조건 1 기준 수량' })).toHaveValue('2');
    expect(within(calendarRegion).getByRole('list', { name: '가동 시간 기준' })).toHaveTextContent(
      '표준 C/T 3,600초/2개',
    );
  });

  it('기준 수량은 이번 분배에서만 고치고 그 조건의 칸 최대 수량에 쓴다(사용자 결정 2026-12-02 「A, B」)', async () => {
    renderWithProviders(
      <DistributionControls
        orders={[{ ...planted, pending: 30, bottleneckCycleTimeSec: 3600, cycleQty: 4 }]}
        existing={[]}
        disabled={false}
        onApply={vi.fn()}
      />,
      { fetch: server() },
    );
    const user = await open();
    await chooseLine(user);
    const calendarRegion = await screen.findByRole('region', { name: '교대별 분배 미리보기' });
    await waitFor(() =>
      expect(within(calendarRegion).getAllByText('/ 48').length).toBeGreaterThan(2),
    );
    const qty = screen.getByRole('textbox', { name: '조건 1 기준 수량' });
    await user.clear(qty);
    await user.type(qty, '3');
    expect(screen.getByText('기본 4')).toBeVisible();
    await waitFor(() =>
      expect(within(calendarRegion).getAllByText('/ 36').length).toBeGreaterThan(2),
    );
    expect(within(calendarRegion).getByRole('list', { name: '가동 시간 기준' })).toHaveTextContent(
      '표준 C/T 3,600초/3개',
    );
    await user.clear(qty);
    await user.type(qty, '0');
    expect(screen.getByRole('alert')).toHaveTextContent('기준 수량은 0보다 큰 수로 입력해 주세요.');
    expect(applyButton()).toBeDisabled();
  });

  it('금형 교체 · 퍼징 시간을 조건 줄에 보이고 이번 분배에서만 고친다(사용자 2026-12-02)', async () => {
    /* 그 라인에서 품목 7 의 전환 시간 — 금형 교체 30분 · 퍼징 15분, 기간 직전 계획은 다른 품목 · 다른 금형. */
    const withChangeover = async (request: Request) => {
      const data = (await (await calendar()(request)).json()) as { items: object[] };
      return jsonResponse({
        items: data.items.map((item) => ({
          ...item,
          changeovers: [
            {
              itemId: 7,
              moldId: null,
              cavityCount: null,
              activeCavityCount: null,
              moldChangeSeconds: 1800,
              purgeSeconds: 900,
            },
          ],
          lastPlanBefore: {
            planDate: shiftPlanDate(today, -1),
            shiftId: 42,
            itemId: 8,
            moldId: 5,
          },
        })),
      });
    };
    renderWithProviders(
      <DistributionControls
        orders={[{ ...planted, itemId: 7, pending: 30, bottleneckCycleTimeSec: 3600 }]}
        existing={[]}
        disabled={false}
        onApply={vi.fn()}
      />,
      { fetch: server([], withChangeover) },
    );
    const user = await open();
    await chooseLine(user);
    const calendarRegion = await screen.findByRole('region', { name: '교대별 분배 미리보기' });
    const moldChange = await screen.findByRole('textbox', { name: '조건 1 금형 교체 시간' });
    const purge = screen.getByRole('textbox', { name: '조건 1 퍼징 시간' });
    expect(moldChange).toHaveValue('30');
    expect(purge).toHaveValue('15');
    /* 첫 칸: (43,200 − 1,800 − 900)초 ÷ 3,600초 = 11.25 → 11. */
    await waitFor(() => expect(within(calendarRegion).getByText('/ 11')).toBeVisible());
    expect(within(calendarRegion).getByText('금형 교체, 퍼징 45분')).toBeVisible();

    await user.clear(moldChange);
    await user.type(moldChange, '0');
    await user.clear(purge);
    await user.type(purge, '0');
    expect(screen.getByText('기본 30')).toBeVisible();
    expect(screen.getByText('기본 15')).toBeVisible();
    await waitFor(() => expect(within(calendarRegion).queryByText('/ 11')).toBeNull());
    expect(within(calendarRegion).queryByText(/퍼징/)).toBeNull();

    await user.clear(purge);
    await user.type(purge, '1500');
    expect(screen.getByRole('alert')).toHaveTextContent(
      '금형 교체와 퍼징 시간은 0~1440 사이의 정수(분)로 입력해 주세요.',
    );
    expect(applyButton()).toBeDisabled();
  });

  it('최대 수량이 모자라면 못 넣은 수량과 까닭을 보이고 적용을 막는다', async () => {
    renderWithProviders(
      <DistributionControls
        orders={[{ ...planted, pending: 400, bottleneckCycleTimeSec: 3600 }]}
        existing={[]}
        disabled={false}
        onApply={vi.fn()}
      />,
      { fetch: server() },
    );
    const user = await open();
    await chooseLine(user);
    /* 7일 × 24시간 ÷ 1시간 = 168 EA. */
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      '기간 안 최대 생산 가능 수량이 168 EA라 232 EA를 분배하지 못했습니다.',
    );
    expect(alert).toHaveTextContent('분배 기간을 늘리거나 생산 라인을 추가해 주세요.');
    expect(applyButton()).toBeDisabled();
    expect(screen.getByRole('region', { name: '분배 수량' })).toHaveTextContent('미분배 232 EA');
  });

  it('분배 수량이 미계획 수량을 넘으면 라인별 수량을 더한 식으로 까닭을 보이고 적용을 막는다', async () => {
    renderWithProviders(
      <DistributionControls orders={[twoLines]} existing={[]} disabled={false} onApply={vi.fn()} />,
    );
    const user = await open();
    await chooseLine(user);
    await user.click(screen.getByRole('button', { name: '생산 라인 추가' }));
    await chooseLine(user, 2, '라인 2');
    await setQuantity(user, 2, '2');
    expect(screen.getByRole('alert')).toHaveTextContent(
      '분배 수량이 미계획 수량보다 2 EA 많습니다.',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('라인 1 3 EA + 라인 2 2 EA = 5 EA');
    expect(screen.getByRole('region', { name: '분배 수량' })).toHaveTextContent('초과 2 EA');
    expect(applyButton()).toBeDisabled();
    expect(applyButton()).toHaveAccessibleDescription('분배 수량이 미계획 수량보다 2 EA 많습니다.');
  });

  it('칸에서 수량을 고치면 그 값으로 적용하고 미계획 수량을 넘으면 막는다', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls orders={orders} existing={[]} disabled={false} onApply={apply} />,
    );
    const user = await open();
    await chooseLine(user);
    const first = screen.getByRole('textbox', { name: `${today} 라인 1 하루 전체 분배 수량` });
    expect(first).toHaveValue('1');
    await user.clear(first);
    await user.type(first, '2');
    expect(screen.getByRole('alert')).toHaveTextContent(
      '분배 수량이 미계획 수량보다 1 EA 많습니다.',
    );
    expect(applyButton()).toBeDisabled();
    await user.clear(first);
    await user.type(first, '0');
    expect(screen.getByRole('region', { name: '분배 수량' })).toHaveTextContent('미분배 1 EA');
    await user.click(applyButton());
    const drafts = apply.mock.calls[0]![0] as {
      planDate: string;
      plannedQty: string;
      planDateSourceCode?: string;
    }[];
    expect(drafts.map((row) => row.plannedQty)).toEqual(['1', '1']);
    expect(drafts.map((row) => row.planDate)).not.toContain(today);
  });

  it('이 화면의 계획이 있는 칸은 계획 있음으로 보이고 건너뛴다', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls
        orders={orders}
        existing={[
          { owner: 'A', planDate: today, plannedLineId: '31', plannedShiftId: '', plannedQty: '1' },
        ]}
        disabled={false}
        onApply={apply}
      />,
    );
    const user = await open();
    await chooseLine(user);
    const calendarRegion = screen.getByRole('region', { name: '교대별 분배 미리보기' });
    expect(within(calendarRegion).getByText('계획 있음')).toBeVisible();
    expect(within(calendarRegion).getByText('ERP W/O A / 품목 A')).toBeVisible();
    await user.click(applyButton());
    const drafts = apply.mock.calls[0]![0] as { planDate: string }[];
    expect(drafts.map((row) => row.planDate)).not.toContain(today);
  });

  it('다른 ERP W/O 계획이 찬 교대 칸은 그 번호를 보이고 같은 날 다른 교대는 채운다', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls
        orders={[planted]}
        orderIds={[101]}
        existing={[]}
        disabled={false}
        onApply={apply}
      />,
      { fetch: server([{ planDate: today, plannedLineId: 31, plannedShiftId: 41 }]) },
    );
    const user = await open();
    await chooseLine(user);
    expect(await screen.findByText('PD-900')).toBeVisible();
    await waitFor(() => expect(applyButton()).toBeEnabled());
    await user.click(applyButton());
    const drafts = apply.mock.calls[0]![0] as { planDate: string; plannedShiftId: string }[];
    expect(drafts.some((row) => row.planDate === today && row.plannedShiftId === '41')).toBe(false);
    expect(drafts.some((row) => row.planDate === today && row.plannedShiftId === '42')).toBe(true);
  });

  it('휴일은 빗금 칸으로 보이고 휴일 포함을 켜면 그날도 채운다', async () => {
    const holiday = (date: string) => (date === tomorrow ? 'HOLIDAY' : 'WORKING');
    renderWithProviders(
      <DistributionControls
        orders={[{ ...planted, pending: 6 }]}
        existing={[]}
        disabled={false}
        onApply={vi.fn()}
      />,
      { fetch: server([], calendar(holiday)) },
    );
    const user = await open();
    await chooseLine(user);
    const calendarRegion = await screen.findByRole('region', { name: '교대별 분배 미리보기' });
    await waitFor(() => expect(within(calendarRegion).getAllByText('휴일')).toHaveLength(2));
    await user.click(screen.getByRole('checkbox', { name: '조건 1 휴일 포함' }));
    await waitFor(() => expect(within(calendarRegion).queryAllByText('휴일')).toHaveLength(0));
    expect(
      within(calendarRegion).getByRole('textbox', { name: `${tomorrow} 라인 1 주간 분배 수량` }),
    ).toHaveValue('1');
  });

  it('적용하면 계획을 한 번만 추가하고 다시 열면 적용할 조건이 없다', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls orders={orders} existing={[]} disabled={false} onApply={apply} />,
    );
    const user = await open();
    await chooseLine(user);
    expect(apply).not.toHaveBeenCalled();
    await user.click(applyButton());
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0]?.[0]).toHaveLength(3);
    expect(screen.queryByRole('dialog', { name: '자동 분배' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    expect(screen.getByText('반영됨')).toBeVisible();
    expect(applyButton()).toBeDisabled();
  });

  it('조건을 바꾸면 편집 상태를 알리고 조건 초기화로 되돌린다', async () => {
    const dirty = vi.fn();
    renderWithProviders(
      <DistributionControls
        orders={[twoLines]}
        existing={[]}
        disabled={false}
        onApply={() => {}}
        onDirtyChange={dirty}
      />,
    );
    const user = await open();
    await chooseLine(user);
    expect(dirty).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole('button', { name: '조건 초기화' }));
    expect(dirty).toHaveBeenLastCalledWith(false);
    expect(screen.getByText('조건을 모두 입력하면 교대별 분배가 나타납니다.')).toBeVisible();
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
    expect(within(dialog).getByRole('heading', { name: '교대' })).toBeVisible();
    expect(within(dialog).getByRole('heading', { name: '최대 생산 가능 수량' })).toBeVisible();
    expect(dialog).toHaveTextContent(
      '라인에 앞 계획이 없거나 시간을 0으로 두면 빼지 않습니다. 기본값은 품목·BOM 정보의 설비·금형 탭에서 정하고, 분배 조건에서 이번 분배만 고칠 수 있습니다.',
    );
    expect(screen.getByRole('button', { name: '자동 분배' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(apply).not.toHaveBeenCalled();
    expect(dirty).not.toHaveBeenCalledWith(true);
    await user.click(within(dialog).getAllByRole('button', { name: '닫기' }).at(-1)!);
    expect(screen.queryByRole('dialog', { name: '자동 분배 도움말' })).toBeNull();
  });
});

describe('여러 ERP W/O', () => {
  const two = [...orders, { ...orders[0]!, id: 'B', label: 'ERP W/O B / 품목 B' }];

  it('ERP W/O를 고르면 그 조건만 표에 보이고 전체 선택은 모든 조건을 고른다', async () => {
    renderWithProviders(
      <DistributionControls orders={two} existing={[]} disabled={false} onApply={vi.fn()} />,
    );
    const user = await open();
    expect(screen.getByRole('heading', { name: 'ERP W/O A / 품목 A 분배 조건' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: '조건 1 수량' })).toBeVisible();
    expect(screen.queryByRole('textbox', { name: '조건 2 수량' })).toBeNull();
    const secondOrder = screen.getByRole('row', { name: 'ERP W/O B / 품목 B 분배 조건' });
    secondOrder.focus();
    await user.keyboard('{Enter}');
    expect(secondOrder).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('textbox', { name: '조건 2 수량' })).toBeVisible();
    const all = screen.getByRole('checkbox', { name: '분배 조건 전체 선택' });
    await user.click(all);
    expect(screen.getByRole('checkbox', { name: '분배 조건 2 선택' })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: '분배 조건 2 선택' }));
    expect(all).toBePartiallyChecked();
  });

  it('공통 조건은 선택한 분배 조건에만 입력한다', async () => {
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
    const user = await open();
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

  it('공통 휴일 설정은 선택한 조건만 바꾸며 기간은 유지한다', async () => {
    renderWithProviders(
      <DistributionControls orders={two} existing={[]} disabled={false} onApply={() => {}} />,
    );
    const user = await open();
    await user.click(screen.getByRole('checkbox', { name: '분배 조건 1 선택' }));
    await user.click(screen.getByRole('button', { name: '일괄 변경' }));
    await user.click(screen.getByRole('combobox', { name: '공통 휴일 편성' }));
    await user.click(screen.getByRole('option', { name: /^포함$/ }));
    await user.click(screen.getByRole('button', { name: '적용' }));
    expect(screen.getByRole('checkbox', { name: '조건 1 휴일 포함' })).toBeChecked();
    expect(screen.getByRole('button', { name: '공통 분배 기간' })).toHaveTextContent(
      '변경하지 않음',
    );
    await user.click(screen.getByRole('row', { name: 'ERP W/O B / 품목 B 분배 조건' }));
    expect(screen.getByRole('checkbox', { name: '조건 2 휴일 포함' })).not.toBeChecked();
  });

  it('여러 조건의 분배 수량을 ERP W/O별로 더하고 분배 수량이 없는 대상의 추가를 막는다', async () => {
    renderWithProviders(
      <DistributionControls
        orders={[...orders, { ...orders[0]!, id: 'B', label: 'ERP W/O B', pending: 0 }]}
        existing={[]}
        disabled={false}
        onApply={() => {}}
      />,
    );
    const user = await open();
    await user.click(screen.getByRole('button', { name: '생산 라인 추가' }));
    expect(screen.getByRole('textbox', { name: '조건 2 수량' })).toBeVisible();
    await setQuantity(user, 1, '2');
    await setQuantity(user, 2, '1');
    const row = screen.getByRole('row', { name: 'ERP W/O A / 품목 A 분배 조건' });
    expect(within(row).getAllByRole('cell')[2]).toHaveTextContent('3 EA');
    await user.click(screen.getByRole('row', { name: 'ERP W/O B 분배 조건' }));
    expect(screen.getByText('이 ERP W/O에 분배 조건이 없습니다.')).toBeVisible();
    expect(screen.getByRole('button', { name: '생산 라인 추가' })).toBeDisabled();
  });
});
