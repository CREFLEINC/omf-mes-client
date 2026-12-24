import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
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

describe('HandoverPane', () => {
  it('배포 재시도를 누르면 그 줄의 대상을 넘긴다', async () => {
    const { onRelease, user } = renderPane();

    await user.click(screen.getByRole('button', { name: t.retry }));

    expect(onRelease).toHaveBeenCalledWith({
      workOrderId: 7001,
      workOrderNo: 'SYN-WO-0007',
      orderQty: 200,
    });
  });

  it('⛔ 보내지 못한 것은 단언하고, 답을 못 받은 것은 단언하지 않는다', () => {
    renderPane({ failure: { workOrderNo: 'SYN-WO-0007', step: 'notSent' } });
    expect(screen.getByText(t.notSent('SYN-WO-0007'))).toBeInTheDocument();

    renderPane({ failure: { workOrderNo: 'SYN-WO-0007', step: 'unknown' } });
    expect(screen.getByText(t.releaseUnknown('SYN-WO-0007'))).toBeInTheDocument();
  });
});
