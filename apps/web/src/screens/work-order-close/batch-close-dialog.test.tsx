import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import {
  batchCloseFailureText,
  isBatchCloseInputComplete,
  type BatchCloseTarget,
} from './batch-close';
import { WorkOrderBatchCloseDialog } from './batch-close-dialog';

const t = messages.workOrderClose.batch;

const target = (workOrderId: number, judgment: BatchCloseTarget['judgment']): BatchCloseTarget => ({
  workOrderId,
  workOrderNo: `SYN-WO-${String(workOrderId)}`,
  judgment,
  judgmentLabel: messages.workOrderClose.detailSummary.judgments[judgment],
  achievementLabel: '100%',
});

const detail = (workOrderId: number, judgment: BatchCloseTarget['judgment']) =>
  jsonResponse(
    {
      workOrderId,
      workOrderNo: `SYN-WO-${String(workOrderId)}`,
      productionPlanId: 501,
      routingOperationId: 601,
      itemId: 910001,
      orderQty: 10,
      uomId: 920001,
      workOrderTypeCode: 'NORMAL',
      priorityNo: 1,
      statusCode: 'IN_PROGRESS',
      progress: {
        goodQty: 10,
        defectQty: 0,
        achievementRate: 1,
        varianceQty: 0,
        completionJudgmentCode: judgment,
      },
    },
    { headers: { ETag: `"v-${String(workOrderId)}"` } },
  );

interface Sent {
  workOrderId: number;
  body: unknown;
  ifMatch: string | null;
  key: string | null;
}

const renderDialog = (
  targets: BatchCloseTarget[],
  options: {
    working?: number[];
    serverJudgment?: Record<number, BatchCloseTarget['judgment']>;
    reject?: number[];
  } = {},
) => {
  const sent: Sent[] = [];
  const onClose = vi.fn();
  renderWithProviders(
    <WorkOrderBatchCloseDialog
      targets={targets}
      reasonOptions={[{ value: 'R1', label: '설비 고장' }]}
      onClose={onClose}
    />,
    {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === '/production/work-sessions',
          respond: (request) => {
            const id = Number(new URL(request.url).searchParams.get('workOrderId'));
            const working = options.working?.includes(id) === true;
            return jsonResponse({
              items: working
                ? [
                    {
                      workSessionId: 1,
                      statusCode: 'RUNNING',
                      startedAt: '2026-12-10T08:00:00+07:00',
                    },
                  ]
                : [],
              page: { page: 1, size: 20, total: working ? 1 : 0 },
            });
          },
        },
        {
          match: (request) =>
            request.method === 'GET' &&
            /\/production\/work-orders\/\d+$/.test(new URL(request.url).pathname),
          respond: (request) => {
            const id = Number(new URL(request.url).pathname.split('/').pop());
            const judgment =
              options.serverJudgment?.[id] ??
              targets.find((row) => row.workOrderId === id)!.judgment;
            return detail(id, judgment);
          },
        },
        {
          match: (request) =>
            request.method === 'POST' && new URL(request.url).pathname.endsWith(':close'),
          respond: async (request) => {
            const id = Number(/work-orders\/(\d+):close/.exec(new URL(request.url).pathname)![1]);
            sent.push({
              workOrderId: id,
              body: await request.clone().json(),
              ifMatch: request.headers.get('If-Match'),
              key: request.headers.get('Idempotency-Key'),
            });
            if (options.reject?.includes(id)) {
              return jsonResponse({ code: 'X', message: '서버 거절 문구' }, { status: 409 });
            }
            return jsonResponse({ ...(await detail(id, 'NORMAL').json()), statusCode: 'CLOSED' });
          },
        },
      ]),
    },
  );
  return { sent, onClose };
};

