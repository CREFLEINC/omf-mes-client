import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { detailOf, lotRow, READY, ROUTE, workRecordStub, type StubOptions } from './fixtures';
import type { WorkRecordLot } from './forward-contract';
import { SessionProvider } from '../../patterns/session';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { InboundWorkRecordScreen } from './screen';

const t = messages.inboundWorkRecord;
const tf = t.finalizeDialog;

const CLEAN: WorkRecordLot = lotRow(9011, {
  finalizable: true,
  unallocatedQty: 0,
  receivedQty: 300,
  goodsReceivedQty: 300,
  poAllocations: [
    {
      purchaseOrderLineId: 501,
      purchaseOrderNo: 'PO-SYN-0031',
      lineNo: 10,
      orderDate: '2026-10-28',
      erpPurchaseOrderNo: null,
      qty: 300,
      excessQty: 0,
    },
  ],
});

const setup = (row: WorkRecordLot, options: StubOptions = {}) => {
  const stub = workRecordStub({ rows: [row], ...options });
  const { queryClient } = renderWithProviders(
    <SessionProvider>
      <InboundWorkRecordScreen />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch: stub.fetch,
      route: `${ROUTE}&open=${String(row.inboundLotId)}`,
    },
  );
  return { ...stub, user: userEvent.setup(), queryClient };
};

const openFinalize = async (user: ReturnType<typeof userEvent.setup>, row: WorkRecordLot) => {
  const drawer = await screen.findByRole('region', { name: t.detail.label });
  await within(drawer).findByText(row.inboundLotNo);
  await user.click(await within(drawer).findByRole('button', { name: t.detail.finalize }));
  return screen.findByRole('dialog', { name: tf.title });
};

