import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { HandoverPane, type HandoverPaneProps } from './handover-pane';
import type { WorkOrder } from './types';
import { EMERGENCY_WORK_ORDER_TYPE_CODE } from './work-order-type';

const t = messages.emergencyWorkOrder.handover;

const workOrder = (overrides: Partial<WorkOrder> = {}): WorkOrder => ({
  workOrderId: 7001,
  workOrderNo: 'SYN-WO-0007',
  productionPlanId: 3001,
  routingOperationId: 901,
  itemId: 5001,
  orderQty: 200,
  uomId: 11,
  workOrderTypeCode: EMERGENCY_WORK_ORDER_TYPE_CODE,
  statusCode: 'SYN_CONFIRMED',
  priorityNo: 1,
  remarks: '고객 긴급 요청',
  ...overrides,
});

const renderPane = (overrides: Partial<HandoverPaneProps> = {}) => {
  const onRelease = vi.fn();

  render(
    <HandoverPane
      workOrders={[workOrder()]}
      total={1}
      isError={false}
      releasingId={null}
      releasedNo={null}
      failure={null}
      uomLabel={() => 'EA'}
      onRelease={onRelease}
      {...overrides}
    />,
  );

  return { onRelease, user: userEvent.setup() };
};

const pane = (): HTMLElement | null => screen.queryByRole('region', { name: t.title });

describe('HandoverPane', () => {
  it('⚠ 밀린 것이 없으면 구획을 세우지 않는다 — 「없습니다」도 적지 않는다', () => {
    renderPane({ workOrders: [], total: 0 });

    expect(pane()).not.toBeInTheDocument();
  });

  it('아직 받지 못했으면 세우지 않는다', () => {
    renderPane({ workOrders: undefined, total: undefined });

    expect(pane()).not.toBeInTheDocument();
  });

  it('⛔ 받지 못했으면 그 사실을 알린다 — 「없음」으로 두지 않는다', () => {
    renderPane({ workOrders: undefined, total: undefined, isError: true });

    expect(within(pane() as HTMLElement).getByText(t.loadError)).toBeInTheDocument();
  });

  it('있으면 번호·수량·사유를 보인다', () => {
    renderPane();

    expect(screen.getByRole('cell', { name: 'SYN-WO-0007' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '200 EA' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '고객 긴급 요청' })).toBeInTheDocument();
  });

  it('사유가 비어 있으면 자리만 둔다', () => {
    renderPane({ workOrders: [workOrder({ remarks: '   ' })] });

    expect(screen.getByRole('cell', { name: t.reasonEmpty })).toBeInTheDocument();
  });

  it('⛔ 새로 발행하면 지시가 둘이 된다는 사실을 적는다', () => {
    renderPane();

    expect(within(pane() as HTMLElement).getByText(t.lead)).toBeInTheDocument();
  });

  it('배포 재시도를 누르면 그 줄의 대상을 넘긴다', async () => {
    const { onRelease, user } = renderPane();

    await user.click(screen.getByRole('button', { name: t.retry }));

    expect(onRelease).toHaveBeenCalledWith({
      workOrderId: 7001,
      workOrderNo: 'SYN-WO-0007',
      orderQty: 200,
    });
  });

  it('⛔ 배포가 나가 있는 동안에는 어느 줄도 누를 수 없다', () => {
    renderPane({
      workOrders: [workOrder(), workOrder({ workOrderId: 7002, workOrderNo: 'SYN-WO-0008' })],
      total: 2,
      releasingId: 7001,
    });

    for (const button of screen.getAllByRole('button')) {
      expect(button).toBeDisabled();
    }
  });

  it('배포 중인 줄은 그 사실을 말한다', () => {
    renderPane({ releasingId: 7001 });

    expect(screen.getByRole('button', { name: t.retrying })).toBeInTheDocument();
  });

  it('배포까지 가면 그 번호를 알린다', () => {
    renderPane({ releasedNo: 'SYN-WO-0007' });

    expect(screen.getByText(t.released('SYN-WO-0007'))).toBeInTheDocument();
  });

  it('⛔ 보내지 못한 것은 단언하고, 답을 못 받은 것은 단언하지 않는다', () => {
    renderPane({ failure: { workOrderNo: 'SYN-WO-0007', step: 'notSent' } });
    expect(screen.getByText(t.notSent('SYN-WO-0007'))).toBeInTheDocument();

    renderPane({ failure: { workOrderNo: 'SYN-WO-0007', step: 'unknown' } });
    expect(screen.getByText(t.releaseUnknown('SYN-WO-0007'))).toBeInTheDocument();
  });

  it('⚠ 목록이 잘렸으면 그 사실을 말한다', () => {
    renderPane({ total: 25 });

    expect(screen.getByText(t.truncated(1, 25))).toBeInTheDocument();
  });

  it('잘리지 않았으면 그 안내를 내지 않는다', () => {
    renderPane({ total: 1 });

    expect(screen.queryByText(t.truncated(1, 1))).not.toBeInTheDocument();
  });

  it('품목명이 여기 없다는 사실을 적는다', () => {
    renderPane();

    expect(within(pane() as HTMLElement).getByText(t.itemNotShown)).toBeInTheDocument();
  });

  it('⛔ 구획 제목이 화면에 한 번만 나온다 — 표 이름이 제목을 되풀이하지 않는다', () => {
    renderPane();

    expect(screen.getAllByText(t.title)).toHaveLength(1);
    expect(screen.getByText(t.tableCaption)).toBeInTheDocument();
  });

  it('⛔ 여기서 새로 발행하거나 되돌리는 컨트롤을 두지 않는다', () => {
    renderPane();

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName(t.retry);
  });
});
