import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { planningDaysResponse } from '../../../test/planning-day-fixture';
import { plantToday } from '../../../patterns/plant-time';
import { shiftPlanDate } from './plan-view-model';
import { DistributionControls, type ExistingDraft } from './distribution-controls';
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
    expect(screen.getByLabelText('조건 1 분배 기간')).toHaveTextContent('99.11.10');
    expect(screen.getByLabelText('조건 1 분배 기간')).toHaveTextContent('99.11.16');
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

  it('교대 달력은 생산 라인과 교대를 앞 두 열에 둔다(사용자 지시 2026-12-02)', async () => {
    renderWithProviders(
      <DistributionControls orders={[planted]} existing={[]} disabled={false} onApply={vi.fn()} />,
      { fetch: server() },
    );
    const user = await open();
    await chooseLine(user);
    const table = within(await screen.findByRole('region', { name: '미리보기' })).getByRole(
      'table',
    );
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
    expect(screen.getByRole('option', { name: '주간' })).toBeVisible();
    expect(screen.getByRole('option', { name: '야간' })).toBeVisible();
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
    await user.click(screen.getByRole('option', { name: '야간' }));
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
    const calendarRegion = await screen.findByRole('region', { name: '미리보기' });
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
    expect(within(calendarRegion).getAllByText('/ 12 EA').length).toBeGreaterThan(2);
    expect(within(calendarRegion).queryByRole('list')).toBeNull();
    expect(screen.getByRole('textbox', { name: '조건 1 수량' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: '조건 1 기준 수량' })).toHaveValue('1');
    await user.click(applyButton());
    expect(apply.mock.calls[0]![0]).toHaveLength(3);
  });

  const pickDayMenu = async (user: ReturnType<typeof userEvent.setup>, item: string) => {
    await user.click(await screen.findByRole('button', { name: `${tomorrow} 더보기` }));
    await user.click(screen.getByRole('button', { name: item }));
  };

  it('날짜 메뉴에서 휴일로 지정하면 그날을 비워 다음 날로 넘기고, 해제하면 되돌린다', async () => {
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
    const nextDay = shiftPlanDate(today, 2);
    const qtyOn = (date: string) =>
      screen.getByRole('textbox', { name: `${date} 라인 1 주간 분배 수량` });
    await screen.findByRole('button', { name: `${tomorrow} 더보기` });
    expect(screen.queryByRole('button', { name: '휴일 지정' })).toBeNull();
    await pickDayMenu(user, '휴일 지정');
    expect(screen.queryByRole('button', { name: '휴일 해제' })).toBeNull();
    expect(screen.getByRole('cell', { name: `${tomorrow} 라인 1 휴일` })).toBeVisible();
    expect(qtyOn(nextDay)).toHaveValue('6');
    await pickDayMenu(user, '휴일 해제');
    expect(qtyOn(tomorrow)).toHaveValue('6');
    expect(qtyOn(nextDay)).toHaveValue('');
    await pickDayMenu(user, '휴일 지정');
    await user.click(applyButton());
    expect((apply.mock.calls[0]![0] as { planDate: string }[]).map((row) => row.planDate)).toEqual([
      today,
      today,
      nextDay,
    ]);
  });

  it('원래 휴일인 날짜는 해제해서 분배할 수 있다', async () => {
    renderWithProviders(
      <DistributionControls
        orders={[{ ...planted, pending: 30, bottleneckCycleTimeSec: 3600 }]}
        existing={[]}
        disabled={false}
        onApply={vi.fn()}
      />,
      {
        fetch: server(
          [],
          calendar((date) => (date === tomorrow ? 'HOLIDAY' : 'WORKING')),
        ),
      },
    );
    const user = await open();
    await chooseLine(user);
    expect(await screen.findByRole('cell', { name: `${tomorrow} 라인 1 휴일` })).toBeVisible();
    await pickDayMenu(user, '휴일 해제');
    expect(screen.queryByRole('cell', { name: `${tomorrow} 라인 1 휴일` })).toBeNull();
  });

  it('미분배 수량이 남으면 주황색으로 표시하고, 모두 분배하면 표시를 거둔다', async () => {
    renderWithProviders(
      <DistributionControls
        orders={[{ ...planted, pending: 30, bottleneckCycleTimeSec: 3600 }]}
        existing={[]}
        disabled={false}
        onApply={vi.fn()}
      />,
      { fetch: server() },
    );
    const user = await open();
    await chooseLine(user);
    const quantity = await screen.findByRole('textbox', { name: '조건 1 수량' });
    const left = () => document.querySelector('.dist-summary-left');
    await waitFor(() => expect(left()).not.toHaveClass('has-left'));
    await user.clear(quantity);
    await user.type(quantity, '10');
    await waitFor(() => expect(left()).toHaveClass('has-left'));
    expect(left()).toHaveTextContent('20');
  });

  const BoardWith = ({ initial = [] }: { initial?: ExistingDraft[] }) => {
    const [plans, setPlans] = useState<ExistingDraft[]>(initial);
    const [seq, setSeq] = useState(0);
    const planned = plans.reduce((total, row) => total + Number(row.plannedQty), 0);
    return (
      <>
        <DistributionControls
          orders={[
            { ...planted, pending: Math.max(0, 30 - planned), bottleneckCycleTimeSec: 3600 },
          ]}
          existing={plans}
          disabled={false}
          onApply={(drafts, replace) => {
            setPlans((current) => [
              ...current
                .filter((row) => !replace.remove.some((item) => item.key === row.draftKey))
                .map((row) => {
                  const update = replace.update.find((item) => item.key === row.draftKey);
                  return update ? { ...row, plannedQty: update.plannedQty } : row;
                }),
              ...drafts.map((row, index) => ({ ...row, draftKey: `n${seq + index}` })),
            ]);
            setSeq((current) => current + drafts.length);
          }}
        />
        <output aria-label="편성">
          {plans
            .map((row) => `${row.planDate}/${row.plannedShiftId}/${row.plannedQty}`)
            .sort()
            .join(',')}
        </output>
        <button
          type="button"
          onClick={() =>
            setPlans((current) =>
              current.filter((row) => !(row.planDate === today && row.plannedShiftId === '42')),
            )
          }
        >
          편성 표에서 지우기
        </button>
      </>
    );
  };
  const cellOf = (date: string, shift: string) =>
    screen.getByRole('textbox', { name: `${date} 라인 1 ${shift} 분배 수량` });

  it('칸에 넣은 수량이 LOT 크기 배수가 아니면 안내만 하고 적용은 막지 않는다', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls
        orders={[{ ...orders[0]!, pending: 30, lotSize: 10 }]}
        existing={[]}
        disabled={false}
        onApply={apply}
      />,
    );
    const user = await open();
    await chooseLine(user);
    const first = screen.getByRole('textbox', { name: `${today} 라인 1 하루 전체 분배 수량` });
    expect(first).toHaveValue('10');
    expect(screen.queryByText(/배수가 아닙니다/)).toBeNull();
    await user.clear(first);
    await user.type(first, '7');
    expect(screen.getByText(/LOT 크기 10의 배수가 아닙니다/)).toHaveTextContent(
      '가까운 배수는 10입니다.',
    );
    await user.click(applyButton());
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('적용하면 계획을 한 번만 추가하고, 그 계획을 저장한 뒤 다시 열면 적용할 조건이 없다', async () => {
    const apply = vi.fn();
    const Saved = () => {
      const [plans, setPlans] = useState<ExistingDraft[]>([]);
      return (
        <DistributionControls
          orders={[{ ...orders[0]!, pending: Math.max(0, 3 - plans.length) }]}
          existing={plans}
          disabled={false}
          onApply={(drafts, replace) => {
            apply(drafts, replace);
            setPlans(drafts);
          }}
        />
      );
    };
    renderWithProviders(<Saved />);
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

  it('적용한 줄을 편성 표에서 모두 지우면 다시 열 때 같은 조건으로 새로 센다', async () => {
    const apply = vi.fn();
    renderWithProviders(
      <DistributionControls orders={orders} existing={[]} disabled={false} onApply={apply} />,
    );
    const user = await open();
    await chooseLine(user);
    await user.click(applyButton());
    expect(apply).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    expect(screen.queryByText('반영됨')).toBeNull();
    expect(applyButton()).toBeEnabled();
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
    expect(within(dialog).getByRole('list', { name: '사용 순서' })).toBeVisible();
    expect(within(dialog).getByRole('heading', { name: '미리보기 읽는 법' })).toBeVisible();
    expect(within(dialog).queryByRole('heading', { name: '알아 두기' })).toBeNull();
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
