import type {
  WarehouseMovementDetail,
  WarehouseMovementDocument,
  WarehouseMovementDocumentRow,
  WarehouseMovementItem,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { PLANT, SETTINGS, WAREHOUSES } from '../production-warehouse-replenishment/test-fixtures';
import { WarehouseMovementScreen } from './screen';

const t = messages.warehouseMovement;

const ITEM: WarehouseMovementItem = {
  itemId: 601,
  itemCode: 'SYN-IT-1',
  itemName: '합성 커버',
  uomCode: 'EA',
  issuedQty: 180,
  receivedQty: 164,
  issueInTransitQty: 12,
  differenceQty: 4,
  returnedQty: 0,
  returnReceivedQty: 0,
  resultCode: 'QTY_DIFFERENCE',
};

const document = (
  id: number,
  overrides: Partial<WarehouseMovementDocument>,
): WarehouseMovementDocument => ({
  documentTypeCode: 'GOODS_ISSUE',
  documentLineId: id,
  documentNo: `SYN-GI-${String(id)}`,
  businessDate: '2026-12-17',
  directionCode: 'ISSUE',
  carryUnitName: '대차',
  carryUnitCount: 5,
  sentQty: 60,
  receivedQty: 60,
  openDifferenceQty: 0,
  differenceReasonName: null,
  statusCode: 'RECEIVED',
  lateDays: 0,
  approvalPending: false,
  versionNo: 1,
  shopfloorReceiptId: null,
  shopfloorReceiptVersionNo: null,
  ...overrides,
});

const DOCUMENT_ROW: WarehouseMovementDocumentRow = {
  documentTypeCode: 'GOODS_ISSUE',
  documentNo: 'SYN-GI-12',
  businessDate: '2026-12-17',
  directionCode: 'ISSUE',
  fromWarehouseId: 1,
  fromWarehouseCode: 'SYN-WH-M',
  fromWarehouseName: '합성 자재 창고',
  toWarehouseId: 2,
  toWarehouseCode: 'SYN-WH-P',
  toWarehouseName: '합성 생산 창고',
  itemId: 601,
  itemCode: 'SYN-IT-1',
  itemName: '합성 커버',
  uomCode: 'EA',
  sentQty: 60,
  receivedQty: 56,
  inTransitQty: 0,
  differenceQty: 4,
  statusCode: 'DIFFERENCE',
  lateDays: 0,
};

const DETAIL: WarehouseMovementDetail = {
  item: ITEM,
  stock: {
    openingQty: 40,
    receivedQty: 164,
    productionIssuedQty: 168,
    returnedQty: 0,
    otherQty: 0,
    calculatedQty: 36,
    systemQty: 36,
    differenceQty: 0,
    inTransitQty: 16,
  },
  documents: [
    document(11, { shopfloorReceiptId: 91, shopfloorReceiptVersionNo: 2 }),
    document(12, {
      receivedQty: 56,
      openDifferenceQty: 4,
      differenceReasonName: '합성 파손',
      statusCode: 'DIFFERENCE',
      versionNo: 3,
    }),
    document(13, { receivedQty: null, sentQty: 12, statusCode: 'LATE', lateDays: 2 }),
    document(14, {
      documentTypeCode: 'STOCK_TRANSFER',
      directionCode: 'RETURN',
      receivedQty: null,
      statusCode: 'LATE',
      lateDays: 3,
    }),
  ],
};

const setup = (
  route = '/production/warehouse-movements',
  detail: WarehouseMovementDetail = DETAIL,
) => {
  const posted: unknown[] = [];
  const cancelled: string[] = [];
  const documentQueries: string[] = [];
  const at = (request: Request, method: string, path: string): boolean =>
    request.method === method && new URL(request.url).pathname === path;
  const fetch = createStubFetch([
    {
      match: (r) => at(r, 'GET', '/mdm/plants'),
      respond: () => jsonResponse({ items: [PLANT], page: { page: 1, size: 200, total: 1 } }),
    },
    {
      match: (r) => at(r, 'GET', '/mdm/warehouses'),
      respond: () =>
        jsonResponse({ items: WAREHOUSES, page: { page: 1, size: 200, total: WAREHOUSES.length } }),
    },
    {
      match: (r) => at(r, 'GET', '/logistics/replenishment-settings'),
      respond: () => jsonResponse(SETTINGS),
    },
    {
      match: (r) => at(r, 'GET', '/logistics/warehouse-movements'),
      respond: () =>
        jsonResponse({
          items: [ITEM],
          page: { page: 1, size: 50, total: 1 },
          resultCounts: {
            MATCHED: 0,
            IN_TRANSIT: 0,
            RECEIPT_LATE: 0,
            RETURN_LATE: 0,
            QTY_DIFFERENCE: 1,
          },
        }),
    },
    {
      match: (r) => at(r, 'GET', '/logistics/warehouse-movement-documents'),
      respond: (r) => {
        documentQueries.push(new URL(r.url).search);
        return jsonResponse({
          items: [
            DOCUMENT_ROW,
            {
              ...DOCUMENT_ROW,
              documentNo: 'SYN-GI-13',
              receivedQty: null,
              inTransitQty: 60,
              differenceQty: 0,
              statusCode: 'LATE',
              lateDays: 2,
            },
            {
              ...DOCUMENT_ROW,
              documentNo: 'SYN-GI-14',
              differenceQty: 10,
              openDifferenceQty: 6,
            },
            {
              ...DOCUMENT_ROW,
              documentNo: 'SYN-GI-15',
              differenceQty: 10,
              openDifferenceQty: 0,
            },
          ],
          page: { page: 1, size: 50, total: 4 },
          statusCounts: { DIFFERENCE: 3, LATE: 1, IN_TRANSIT: 0, RECEIVED: 0 },
        });
      },
    },
    {
      match: (r) => at(r, 'GET', '/logistics/warehouse-movements/601'),
      respond: () => jsonResponse(detail),
    },
    {
      match: (r) => at(r, 'POST', '/logistics/warehouse-movements/differences:resolve'),
      respond: async (r) => {
        posted.push(await r.json());
        return jsonResponse({ resolutionId: 1, approvalRequestNo: 'SYN-APR-1' }, { status: 201 });
      },
    },
    {
      match: (r) =>
        r.method === 'POST' &&
        /^\/logistics\/shopfloor-receipts\/\d+:cancel$/u.test(new URL(r.url).pathname),
      respond: async (r) => {
        cancelled.push(new URL(r.url).pathname);
        posted.push(await r.json());
        return jsonResponse({}, { status: 200 });
      },
    },
    {
      match: () => true,
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }),
    },
  ]);
  renderWithProviders(<WarehouseMovementScreen />, {
    fetch,
    route,
    withSessionProvider: true,
    session: null,
  });
  return { posted, cancelled, documentQueries, user: userEvent.setup() };
};

