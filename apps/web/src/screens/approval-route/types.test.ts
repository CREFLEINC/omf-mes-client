import { describe, expect, it } from 'vitest';

import { toRouteView } from './types';
import type { ApprovalRoute } from './types';

const route = (patch: Partial<ApprovalRoute> = {}): ApprovalRoute => ({
  approvalRouteId: 9001,
  approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
  isActive: true,
  stepCount: 2,
  inProgressCount: 3,
  ...patch,
});

describe('toRouteView', () => {
  it('선택 필드가 오지 않으면 null로 세운다', () => {
    const view = toRouteView(route());

    expect(view.businessUnitId).toBeNull();
    expect(view.minValue).toBeNull();
    expect(view.maxValue).toBeNull();
  });

  it('명시적인 null도 null이다', () => {
    const view = toRouteView(route({ businessUnitId: null, minValue: null, maxValue: null }));

    expect(view.businessUnitId).toBeNull();
    expect(view.minValue).toBeNull();
    expect(view.maxValue).toBeNull();
  });

  it('0을 빈 값으로 바꾸지 않는다', () => {
    const view = toRouteView(route({ minValue: 0, maxValue: 0 }));

    expect(view.minValue).toBe(0);
    expect(view.maxValue).toBe(0);
  });

  it('필수 필드를 응답 값 그대로 옮긴다', () => {
    const view = toRouteView(
      route({ approvalRouteId: 9002, stepCount: 0, inProgressCount: 0, isActive: false }),
    );

    expect(view).toMatchObject({
      approvalRouteId: 9002,
      approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
      isActive: false,
      stepCount: 0,
      inProgressCount: 0,
    });
  });
});
