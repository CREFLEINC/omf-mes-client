import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { InterplantReturnDialog } from './interplant-return-dialog';

const t = messages.stockStatus.interplantReturn;

const paged = (items: unknown[]) =>
  jsonResponse({ summary: {}, items, page: { page: 1, size: 200, total: items.length } });

const warehouse = (warehouseId: number, plantId: number, isDefect: boolean) => ({
  warehouseId,
  warehouseCode: `WH-${String(warehouseId)}`,
  warehouseName: `합성 창고 ${String(warehouseId)}`,
  plantId,
  businessUnitId: plantId * 10,
  isDefect,
  isActive: true,
});

const renderDialog = (respondPost: () => Response, sentFromDefect = true) => {
  const posts: Request[] = [];
  const responses: Record<string, () => Response> = {
    '/quality/nonconformances/41': () =>
      jsonResponse({ inspectionRequestId: 701, lots: [{ lotId: 6101, lotNo: 'LOT-R' }] }),
    '/quality/inspection-requests/701': () =>
      jsonResponse({ stockTransferId: 8, fromPlantName: '합성 보낸 공장' }),
    '/logistics/stock-transfers/8': () =>
      jsonResponse({ stockTransfer: { fromWarehouseId: 11 }, lines: [] }),
    '/mdm/warehouses': () =>
      paged([
        warehouse(11, 1, false),
        ...(sentFromDefect ? [warehouse(12, 1, true)] : []),
        warehouse(21, 2, true),
      ]),
    '/inventory/balances': () =>
      paged([
        { lotId: 6101, itemId: 501, uomId: 7, warehouseId: 21, locationId: 31, onHandQty: 40 },
      ]),
    '/mdm/locations': () =>
      paged([{ locationId: 2, isActive: true, systemRoleCode: 'WAREHOUSE_WHOLE' }]),
  };
  const stub = createStubFetch([
    {
      match: (request) => request.method === 'POST',
      respond: (request) => {
        posts.push(request.clone());
        return respondPost();
      },
    },
    {
      match: (request) => new URL(request.url).pathname in responses,
      respond: (request) =>
        responses[new URL(request.url).pathname]?.() ?? jsonResponse({}, { status: 404 }),
    },
  ]);
  const onDone = vi.fn();
  renderWithProviders(
    <InterplantReturnDialog
      decisionId={77}
      nonconformanceId={41}
      onClose={() => undefined}
      onDone={onDone}
    />,
    { fetch: stub },
  );
  return { posts, onDone, user: userEvent.setup() };
};

describe('InterplantReturnDialog', () => {
  it('사번을 넣어야 반송하고, 보낸 공장 불량창고로 처분과 함께 보낸다', async () => {
    const { posts, onDone, user } = renderDialog(() =>
      jsonResponse({ stockTransfer: { stockTransferNo: 'ST-SYN-1' }, lines: [] }, { status: 201 }),
    );

    expect(await screen.findByText('LOT-R')).toBeVisible();
    const submit = screen.getByRole('button', { name: t.submit });
    expect(submit).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: new RegExp(t.workerNo) }), '100027');
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);

    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    const [post] = posts;
    expect(new URL(post?.url ?? 'http://api.test').pathname).toBe('/logistics/stock-transfers');
    expect(post?.headers.get('X-Worker-No')).toBe('100027');
    expect(post?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(await post?.json()).toMatchObject({
      transferTypeCode: 'INTERPLANT_RETURN',
      returnDecisionId: 77,
      fromWarehouseId: 21,
      toWarehouseId: 12,
      lines: [{ lotId: 6101, requestedQty: 40, fromLocationId: 31, toLocationId: 2 }],
    });
  });

  it('보낸 공장에 불량창고가 없으면 이유를 알리고 막는다', async () => {
    renderDialog(() => jsonResponse({}), false);

    expect(await screen.findByText(t.blocked.noDefectWarehouse)).toBeVisible();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
  });

  it('서버가 거절하면 서버 문구를 보이고 창을 닫지 않는다', async () => {
    const { onDone, user } = renderDialog(() =>
      jsonResponse(
        { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '이미 반송한 처분입니다.' }] },
        { status: 400 },
      ),
    );

    await user.type(await screen.findByRole('textbox', { name: new RegExp(t.workerNo) }), '100027');
    const submit = screen.getByRole('button', { name: t.submit });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);

    expect(await screen.findByText('이미 반송한 처분입니다.')).toBeVisible();
    expect(onDone).not.toHaveBeenCalled();
  });
});
