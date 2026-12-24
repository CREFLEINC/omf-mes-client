import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { messages } from '@omf-mes/i18n';
import { renderWithProviders } from '../../../test/api-harness';
import { ReleaseStep, toReleaseLines } from './release-step';
import type { OrderWorkOrder } from './queries';

const t = messages.erpWorkOrderFlow.process.release;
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
});
