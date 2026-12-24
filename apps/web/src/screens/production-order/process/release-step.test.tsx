import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../../test/api-harness';
import type { OrderWorkOrder } from './queries';
import { ReleaseStep, type ReleaseLine } from './release-step';

const workOrder = (id: number): OrderWorkOrder => ({
  workOrderId: id,
  workOrderNo: `SYN-WO-${String(id)}`,
  productionPlanId: 1,
  operationName: '합성 조립',
  orderQty: 100,
  uomId: 1,
  itemId: 11,
  statusCode: 'CONFIRMED',
  priorityNo: 1,
});

const line = (id: number): ReleaseLine => ({
  workOrder: workOrder(id),
  lotSizeText: '50',
  lotSize: 50,
  lotCount: 2,
  error: null,
  touched: false,
});

const renderStep = (props: Partial<Parameters<typeof ReleaseStep>[0]> = {}) =>
  renderWithProviders(
    <ReleaseStep
      lines={[line(1), line(2)]}
      uomLabelOf={() => 'EA'}
      failures={[]}
      revealErrors={false}
      onLotSizeChange={() => undefined}
      {...props}
    />,
  );

describe('배포 확인 단계 — 생산 창고 공장', () => {
  it('배포 작업지시 표는 작업지시 번호 대신 행 번호 · 작업일 · 교대 · 설비 · 금형 열을 둔다(사용자 지시 2026-12-03)', () => {
    renderStep();
    const table = within(screen.getByRole('region', { name: '배포 작업지시' }));
    const headers = table
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace(/drag_indicator$/, ''));
    expect(headers.slice(0, 7)).toEqual(['No', '작업일', '공정', '교대', '설비', '금형', '수량']);
    const first = table.getByRole('button', { name: 'SYN-WO-1 배포 상세' }).closest('tr')!;
    expect(within(first).getAllByRole('cell')[0]).toHaveTextContent('1');
    expect(headers).not.toContain('작업지시 번호');
    expect(table.getByRole('button', { name: 'SYN-WO-1 배포 상세' })).toBeVisible();
    expect(
      within(screen.getByRole('region', { name: '선택 작업지시 배포 상세' })).getByText('SYN-WO-1'),
    ).toBeVisible();
  });
});