describe('창고 간 수불 확인', () => {
  it('미수령 수량은 처리 방법을 골라야 보낸다', async () => {
    const { posted, user } = setup('/production/warehouse-movements?id=601');

    const reason = await screen.findByPlaceholderText(t.resolve.reasonPlaceholder);
    await user.type(reason, '합성 사유');
    await user.click(screen.getByRole('button', { name: t.resolve.submit }));

    expect(await screen.findByText(t.resolve.choiceRequired)).toBeInTheDocument();
    expect(posted).toHaveLength(0);

    await user.click(screen.getByRole('radio', { name: t.resolve.RETURN_TO_SENDER }));
    await user.click(screen.getByRole('button', { name: t.resolve.submit }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ resolutionCode: 'RETURN_TO_SENDER', qty: 4 });
  });

  it('상세 내역은 남은 수량이 있으면 미수령 수량을, 모두 파손이나 분실로 처리했으면 파손/분실을 보인다', async () => {
    setup('/production/warehouse-movements?id=601', {
      ...DETAIL,
      documents: [
        document(12, { receivedQty: 56, openDifferenceQty: 4, statusCode: 'DIFFERENCE' }),
        document(15, { receivedQty: 50, openDifferenceQty: 0, statusCode: 'DIFFERENCE' }),
      ],
    });

    const table = await screen.findByRole('table', { name: t.detail.documentsTitle });
    expect(within(table).getByRole('row', { name: /SYN-GI-12/u })).toHaveTextContent(
      t.detail.difference('4'),
    );
    expect(within(table).getByRole('row', { name: /SYN-GI-15/u })).toHaveTextContent(t.detail.lost);
  });

  it('전표별 목록도 처리하지 않은 수량만 미수령으로 보이고 남은 수량이 없으면 파손/분실을 보인다', async () => {
    setup('/production/warehouse-movements?view=document');

    const table = await screen.findByRole('table', { name: t.documents.label });
    const statusOf = (no: RegExp) => within(table).getByRole('row', { name: no });

    expect(statusOf(/SYN-GI-14/u)).toHaveTextContent(t.detail.difference('6'));
    expect(statusOf(/SYN-GI-15/u)).toHaveTextContent(t.detail.lost);
  });

  it('전표별 보기는 구분과 상태 조건을 서버에 보낸다', async () => {
    const { documentQueries } = setup(
      '/production/warehouse-movements?view=document&dir=RETURN&st=LATE',
    );

    await screen.findByRole('table', { name: t.documents.label });
    const sent = new URLSearchParams(documentQueries[0]);
    expect(sent.get('directionCode')).toBe('RETURN');
    expect(sent.get('statusCode')).toBe('LATE');
  });

  const cancelReason = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(
      await screen.findByPlaceholderText(t.receiptCancel.reasonPlaceholder),
      '합성 취소 사유',
    );
  };

  it('수령이 한 건이면 고르지 않고 그 수령을 취소한다', async () => {
    const { posted, cancelled, user } = setup('/production/warehouse-movements?id=601');

    await user.click(
      await screen.findByRole('button', { name: t.detail.cancelReceipt('SYN-GI-11') }),
    );
    expect(screen.getByText(t.receiptCancel.wholeDocument('SYN-GI-11'))).toBeInTheDocument();
    expect(screen.queryByText(t.receiptCancel.pick)).toBeNull();
    await cancelReason(user);
    await user.click(screen.getByRole('button', { name: t.receiptCancel.submit }));

    await waitFor(() => expect(cancelled).toEqual(['/logistics/shopfloor-receipts/91:cancel']));
    expect(posted[0]).toMatchObject({ versionNo: 2, cancelReason: '합성 취소 사유' });
  });

  it('나눠 받아 수령이 여러 건이면 취소할 수령을 고르고 고른 한 건만 취소한다', async () => {
    const receipts = [
      {
        shopfloorReceiptId: 90,
        shopfloorReceiptNo: 'SYN-SR-90',
        versionNo: 4,
        receivedQty: 50,
        receivedAt: '2026-12-17T01:00:00Z',
      },
      {
        shopfloorReceiptId: 91,
        shopfloorReceiptNo: 'SYN-SR-91',
        versionNo: 2,
        receivedQty: 10,
        receivedAt: '2026-12-17T05:00:00Z',
      },
    ];
    const { posted, cancelled, user } = setup('/production/warehouse-movements?id=601', {
      ...DETAIL,
      documents: [
        document(11, {
          shopfloorReceiptId: 91,
          shopfloorReceiptVersionNo: 2,
          shopfloorReceipts: receipts,
        }),
      ],
    });

    await user.click(
      await screen.findByRole('button', { name: t.detail.cancelReceipt('SYN-GI-11') }),
    );
    expect(screen.getByText(t.receiptCancel.pickedOnly)).toBeInTheDocument();
    const pick = screen.getByRole('combobox', { name: t.receiptCancel.pick });
    expect(pick).toHaveTextContent('SYN-SR-91');
    await user.click(pick);
    await user.click(await screen.findByRole('option', { name: /SYN-SR-90/u }));
    await cancelReason(user);
    await user.click(screen.getByRole('button', { name: t.receiptCancel.submit }));

    await waitFor(() => expect(cancelled).toEqual(['/logistics/shopfloor-receipts/90:cancel']));
    expect(posted[0]).toMatchObject({ versionNo: 4, cancelReason: '합성 취소 사유' });
  });
});
