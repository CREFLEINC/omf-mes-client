import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { InboundDetail, type InboundDetailProps } from './inbound-detail';
import type { InboundInspection } from './inbound-queries';

const t = messages.iqcInboundLot;

const lot = (lotId: number, statusCode = 'INSPECTION_PENDING') => ({
  lotId,
  lotNo: `TST-ITEM|1000|991111|TS01|${String(lotId).padStart(4, '0')}`,
  lotQty: 1000,
  package: { uomId: 9, uomCode: 'BAG', uomName: '봉지', count: 10, qtyPerPackage: 100 },
  statusCode,
  goodsReceived: false,
});

const result = (seqNo: number, judgment: string | null, matchedLotIds: number[]) => ({
  inspectionResultId: 700 + seqNo,
  inspectionResultNo: `TST-IR-${String(seqNo)}`,
  seqNo,
  overallJudgmentCode: judgment,
  inspectedQty: 200,
  rejectedQty: judgment === 'REJECTED' ? 3 : 0,
  defectNames: judgment === 'REJECTED' ? ['합성 불량'] : [],
  matchedLotIds,
  inspectorName: '합성 검사자',
  inspectedAt: '2099-11-11T01:00:00Z',
  statusCode: 'DRAFT',
  confirmCycle: null,
  acceptedQty: 0,
  heldQty: 0,
  matchedLotNos: [],
  reinspectionReasonCode: null,
  reinspectionReasonName: null,
  versionNo: 2,
});

const inspection = (over: Partial<InboundInspection> = {}): InboundInspection =>
  ({
    inspectionRequestId: 501,
    inspectionRequestNo: 'TST-REQ-0501',
    inspectionTypeCode: 'IQC',
    targetTypeCode: 'INBOUND_LOT',
    targetId: 77,
    itemId: 31,
    targetQty: 3000,
    uomId: 1,
    statusCode: 'IN_PROGRESS',
    requestedAt: '2099-11-11T01:00:00Z',
    versionNo: 5,
    inboundLotId: 77,
    inboundLotNo: 'IL-20991111-0003',
    inboundLotVersionNo: 4,
    lotCount: 3,
    supplierName: '합성 공급사',
    receivedAt: '2099-11-11T01:40:00Z',
    receivedChannelCode: 'PDA',
    confirmedAt: null,
    overallJudgmentCode: null,
    previewJudgmentCode: 'REJECTED',
    lots: [lot(1), lot(2), lot(3)],
    poAllocations: [
      {
        purchaseOrderLineId: 1,
        purchaseOrderNo: 'TST-PO-1',
        lineNo: 10,
        orderDate: '2099-11-01',
        erpPurchaseOrderNo: null,
        qty: 2500,
      },
    ],
    unallocatedQty: 500,
    results: [result(1, 'ACCEPTED', [1, 2]), result(2, 'REJECTED', [2])],
    ...over,
  }) as InboundInspection;

const mount = (
  data: InboundInspection,
  events: unknown[] = [],
  extra: Pick<InboundDetailProps, 'renderValues'> = {},
) => {
  const sent: { method: string; path: string; headers: Headers }[] = [];
  const fetch = createStubFetch([
    {
      match: (request) =>
        request.method === 'GET' &&
        new URL(request.url).pathname === '/quality/inspection-requests/501',
      respond: () => jsonResponse(data),
    },
    {
      match: (request) =>
        new URL(request.url).pathname === '/quality/inspection-requests/501/history',
      respond: () =>
        jsonResponse({
          inspectionRequestId: 501,
          inspectionRequestNo: 'TST-REQ-0501',
          inspectionTypeCode: 'IQC',
          source: { targetTypeCode: 'INBOUND_LOT', targetId: 77 },
          events: [],
          requestEvents: events,
        }),
    },
    {
      match: (request) => request.method === 'DELETE',
      respond: (request) => {
        sent.push({
          method: request.method,
          path: new URL(request.url).pathname,
          headers: request.headers,
        });
        return new Response(null, { status: 204 });
      },
    },
  ]);

  renderWithProviders(
    <SessionProvider>
      <InboundDetail
        inspectionRequestId={501}
        itemParts={{ code: 'TST-ITEM', name: '합성 자재' }}
        planText="AQL 1.0"
        uomCode="EA"
        renderForm={({ drawer }) => (
          <div>
            {drawer.matchField(drawer.setMatchedLotIds)}
            <p>양식 자리</p>
          </div>
        )}
        {...extra}
      />
    </SessionProvider>,
    {
      fetch,
      session: {
        userId: 8101,
        loginId: 'TST-LOGIN-01',
        userName: '합성 사용자',
        scopes: [{ businessUnitId: 8301 }],
        mustChangePassword: false,
        roles: [],
        permissions: ['W-01-01'],
      },
    },
  );

  return { sent };
};

const openResultsTab = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    await screen.findByRole('tab', { name: new RegExp(`^${t.results.title}`, 'u') }),
  );
};

describe('W-01-01 새 흐름 결과 목록', () => {
  it('US3-6 확정 전 삭제 — 확인 창 뒤 DELETE(판 번호와 함께), 알림', async () => {
    const user = userEvent.setup();
    const { sent } = mount(inspection());

    await openResultsTab(user);
    await user.click(
      await screen.findByRole('button', { name: `${t.results.seq(2)} ${t.results.remove}` }),
    );
    const ask = await screen.findByRole('dialog', { name: t.results.deleteTitle(2) });
    expect(ask).toHaveTextContent(t.results.deleteBody);
    await user.click(within(ask).getByRole('button', { name: t.results.deleteConfirm }));

    expect(await screen.findByText(t.results.deleted(2))).toBeInTheDocument();
    expect(sent[0]?.path).toBe('/quality/inspection-results/702');
    expect(sent[0]?.headers.get('If-Match')).toBe('2');
  });
});
