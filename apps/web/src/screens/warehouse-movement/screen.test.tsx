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
import { formatDay } from '../production-warehouse-replenishment/types';
import { movementCsv, movementDocumentCsv, readState, toSearchParams } from './model';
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
          ],
          page: { page: 1, size: 50, total: 2 },
          statusCounts: { DIFFERENCE: 1, LATE: 1, IN_TRANSIT: 0, RECEIVED: 0 },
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
      match: (r) => at(r, 'POST', '/logistics/shopfloor-receipts/91:cancel'),
      respond: async (r) => {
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
  return { posted, documentQueries, user: userEvent.setup() };
};

describe('창고 간 수불 확인', () => {
  it('품목마다 출고 · 수령 · 이동 중 · 차이를 보이고, 고르면 재고 확인과 전표 내역을 연다', async () => {
    const { user } = setup();

    const list = await screen.findByRole('table', { name: t.list.label });
    expect(within(list).getAllByText(t.result.QTY_DIFFERENCE)).toHaveLength(2);
    await user.click(within(list).getByRole('button', { name: t.list.pick('합성 커버') }));

    const stock = await screen.findByRole('table', { name: t.detail.stockTitle('EA') });
    expect(within(stock).getAllByText('36')).toHaveLength(2);
    expect(within(stock).getByText('16')).toBeInTheDocument();
    expect(screen.getByText(t.detail.stockMatched)).toBeInTheDocument();
    const documents = screen.getByRole('table', { name: t.detail.documentsTitle });
    expect(within(documents).getByText(t.detail.late.ISSUE(2))).toBeInTheDocument();
    expect(within(documents).getByText(t.detail.late.RETURN(3))).toBeInTheDocument();
  });

  it('덜 받은 전표만 처리 방법을 골라 결재를 요청한다', async () => {
    const { posted, user } = setup('/production/warehouse-movements?id=601');

    expect(await screen.findByText(t.resolve.title('4 EA'))).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: t.resolve.submit })).toHaveLength(1);
    await user.click(screen.getByRole('radio', { name: t.resolve.RETURN_TO_SENDER }));
    await user.click(screen.getByRole('button', { name: t.resolve.submit }));
    expect(await screen.findByText(t.resolve.reasonRequired)).toBeInTheDocument();
    expect(posted).toHaveLength(0);
    await user.type(screen.getByLabelText(t.resolve.reason), '  자재 창고에서 찾음 ');
    await user.click(screen.getByRole('button', { name: t.resolve.submit }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({
      businessDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      occurredAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/),
      documentTypeCode: 'GOODS_ISSUE',
      documentLineId: 12,
      versionNo: 3,
      resolutionCode: 'RETURN_TO_SENDER',
      qty: 4,
      reason: '자재 창고에서 찾음',
    });
    expect(await screen.findByText(t.resolve.done('SYN-APR-1'))).toBeInTheDocument();
  });

  it('받은 전표만 수령 취소를 띄우고, 전표 전체가 취소된다고 알린 뒤 사유와 함께 보낸다', async () => {
    const { posted, user } = setup('/production/warehouse-movements?id=601');

    const documents = await screen.findByRole('table', { name: t.detail.documentsTitle });
    expect(within(documents).getAllByRole('button', { name: /수령 취소/ })).toHaveLength(1);
    await user.click(
      within(documents).getByRole('button', { name: t.detail.cancelReceipt('SYN-GI-11') }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(t.receiptCancel.wholeDocument('SYN-GI-11')),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: t.receiptCancel.submit }));
    expect(await within(dialog).findByText(t.receiptCancel.reasonRequired)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(t.receiptCancel.reason), '수량 잘못 입력');
    await user.click(within(dialog).getByRole('button', { name: t.receiptCancel.submit }));

    await waitFor(() => expect(posted).toEqual([{ versionNo: 2, cancelReason: '수량 잘못 입력' }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('한 전표의 LOT 줄은 수량을 더해 한 줄로 보이고 수령 취소 단추도 하나다', async () => {
    const receipt = {
      shopfloorReceiptId: 91,
      shopfloorReceiptVersionNo: 2,
      documentNo: 'SYN-GI-11',
    };
    setup('/production/warehouse-movements?id=601', {
      ...DETAIL,
      documents: [document(11, receipt), document(15, receipt), document(16, receipt)],
    });

    const documents = await screen.findByRole('table', { name: t.detail.documentsTitle });
    expect(within(documents).getAllByText('SYN-GI-11')).toHaveLength(1);
    expect(within(documents).getAllByText('180')).toHaveLength(2);
    expect(within(documents).getAllByRole('button', { name: /수령 취소/ })).toHaveLength(1);
  });

  it('결재 중이면 다시 요청하지 못한다', async () => {
    setup('/production/warehouse-movements?id=601', {
      ...DETAIL,
      documents: [
        document(12, {
          receivedQty: 56,
          openDifferenceQty: 4,
          statusCode: 'DIFFERENCE',
          approvalPending: true,
        }),
      ],
    });

    expect(await screen.findByText(t.resolve.pending)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.resolve.submit })).toBeNull();
  });

  it('남은 양을 모두 분실로 올려 결재 중인 전표도 결재 대기를 알린다', async () => {
    setup('/production/warehouse-movements?id=601', {
      ...DETAIL,
      documents: [
        document(12, {
          receivedQty: 0,
          openDifferenceQty: 0,
          statusCode: 'DIFFERENCE',
          approvalPending: true,
        }),
      ],
    });

    expect(await screen.findByText(t.resolve.pendingTitle)).toBeInTheDocument();
    expect(screen.getByText(t.resolve.pending)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.resolve.submit })).toBeNull();
  });

  it('기간 끝이 오늘이 아니면 시스템 재고가 지금 재고라고 알린다', async () => {
    setup('/production/warehouse-movements?id=601&from=2026-11-01&to=2026-11-30');

    expect(await screen.findByText(t.detail.systemIsNow)).toBeInTheDocument();
  });

  it('전표별로 바꾸면 전표마다 일자를 보이고, 고른 전표를 상세에서 강조한다', async () => {
    const { user } = setup();

    await screen.findByRole('table', { name: t.list.label });
    await user.click(screen.getByText(t.view.DOCUMENT));
    const list = await screen.findByRole('table', { name: t.documents.label });
    expect(within(list).getAllByText(formatDay('2026-12-17'))).toHaveLength(2);
    expect(within(list).getByText(t.detail.difference('4'))).toBeInTheDocument();
    expect(within(list).getByText(t.detail.late.ISSUE(2))).toBeInTheDocument();

    await user.click(
      within(list).getByRole('button', { name: t.documents.pick('SYN-GI-12', '합성 커버') }),
    );
    const documents = await screen.findByRole('table', { name: t.detail.documentsTitle });
    expect(within(documents).getByText('SYN-GI-12')).toHaveAttribute('aria-current', 'true');
    expect(within(documents).getByText('SYN-GI-11')).not.toHaveAttribute('aria-current');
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

  it('주소의 전표별 조건은 그대로 되살아나고, 품목별에서는 전표 조건을 버린다', () => {
    const query =
      'view=document&from=2026-12-01&to=2026-12-21&dir=ISSUE&st=LATE&id=601&doc=SYN-GI-12~601~1~2';
    const state = readState(new URLSearchParams(query), '2026-12-21');
    expect(readState(toSearchParams(state), '2026-12-21')).toEqual(state);
    expect(state.documentStatus).toBe('LATE');

    const asItem = readState(
      new URLSearchParams(query.replace('view=document&', '')),
      '2026-12-21',
    );
    expect(asItem.filters.direction).toBe('');
    expect(asItem.documentRow).toBe('');
    expect(asItem.result).toBeNull();
  });

  it('전표별로 내려받는 표는 전표 열을 담는다', () => {
    const [header, row] = movementDocumentCsv([DOCUMENT_ROW]).split('\r\n');
    expect(header?.split(',')).toEqual(Object.values(t.documents.columns));
    expect(row).toBe(
      '2026-12-17,출고,SYN-GI-12,SYN-IT-1,합성 커버,EA,SYN-WH-M,SYN-WH-P,60,56,0,4,차이 4',
    );
  });

  it('조회 기간은 92일을 넘기지 않는다', () => {
    const { filters } = readState(
      new URLSearchParams('from=2026-01-01&to=2026-12-21'),
      '2026-12-21',
    );
    expect(filters.from).toBe('2026-09-21');
  });

  it('내려받는 표는 화면과 같은 열을 담는다', () => {
    const [header, row] = movementCsv([ITEM]).split('\r\n');
    expect(header?.split(',')).toEqual(Object.values(t.list.columns));
    expect(row).toBe('SYN-IT-1,합성 커버,EA,180,164,12,4,0,0,수량 차이');
  });
});
