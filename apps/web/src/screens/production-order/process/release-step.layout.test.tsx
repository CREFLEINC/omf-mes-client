import { useState } from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { messages } from '@omf-mes/i18n';
import { renderWithProviders } from '../../../test/api-harness';
import { ReleaseStep, toReleaseLines } from './release-step';
import type { OrderWorkOrder } from './queries';
import type { SectionCheck } from './release-checks';

const t = messages.erpWorkOrderFlow.process.release;
const c = t.checks;
const workOrders: OrderWorkOrder[] = [1, 2].map((id) => ({
  workOrderId: id,
  workOrderNo: `WO-${id}`,
  productionPlanId: id,
  operationName: '사출',
  orderQty: 100,
  uomId: 1,
  itemId: 1,
  statusCode: 'PLANNED',
  priorityNo: 1,
}));

describe('배포 대상 상세', () => {
  it('작업지시 선택 변경 시 상세 상단으로 이동하고 최초 로드에는 이동하지 않는다', async () => {
    const previous = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
    const scroll = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scroll,
    });
    try {
      const user = userEvent.setup();
      renderWithProviders(
        <ReleaseStep
          lines={toReleaseLines(workOrders, {}, new Map())}
          uomLabelOf={() => 'EA'}
          failures={[]}
          revealErrors={false}
          onLotSizeChange={() => {}}
        />,
      );
      expect(scroll).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'WO-2 배포 상세' }));
      expect(scroll).toHaveBeenCalledWith({ block: 'start', inline: 'nearest', behavior: 'auto' });
      expect(scroll.mock.instances[0]).toBe(
        screen.getByRole('region', { name: '선택 작업지시 배포 상세' }),
      );
    } finally {
      if (previous) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', previous);
      else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    }
  });

  it('목록과 상세를 나란히 둘 때는 고른 작업지시가 바뀌어도 본문을 굴리지 않고 상세만 맨 위로 올린다', async () => {
    const previousScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
    const previousMatch = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    const scroll = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scroll,
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) => ({ matches: true, media: query }),
    });
    try {
      const user = userEvent.setup();
      renderWithProviders(
        <ReleaseStep
          lines={toReleaseLines(workOrders, {}, new Map())}
          uomLabelOf={() => 'EA'}
          failures={[]}
          revealErrors={false}
          onLotSizeChange={() => {}}
        />,
      );
      const detail = screen.getByRole('region', { name: t.view.selectedDetailLabel });
      detail.scrollTop = 120;
      await user.click(screen.getByRole('button', { name: 'WO-2 배포 상세' }));
      expect(scroll).not.toHaveBeenCalled();
      expect(detail.scrollTop).toBe(0);
    } finally {
      if (previousScroll)
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', previousScroll);
      else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
      if (previousMatch) Object.defineProperty(window, 'matchMedia', previousMatch);
      else Reflect.deleteProperty(window, 'matchMedia');
    }
  });

  it('보기 방식 단추는 위 카드 오른쪽에 두고, 고른 작업지시는 상세 격자 표로 보인다', () => {
    renderWithProviders(
      <ReleaseStep
        lines={toReleaseLines(workOrders, {}, new Map())}
        uomLabelOf={() => 'EA'}
        failures={[]}
        revealErrors={false}
        onLotSizeChange={() => {}}
        planDateOf={() => '2026-12-16'}
      />,
    );
    const list = within(screen.getByRole('region', { name: t.view.targets }));
    expect(list.getByRole('heading', { name: t.view.targets })).toBeVisible();
    const effects = within(
      screen.getByRole('region', { name: messages.screenPatterns.effectList.title(t.task) }),
    );
    for (const name of ['좌우', '상하', '목록 접기', '상세 접기']) {
      expect(effects.getByRole('button', { name })).toBeVisible();
      expect(list.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.getByRole('separator', { name: '목록과 상세 폭 나누기' })).toBeInTheDocument();

    const detail = within(screen.getByRole('region', { name: t.view.selectedDetailLabel }));
    expect(detail.getByText(t.view.cancel.workOrder, { selector: 'dt' })).toBeVisible();
    expect(detail.getByText('WO-1', { selector: 'dd' })).toBeVisible();
    expect(detail.getByText('100 EA', { selector: 'dd' })).toBeVisible();
    expect(detail.getByText(t.planDate, { selector: 'dt' })).toBeVisible();
    expect(detail.getByText('2026-12-16', { selector: 'dd' })).toBeVisible();
    expect(detail.queryByRole('table')).toBeNull();
  });

  it('배포 완료 조회에서 안내만 반복하는 LOT 열은 표시하지 않는다', () => {
    renderWithProviders(
      <ReleaseStep
        readOnly
        lines={toReleaseLines(workOrders, {}, new Map())}
        uomLabelOf={() => 'EA'}
        failures={[]}
        revealErrors={false}
        onLotSizeChange={() => {}}
      />,
    );
    expect(screen.queryByText('배포 결과에서 확인')).toBeNull();
    expect(screen.queryByRole('columnheader', { name: /^LOT$/ })).toBeNull();
  });
  it('행을 선택하면 해당 상세만 표시하고 전체 배포 범위는 유지한다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ReleaseStep
        lines={toReleaseLines(
          workOrders,
          {},
          new Map([
            [1, 25],
            [2, 50],
          ]),
        )}
        uomLabelOf={() => 'EA'}
        failures={[]}
        revealErrors={false}
        onLotSizeChange={() => {}}
        materialReview={(id) => <p>선택 자재 {id}</p>}
      />,
    );
    const detail = screen.getByRole('region', { name: '선택 작업지시 배포 상세' });
    expect(within(detail).getByText('선택 자재 1')).toBeVisible();
    expect(within(detail).queryByText('선택 자재 2')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'WO-2 배포 상세' }));
    expect(within(detail).getByText('선택 자재 2')).toBeVisible();
    expect(within(detail).queryByText('선택 자재 1')).toBeNull();
    expect(within(detail).getByText('WO-2', { selector: 'dd' })).toBeVisible();
    expect(screen.getByText(t.count(2))).toBeVisible();
    expect(screen.getByText(t.effects.lotsValue(6))).toBeVisible();
  });
  it('LOT 입력 없이 품목 기본값의 생성 수와 전체 배포 범위를 유지한다', async () => {
    const user = userEvent.setup();
    const Harness = () => {
      const [sizes, setSizes] = useState<Record<number, string>>({});
      return (
        <ReleaseStep
          lines={toReleaseLines(
            workOrders,
            sizes,
            new Map([
              [1, 25],
              [2, 50],
            ]),
          )}
          uomLabelOf={() => 'EA'}
          failures={[]}
          revealErrors={false}
          onLotSizeChange={(id, value) => setSizes((current) => ({ ...current, [id]: value }))}
        />
      );
    };
    renderWithProviders(<Harness />);
    expect(screen.getByText(t.count(2))).toBeVisible();
    expect(screen.getByText(t.effects.statusValue(2))).toBeVisible();
    expect(screen.getByRole('region', { name: '배포 작업지시' })).toBeVisible();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByText(t.effects.lotsValue(6))).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'WO-2 배포 상세' }));
    expect(screen.getByRole('button', { name: 'WO-2 배포 상세' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByText(t.effects.lotsValue(6))).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'WO-1 배포 상세' }));
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('LOT 크기가 정해지지 않았을 때 생성 LOT 수를 0으로 단정하지 않는다', () => {
    renderWithProviders(
      <ReleaseStep
        lines={toReleaseLines(workOrders, {}, new Map())}
        uomLabelOf={() => 'EA'}
        failures={[]}
        revealErrors={false}
        onLotSizeChange={() => {}}
      />,
    );
    expect(screen.getByText(t.effects.lotsPending)).toBeVisible();
    expect(screen.queryByText(t.effects.lotsValue(0))).not.toBeInTheDocument();
  });

  it('확인이 필요한 작업지시를 목록의 확인 칸과 건수로 보이고, 상세는 모든 줄을 펼친 채로 연다', async () => {
    const user = userEvent.setup();
    const checkOf = (id: number): SectionCheck =>
      id === 1
        ? { state: 'warn', summary: [c.materialKinds(4)], alerts: [c.materialShort(1)] }
        : { state: 'ok', summary: [c.materialKinds(2)] };
    renderWithProviders(
      <ReleaseStep
        lines={toReleaseLines(workOrders, {}, new Map())}
        uomLabelOf={() => 'EA'}
        failures={[]}
        revealErrors={false}
        onLotSizeChange={() => {}}
        materialReview={(id) => <p>선택 자재 {id}</p>}
        materialCheckOf={checkOf}
      />,
    );
    expect(screen.getByText(t.needsCheck(1))).toBeVisible();
    const first = screen.getByRole('button', { name: 'WO-1 배포 상세' }).closest('tr')!;
    const second = screen.getByRole('button', { name: 'WO-2 배포 상세' }).closest('tr')!;
    expect(
      within(first).getByRole('img', { name: `${c.columns.material} ${c.warn}` }),
    ).toBeVisible();
    expect(
      within(second).getByRole('img', { name: `${c.columns.material} ${c.ok}` }),
    ).toBeVisible();
    expect(within(first).getByRole('img', { name: `${c.columns.plan} ${c.ok}` })).toBeVisible();

    const detail = within(screen.getByRole('region', { name: '선택 작업지시 배포 상세' }));
    const material = () => detail.getByRole('button', { name: new RegExp(c.material) });
    expect(material()).toHaveAttribute('aria-expanded', 'true');
    expect(material()).toHaveTextContent(c.materialShort(1));
    expect(detail.getByText('선택 자재 1')).toBeVisible();
    expect(detail.getByRole('button', { name: new RegExp(c.plan) })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    await user.click(second);
    expect(material()).toHaveAttribute('aria-expanded', 'true');
    expect(material()).not.toHaveTextContent(c.materialKinds(2));
    expect(detail.getByText('선택 자재 2')).toBeVisible();
    await user.click(material());
    expect(material()).toHaveTextContent(c.materialKinds(2));
    expect(detail.queryByText('선택 자재 2')).toBeNull();
    await user.click(first);
    expect(material()).toHaveAttribute('aria-expanded', 'false');
    expect(detail.queryByText('선택 자재 1')).toBeNull();
  });

  it('자재가 없는 작업지시는 회색 「대상 없음」 표시와 칩 하나만 두고 펼치지 않는다', () => {
    renderWithProviders(
      <ReleaseStep
        lines={toReleaseLines(workOrders, {}, new Map())}
        uomLabelOf={() => 'EA'}
        failures={[]}
        revealErrors={false}
        onLotSizeChange={() => {}}
        materialReview={(id) => <p>선택 자재 {id}</p>}
        materialCheckOf={() => ({ state: 'none', summary: [c.materialNone] })}
      />,
    );
    const first = screen.getByRole('button', { name: 'WO-1 배포 상세' }).closest('tr')!;
    expect(
      within(first).getByRole('img', { name: `${c.columns.material} ${c.none}` }),
    ).toBeVisible();
    const detail = within(screen.getByRole('region', { name: '선택 작업지시 배포 상세' }));
    expect(detail.getByText(c.materialNone)).toBeVisible();
    expect(detail.queryByRole('button', { name: new RegExp(c.material) })).toBeNull();
    expect(detail.queryByText('선택 자재 1')).toBeNull();
    expect(screen.queryByText(t.needsCheck(1))).toBeNull();
    expect(screen.queryByText(t.needsCheck(2))).toBeNull();
  });

  it('계획일이 지난 작업지시는 계획 칸이 확인 필요다 — 배포한 뒤에는 따지지 않는다', () => {
    const props = {
      lines: toReleaseLines(workOrders, {}, new Map()),
      uomLabelOf: () => 'EA',
      failures: [],
      revealErrors: false,
      onLotSizeChange: () => {},
      planDateOf: (planId: number) => (planId === 1 ? '2000-01-01' : null),
    };
    const { unmount } = renderWithProviders(<ReleaseStep {...props} />);
    const first = screen.getByRole('button', { name: 'WO-1 배포 상세' }).closest('tr')!;
    expect(within(first).getByRole('img', { name: `${c.columns.plan} ${c.warn}` })).toBeVisible();
    expect(screen.getByText(c.planPast)).toBeVisible();
    expect(screen.getByText(t.needsCheck(1))).toBeVisible();
    unmount();

    renderWithProviders(<ReleaseStep {...props} readOnly />);
    expect(screen.queryByText(t.needsCheck(1))).toBeNull();
    expect(screen.queryByText(c.planPast)).toBeNull();
  });
});