describe('W-01-16 최종 마감', () => {
  it('US8-4 P/O 없음이 남으면 「그 수량은 ERP 로 가지 않습니다」를 확인해야 풀리고 acknowledgeUnallocated 를 보낸다', async () => {
    const { user, recorded } = setup(READY);

    const dialog = await openFinalize(user, READY);
    expect(within(dialog).getByText(tf.receivedQty)).toBeVisible();
    expect(within(dialog).getByText(tf.goodsReceivedQty)).toBeVisible();
    expect(within(dialog).getAllByText(tf.qty('2,050', 'EA'))).toHaveLength(2);
    expect(within(dialog).getByText(tf.unallocatedWarning('175', 'EA'))).toBeVisible();
    expect(within(dialog).getByText(tf.warning)).toBeVisible();
    const confirm = within(dialog).getByRole('button', { name: tf.confirm });
    expect(confirm).toBeDisabled();

    await user.click(within(dialog).getByRole('checkbox', { name: tf.acknowledge }));
    await user.click(confirm);

    expect(await screen.findByText(tf.done(READY.inboundLotNo))).toBeVisible();
    const post = recorded.find((call) => call.method === 'POST');
    expect(post?.url.pathname).toBe('/logistics/inbound-lots/9001:finalize');
    expect(post?.body).toEqual({ versionNo: READY.versionNo, acknowledgeUnallocated: true });
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: t.views.label })).toHaveTextContent(
        t.views.final,
      ),
    );
  });

  it('US8-4 P/O 없음이 없으면 확인란 없이 바로 최종 마감하고 확인 값을 싣지 않는다', async () => {
    const { user, recorded } = setup(CLEAN, {
      finalize: () =>
        jsonResponse({ ...CLEAN, statusCode: 'FINALIZED', finalizedAt: '2026-11-12T03:00:00Z' }),
    });

    const dialog = await openFinalize(user, CLEAN);
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: tf.confirm }));

    expect(await screen.findByText(tf.done(CLEAN.inboundLotNo))).toBeVisible();
    expect(recorded.find((call) => call.method === 'POST')?.body).toEqual({
      versionNo: CLEAN.versionNo,
    });
  });

  it('최종 마감에 성공하면 입고 예정 · 진행 · 미배정 탭과 ERP 발주 캐시도 무효화한다(#388)', async () => {
    const { user, queryClient } = setup(CLEAN, {
      finalize: () =>
        jsonResponse({ ...CLEAN, statusCode: 'FINALIZED', finalizedAt: '2026-11-12T03:00:00Z' }),
    });
    const siblingKeys = [
      ['inbound-schedule', 'list'],
      ['inbound-progress', 'lots', 1],
      ['inbound-unallocated', 'list'],
      ['erp-purchase-order', 'detail', 1],
    ];
    for (const key of siblingKeys) queryClient.setQueryData(key, {});

    const dialog = await openFinalize(user, CLEAN);
    await user.click(within(dialog).getByRole('button', { name: tf.confirm }));
    await screen.findByText(tf.done(CLEAN.inboundLotNo));

    for (const key of siblingKeys) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
  });

  it('US8-4 그사이 P/O 없음이 생겼으면(400 UNALLOCATED_REMAINS) 같은 확인 줄을 띄운다', async () => {
    const { user } = setup(CLEAN, {
      finalize: () =>
        jsonResponse(
          {
            errors: [{ scope: 'screen', code: 'UNALLOCATED_REMAINS', message: '합성 남음' }],
            details: { unallocatedQty: 40 },
          },
          { status: 400 },
        ),
    });

    const dialog = await openFinalize(user, CLEAN);
    await user.click(within(dialog).getByRole('button', { name: tf.confirm }));

    expect(await within(dialog).findByText(tf.unallocatedWarning('40', 'EA'))).toBeVisible();
    expect(within(dialog).getByRole('button', { name: tf.confirm })).toBeDisabled();
  });

  it('US8-4 그사이 막힘이 생겼으면(409) 이유를 띄우고 상세를 다시 읽는다', async () => {
    let calls = 0;
    const blocked = detailOf(CLEAN, {
      finalizable: false,
      finalizeBlockers: [{ code: 'RECEIPT_CANCEL_PENDING', lotNos: ['SYN-LOT-0001'] }],
    });
    const { user, recorded } = setup(CLEAN, {
      details: { [CLEAN.inboundLotId]: blocked },
      finalize: () => {
        calls += 1;
        return jsonResponse(
          {
            errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '합성 막힘' }],
            blockers: [{ code: 'RECEIPT_CANCEL_PENDING', lotNos: ['SYN-LOT-0001'] }],
          },
          { status: 409 },
        );
      },
    });

    blocked.finalizable = true;
    const dialog = await openFinalize(user, CLEAN);
    blocked.finalizable = false;
    const before = recorded.filter(
      (call) => call.url.pathname === '/logistics/inbound-lots/9011',
    ).length;
    await user.click(within(dialog).getByRole('button', { name: tf.confirm }));

    expect(
      await within(dialog).findByText(tf.blocked(t.blockers.RECEIPT_CANCEL_PENDING(1))),
    ).toBeVisible();
    expect(calls).toBe(1);
    expect(
      recorded.filter((call) => call.url.pathname === '/logistics/inbound-lots/9011').length,
    ).toBeGreaterThan(before);
  });

  it('US8-4 다른 사람이 먼저 바꿨으면(409 VERSION_CONFLICT) 안내와 [다시 불러오기]', async () => {
    const { user } = setup(CLEAN, {
      finalize: () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'VERSION_CONFLICT', message: '합성 충돌' }] },
          { status: 409 },
        ),
    });

    const dialog = await openFinalize(user, CLEAN);
    await user.click(within(dialog).getByRole('button', { name: tf.confirm }));

    expect(await within(dialog).findByText(t.errors.conflict)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: t.errors.reload }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: tf.title })).toBeNull());
  });

  describe('외자 P/O 통관번호', () => {
    const tc = messages.erpPurchaseOrder.customs;
    const customsRefusal = () =>
      jsonResponse(
        {
          errors: [
            { scope: 'screen', code: 'CUSTOMS_CLEARANCE_REQUIRED', message: '합성 안내 3번 줄' },
            { scope: 'screen', code: 'CUSTOMS_CLEARANCE_REQUIRED', message: '합성 안내 5번 줄' },
          ],
          details: {
            customsMissing: [
              {
                purchaseOrderLineId: 503,
                erpPurchaseOrderNo: 'PO-SYN-0031',
                lineNo: 3,
                itemCode: 'SYN-ITEM-03',
                itemName: '합성 품목 다',
                result: 'NOT_FOUND',
                candidates: [],
              },
              {
                purchaseOrderLineId: 505,
                erpPurchaseOrderNo: 'PO-SYN-0031',
                lineNo: 5,
                itemCode: 'SYN-ITEM-05',
                itemName: '합성 품목 마',
                result: 'MULTIPLE',
                candidates: [
                  { customsClearanceNo: 'SYN-CC-01', customsClearanceSeq: 5 },
                  { customsClearanceNo: 'SYN-CC-02', customsClearanceSeq: 1 },
                ],
              },
            ],
          },
        },
        { status: 409 },
      );

    it('통관번호가 없어 거절되면 없는 줄은 서버 안내를, 여럿인 줄은 후보 단추를 보인다', async () => {
      const { user } = setup(CLEAN, { finalize: customsRefusal });

      const dialog = await openFinalize(user, CLEAN);
      await user.click(within(dialog).getByRole('button', { name: tf.confirm }));

      expect(await within(dialog).findByText(tf.customsTitle)).toBeVisible();
      expect(within(dialog).getByText('합성 안내 3번 줄')).toBeVisible();
      expect(within(dialog).queryByText('합성 안내 5번 줄')).toBeNull();
      const line = tf.customsLine('PO-SYN-0031', 5);
      expect(
        within(dialog).getByRole('button', { name: tc.selectCandidate(line, 'SYN-CC-01 / 5') }),
      ).toBeVisible();
      expect(
        within(dialog).getByRole('button', { name: tc.selectCandidate(line, 'SYN-CC-02 / 1') }),
      ).toBeVisible();
    });

    it('여럿인 줄만 남았을 때 후보를 고르면 저장하고 다시 최종 마감하라고 알린다', async () => {
      const { user, recorded } = setup(CLEAN, {
        finalize: () =>
          jsonResponse(
            {
              errors: [
                { scope: 'screen', code: 'CUSTOMS_CLEARANCE_REQUIRED', message: '합성 안내' },
              ],
              details: {
                customsMissing: [
                  {
                    purchaseOrderLineId: 505,
                    erpPurchaseOrderNo: 'PO-SYN-0031',
                    lineNo: 5,
                    itemCode: 'SYN-ITEM-05',
                    itemName: '합성 품목 마',
                    result: 'MULTIPLE',
                    candidates: [
                      { customsClearanceNo: 'SYN-CC-01', customsClearanceSeq: 5 },
                      { customsClearanceNo: 'SYN-CC-02', customsClearanceSeq: 1 },
                    ],
                  },
                ],
              },
            },
            { status: 409 },
          ),
        selectCustoms: () =>
          jsonResponse({
            purchaseOrderLineId: 505,
            customsClearanceNo: 'SYN-CC-02',
            customsClearanceSeq: 1,
            customsClearanceFetchedAt: '2026-12-14T01:00:00Z',
          }),
      });

      const dialog = await openFinalize(user, CLEAN);
      await user.click(within(dialog).getByRole('button', { name: tf.confirm }));
      const line = tf.customsLine('PO-SYN-0031', 5);
      await user.click(
        await within(dialog).findByRole('button', {
          name: tc.selectCandidate(line, 'SYN-CC-02 / 1'),
        }),
      );

      expect(await within(dialog).findByText(tf.customsReady)).toBeVisible();
      const put = recorded.find((call) => call.method === 'PUT');
      expect(put?.url.pathname).toBe(
        '/integration/erp-sync/purchase-order-lines/505/customs-clearance',
      );
      expect(put?.body).toEqual({ customsClearanceNo: 'SYN-CC-02', customsClearanceSeq: 1 });
      expect(within(dialog).getByRole('button', { name: tf.confirm })).toBeEnabled();
    });
  });
});
