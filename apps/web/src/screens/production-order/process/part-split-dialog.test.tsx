import type { PartDistribution, PartRequirementPlan } from '@omf-mes/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { assemblyBars, PartSplitDialog } from './part-split-dialog';

const plan: PartRequirementPlan = {
  productionPlanId: 1,
  planNo: 'PP-1',
  productionLineId: 7,
  itemId: 1,
  remainingQty: 960,
  expectedStartAt: '2026-12-30T08:00:00+07:00',
  expectedEndAt: '2026-12-30T14:00:00+07:00',
  statusCode: 'SHORT',
  earliestStartAt: null,
  waitMinutes: 0,
  swapPlanIds: [],
  parts: [
    {
      itemId: 10,
      itemCode: 'PART-1',
      itemName: '부품',
      uomCode: 'EA',
      lotSize: 320,
      requiredQty: 960,
      stockQty: 0,
      shortageQty: 960,
      neededAt: null,
      earliestStartAt: null,
      latestStarts: [],
      unknownReasonCode: null,
      supplies: [],
    },
  ],
};

const line = (id: number, qty: number) => ({
  productionLineId: id,
  freeAt: '2026-12-30T00:00:00+07:00',
  selected: qty > 0,
  qty,
  setupStartAt: qty > 0 ? '2026-12-30T00:00:00+07:00' : null,
  startAt: qty > 0 ? '2026-12-30T02:00:00+07:00' : null,
  endAt: qty > 0 ? '2026-12-30T06:00:00+07:00' : null,
  lots: qty > 0 ? [{ qty, readyAt: '2026-12-30T06:00:00+07:00' }] : [],
});

const draft = (lineId: number) => ({
  productionOrderId: 5,
  planDate: '2026-12-30',
  plannedQty: 320,
  uomId: 1,
  bomId: 1,
  routingId: 1,
  plannedLineId: lineId,
  plannedShiftId: 1,
});

const answer = (patch: Partial<PartDistribution> = {}): PartDistribution => ({
  calculatedAt: '2026-12-29T15:00:00+07:00',
  shortageQty: 960,
  lotSize: 320,
  lines: [line(1, 640), line(2, 320), line(3, 0)],
  unneededLineIds: [],
  unplacedQty: 0,
  assembly: { expectedEndAt: '2026-12-30T14:00:00+07:00', waitMinutes: 0, waits: [] },
  orders: [{ productionOrderId: 5, productionOrderNo: 'PO-5', qty: 960 }],
  orderShortageQty: 0,
  drafts: [draft(1), draft(2)],
  ...patch,
});

const open = (save: (count: number) => Response) => {
  const asked: unknown[] = [];
  const saved: { body: unknown; key: string | null }[] = [];
  const onClose = vi.fn();
  renderWithProviders(
    <PartSplitDialog
      pick={{ plan, part: plan.parts[0]! }}
      lineNameOf={(id) => `라인 ${id}`}
      onClose={onClose}
    />,
    {
      fetch: async (request) => {
        const body = (await request.json()) as { lineIds?: number[] };
        if (new URL(request.url).pathname.endsWith(':distribute')) {
          asked.push(body);
          return jsonResponse(
            body.lineIds?.length === 1
              ? answer({
                  lines: [line(1, 0), line(2, 960), line(3, 0)],
                  assembly: {
                    expectedEndAt: '2026-12-30T16:00:00+07:00',
                    waitMinutes: 120,
                    waits: [{ from: '2026-12-30T12:00:00+07:00', to: '2026-12-30T14:00:00+07:00' }],
                  },
                  drafts: [draft(2)],
                })
              : answer(),
          );
        }
        saved.push({ body, key: request.headers.get('Idempotency-Key') });
        return save(saved.length);
      },
    },
  );
  return { asked, saved, onClose, dialog: within(screen.getByRole('dialog')) };
};

it('서버가 고른 라인을 먼저 보이고, 고른 라인이 바뀌면 다시 나눈다', async () => {
  const { asked, dialog } = open(() => jsonResponse({}));
  expect(await dialog.findByRole('checkbox', { name: '라인 1 선택' })).toBeChecked();
  expect(dialog.getByRole('checkbox', { name: '라인 3 선택' })).not.toBeChecked();
  expect(dialog.getByText('조립 대기 없음')).toBeVisible();
  await userEvent.click(dialog.getByRole('checkbox', { name: '라인 1 선택' }));
  expect(await dialog.findByText('조립 대기 2시간')).toBeVisible();
  expect(asked).toEqual([
    { productionPlanId: 1, itemId: 10 },
    { productionPlanId: 1, itemId: 10, lineIds: [2] },
  ]);
  await userEvent.click(dialog.getByRole('checkbox', { name: '라인 2 선택' }));
  expect(dialog.getByText('생산 라인 미선택')).toBeVisible();
  expect(dialog.getByRole('button', { name: '계획 저장' })).toBeDisabled();
  expect(asked).toHaveLength(2);
});

it('초안을 받은 차례대로 한 건씩 저장하고 닫는다', async () => {
  const { saved, onClose, dialog } = open(() => jsonResponse({}));
  await userEvent.click(await dialog.findByRole('button', { name: '계획 2건 저장' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(saved.map((call) => call.body)).toEqual([draft(1), draft(2)]);
  expect(new Set(saved.map((call) => call.key)).size).toBe(2);
});

it('중간에 실패하면 멈추고, 저장한 건수를 알린 뒤 남은 양으로 다시 나눈다', async () => {
  const { asked, saved, onClose, dialog } = open((count) =>
    count === 2
      ? jsonResponse(
          { errors: [{ field: 'planDate', code: 'INVALID', message: '날짜 오류' }] },
          { status: 400 },
        )
      : jsonResponse({}),
  );
  await userEvent.click(await dialog.findByRole('button', { name: '계획 2건 저장' }));
  expect(await dialog.findByText(/계획 2건 중 1건을 저장했습니다/)).toBeVisible();
  await waitFor(() => expect(asked).toHaveLength(2));
  expect(saved).toHaveLength(2);
  expect(onClose).not.toHaveBeenCalled();
});

it('조립 막대를 부품을 기다리는 구간에서 나눈다', () => {
  expect(assemblyBars(0, 100, []).map(({ from, to, kind }) => [from, to, kind])).toEqual([
    [0, 100, 'current'],
  ]);
  expect(assemblyBars(null, 100, [])).toEqual([]);
});