describe('일괄 마감 모델', () => {
  it('미달 초과가 있으면 사유, 미달이 있으면 잔량 처리가 있어야 한다', () => {
    expect(
      isBatchCloseInputComplete([target(1, 'NORMAL')], { reasonCode: '', remainder: null }),
    ).toBe(true);
    expect(
      isBatchCloseInputComplete([target(1, 'OVER')], { reasonCode: '', remainder: null }),
    ).toBe(false);
    expect(
      isBatchCloseInputComplete([target(1, 'OVER')], { reasonCode: 'R1', remainder: null }),
    ).toBe(true);
    expect(
      isBatchCloseInputComplete([target(1, 'UNDER')], { reasonCode: 'R1', remainder: null }),
    ).toBe(false);
    expect(
      isBatchCloseInputComplete([target(1, 'UNDER')], {
        reasonCode: 'R1',
        remainder: 'CARRY_OVER',
      }),
    ).toBe(true);
  });

  it('실패 까닭은 서버 문구가 먼저, 없으면 종류별 문구', () => {
    expect(batchCloseFailureText({ kind: 'network' })).toBe(t.failed.network);
    expect(batchCloseFailureText({ kind: 'conflict', cause: 'USER', message: '' } as never)).toBe(
      t.failed.conflict,
    );
    expect(batchCloseFailureText({ kind: 'http', status: 500, message: '서버 문구' })).toBe(
      '서버 문구',
    );
    expect(batchCloseFailureText({ kind: 'http', status: 500 })).toBe(t.failed.other);
  });
});

describe('WorkOrderBatchCloseDialog', () => {
  it('정상만 고르면 입력 없이 작업지시마다 If-Match 와 새 멱등 키로 마감하고 결과를 보인다', async () => {
    const user = userEvent.setup();
    const { sent, onClose } = renderDialog([target(701, 'NORMAL'), target(702, 'NORMAL')]);
    const dialog = screen.getByRole('dialog', { name: t.dialogTitle(2) });
    expect(within(dialog).queryByText(messages.workOrderClose.input.reason.label)).toBeNull();
    const confirm = await within(dialog).findByRole('button', { name: t.close(2) });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);

    const result = await screen.findByRole('dialog', { name: t.resultTitle });
    expect(sent.map((row) => [row.workOrderId, row.body, row.ifMatch])).toEqual([
      [701, {}, '"v-701"'],
      [702, {}, '"v-702"'],
    ]);
    expect(new Set(sent.map((row) => row.key)).size).toBe(2);
    expect(within(result).getAllByText(t.done)).toHaveLength(2);
    await user.click(within(result).getByRole('button', { name: t.ok }));
    expect(onClose).toHaveBeenCalledWith([]);
  });

  it('작업 중인 작업지시는 빠지고, 미달과 초과는 사유와 잔량 처리를 골라야 마감된다', async () => {
    const user = userEvent.setup();
    const { sent } = renderDialog(
      [target(701, 'UNDER'), target(702, 'OVER'), target(703, 'NORMAL')],
      { working: [703] },
    );
    const dialog = screen.getByRole('dialog', { name: t.dialogTitle(3) });
    expect(await within(dialog).findByText(t.states.working)).toBeVisible();
    expect(within(dialog).getByText(t.excluded(1))).toBeVisible();
    expect(within(dialog).getByText(t.commonInput(1, 1))).toBeVisible();
    const confirm = await within(dialog).findByRole('button', { name: t.close(2) });
    expect(confirm).toBeDisabled();

    await user.click(within(dialog).getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: '설비 고장' }));
    expect(confirm).toBeDisabled();
    await user.click(
      within(dialog).getByRole('radio', {
        name: messages.workOrderClose.input.remainder.WRITE_OFF,
      }),
    );
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    await screen.findByRole('dialog', { name: t.resultTitle });
    expect(sent.map((row) => [row.workOrderId, row.body])).toEqual([
      [701, { remainderDispositionCode: 'WRITE_OFF', reasonCode: 'R1' }],
      [702, { reasonCode: 'R1' }],
    ]);
  });

  it('판정이 바뀐 작업지시와 서버가 거절한 작업지시는 까닭과 함께 남긴다', async () => {
    const user = userEvent.setup();
    const { sent, onClose } = renderDialog(
      [target(701, 'NORMAL'), target(702, 'NORMAL'), target(703, 'NORMAL')],
      { serverJudgment: { 702: 'UNDER' }, reject: [703] },
    );
    const dialog = screen.getByRole('dialog', { name: t.dialogTitle(3) });
    const confirm = await within(dialog).findByRole('button', { name: t.close(3) });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);

    const result = await screen.findByRole('dialog', { name: t.resultTitle });
    expect(sent.map((row) => row.workOrderId)).toEqual([701, 703]);
    expect(within(result).getByText(t.failed.judgmentChanged)).toBeVisible();
    expect(within(result).getByText('서버 거절 문구')).toBeVisible();
    expect(within(result).getByText(t.failedNote)).toBeVisible();
    await user.click(within(result).getByRole('button', { name: t.ok }));
    expect(onClose).toHaveBeenCalledWith([702, 703]);
  });
});
