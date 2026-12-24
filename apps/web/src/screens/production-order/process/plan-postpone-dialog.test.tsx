import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PlanPostponePreview } from '@omf-mes/api-client';
import { expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { keepsIdempotencyKey } from './plan-postpone';
import { PlanPostponeButton } from './plan-postpone-dialog';

const move = (
  id: number,
  version: number,
  extra: Partial<PlanPostponePreview['plans'][0]> = {},
) => ({
  productionPlanId: id,
  versionNo: version,
  planNo: `PP-${String(id)}`,
  statusCode: 'CONFIRMED' as const,
  productionOrderId: 10,
  productionOrderNo: 'PO-10',
  erpOrderNo: `ERP-${String(id)}`,
  itemId: 1,
  itemCode: 'ITEM-A',
  itemName: '품목 A',
  plannedShiftId: 1,
  fromDate: '2026-12-18',
  toDate: '2026-12-21',
  workOrderCount: 2,
  releasedWorkOrderCount: 1,
  materialIssued: false,
  dueDate: '2026-12-31',
  dueDateExceeded: false,
  ...extra,
});

const preview = (extra: Partial<PlanPostponePreview> = {}): PlanPostponePreview => ({
  productionLineId: 3,
  workingDays: 2,
  plans: [move(1, 4), move(2, 7, { dueDateExceeded: true, materialIssued: true })],
  stayed: [
    {
      productionPlanId: 3,
      planNo: 'PP-3',
      planDate: '2026-12-19',
      plannedShiftId: 1,
      reasonCode: 'WORK_STARTED',
    },
  ],
  blockers: [],
  ...extra,
});

const open = async (fetch: (request: Request) => Promise<Response>) => {
  const onDone = vi.fn(async () => {});
  renderWithProviders(
    <PlanPostponeButton planId={1} planNo="PP-1" disabled={false} onDone={onDone} />,
    { fetch },
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: '계획 연기' }));
  const dialog = within(screen.getByRole('dialog', { name: 'PP-1 계획 연기' }));
  return { user, dialog, onDone };
};

it('미리 본 계획과 판을 그대로 실어 연기하고, 사유 없이는 연기할 수 없다', async () => {
  const calls: { path: string; idem: boolean; body: unknown }[] = [];
  const { user, dialog, onDone } = await open(async (request) => {
    const path = new URL(request.url).pathname;
    calls.push({ path, idem: request.headers.has('Idempotency-Key'), body: await request.json() });
    if (path.endsWith(':preview-postpone')) return jsonResponse(preview());
    return jsonResponse({
      plans: [
        {
          productionPlanId: 1,
          planNo: 'PP-1',
          fromDate: '2026-12-18',
          toDate: '2026-12-21',
          versionNo: 5,
        },
        {
          productionPlanId: 2,
          planNo: 'PP-2',
          fromDate: '2026-12-18',
          toDate: '2026-12-21',
          versionNo: 8,
        },
      ],
    });
  });

  const days = dialog.getByRole('textbox', { name: /연기할 근무일 수/ });
  await user.clear(days);
  await user.type(days, '2');
  await user.click(dialog.getByRole('button', { name: '미리 보기' }));

  expect(await dialog.findByText('연기할 계획 2건')).toBeVisible();
  expect(dialog.getByText('연기 제외 계획 1건')).toBeVisible();
  expect(dialog.getByText('작업 시작')).toBeVisible();
  expect(dialog.getByText('납기 초과, 자재 출고 완료')).toBeVisible();
  expect(dialog.getByText(/해당 작업지시에 그대로 남습니다/)).toBeVisible();
  expect(calls[0]).toEqual({
    path: '/planning/production-plans/1:preview-postpone',
    idem: false,
    body: { workingDays: 2 },
  });

  const push = dialog.getByRole('button', { name: '연기' });
  expect(push).toBeDisabled();
  await user.type(dialog.getByRole('textbox', { name: /사유/ }), ' 금형 고장 ');
  await user.click(push);

  expect(calls[1]).toEqual({
    path: '/planning/production-plans/1:postpone',
    idem: true,
    body: {
      workingDays: 2,
      reason: '금형 고장',
      plans: [
        { productionPlanId: 1, versionNo: 4 },
        { productionPlanId: 2, versionNo: 7 },
      ],
    },
  });
  expect(onDone).toHaveBeenCalledWith(2);
});

it('미리 본 뒤 계획이 바뀌면 안내하고 다시 미리 본다', async () => {
  let previews = 0;
  const { user, dialog, onDone } = await open(async (request) => {
    if (new URL(request.url).pathname.endsWith(':preview-postpone')) {
      previews += 1;
      return jsonResponse(previews === 1 ? preview() : preview({ plans: [move(1, 9)] }));
    }
    return jsonResponse(
      { code: 'VERSION_CONFLICT', conflictCause: 'user', message: '계획이 바뀌었습니다.' },
      { status: 409 },
    );
  });
  await user.click(dialog.getByRole('button', { name: '미리 보기' }));
  await dialog.findByText('연기할 계획 2건');
  await user.type(dialog.getByRole('textbox', { name: /사유/ }), '금형 고장');
  await user.click(dialog.getByRole('button', { name: '연기' }));

  expect(
    await dialog.findByText(/미리 보기 이후 계획이 변경되어 결과를 새로 불러왔습니다/),
  ).toBeVisible();
  expect(await dialog.findByText('연기할 계획 1건')).toBeVisible();
  expect(previews).toBe(2);
  expect(onDone).not.toHaveBeenCalled();
});

it('처리 중이거나 연결이 끊긴 요청만 같은 Idempotency-Key 로 다시 보낸다', () => {
  expect(keepsIdempotencyKey({ kind: 'network' })).toBe(true);
  expect(
    keepsIdempotencyKey({
      kind: 'conflict',
      cause: 'workerLease',
      code: 'INVALID_STATE',
      message: '',
    }),
  ).toBe(true);
  expect(
    keepsIdempotencyKey({ kind: 'conflict', cause: 'user', code: 'VERSION_CONFLICT', message: '' }),
  ).toBe(false);
  expect(keepsIdempotencyKey({ kind: 'validation', errors: [] })).toBe(false);
});
