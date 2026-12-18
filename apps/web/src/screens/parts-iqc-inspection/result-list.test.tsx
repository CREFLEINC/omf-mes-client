import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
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
  it('US3-2 결과가 여러 건이면 순번 · 판정 · 매칭 LOT 끝 번호로 보이고, LOT 표에는 매칭된 결과 칩이 선다', async () => {
    const user = userEvent.setup();
    mount(inspection());

    const lots = await screen.findByRole('table', { name: t.detail.lotsHeading(3) });
    const lot2 = within(lots).getAllByRole('row')[2] as HTMLElement;
    expect(lot2).toHaveTextContent(t.detail.appliedSeq(2));
    expect(lot2).not.toHaveTextContent(t.detail.appliedSeq(1));
    const lot3 = within(lots).getAllByRole('row')[3] as HTMLElement;
    expect(lot3).toHaveTextContent(t.detail.appliedNone);
    expect(lot3).toHaveTextContent(t.detail.noJudgment);
    expect(screen.queryByText(/TST-PO-1/u)).toBeNull();

    await openResultsTab(user);
    const results = await screen.findByRole('table', { name: t.results.heading(2) });
    const rows = within(results).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(t.results.seq(1));
    expect(rows[0]).toHaveTextContent('0001');
    expect(rows[0]).toHaveTextContent('0002');
    expect(rows[1]).toHaveTextContent('3 · 합성 불량');
  });

  it('US3-3 같은 자재 관리 LOT 를 두 결과에 매칭할 수 있다 — 드로어가 「결과 n에도 매칭됨」을 보인다', async () => {
    const user = userEvent.setup();
    mount(inspection());

    await user.click(await screen.findByRole('button', { name: t.results.add }));
    const drawer = await screen.findByRole('dialog', { name: t.drawer.addTitle(3) });

    expect(within(drawer).queryByText(/매칭됨/)).toBeNull();
    expect(within(drawer).getByRole('checkbox', { name: lot(2).lotNo })).not.toBeDisabled();
  });

  it('[검사 결과 추가] — 자재 관리 LOT 이 하나뿐이면 골라 둔 채 연다', async () => {
    const user = userEvent.setup();
    mount(inspection({ lots: [lot(1)], results: [] }));

    await user.click(await screen.findByRole('button', { name: t.results.add }));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByRole('checkbox', { name: lot(1).lotNo })).toBeChecked();
  });

  it('[검사 결과 추가] — 판정 안 고른 임시 저장 결과가 있으면 가장 최근 것을 이어 쓴다(#493)', async () => {
    const user = userEvent.setup();
    mount(
      inspection({
        results: [result(1, null, [1]), result(2, 'ACCEPTED', [2]), result(3, null, [1])],
      }),
    );

    await user.click(await screen.findByRole('button', { name: t.results.add }));
    const drawer = await screen.findByRole('dialog', { name: t.drawer.editTitle(3) });
    expect(within(drawer).getByRole('checkbox', { name: lot(1).lotNo })).toBeChecked();
  });

  it('[검사 결과 추가] — 판정까지 골라 [임시 저장]한 결과도 이어 쓴다(이 화면이 기억한 임시 저장 · #493)', async () => {
    const key = 'omf-mes:iqc-inspection:draft-result:501';
    window.localStorage.setItem(key, '702');
    try {
      const user = userEvent.setup();
      mount(
        inspection({
          results: [result(1, null, [1]), result(2, 'HELD', [2])],
        }),
      );

      await user.click(await screen.findByRole('button', { name: t.results.add }));
      expect(
        await screen.findByRole('dialog', { name: t.drawer.editTitle(2) }),
      ).toBeInTheDocument();
    } finally {
      window.localStorage.removeItem(key);
    }
  });

  it('[검사 결과 추가] — 기억한 임시 저장 뒤로 다른 결과가 생겼으면(다른 PC·사용자) 그 기억으로 이어 쓰지 않는다(#493 리뷰)', async () => {
    const key = 'omf-mes:iqc-inspection:draft-result:501';
    window.localStorage.setItem(key, '702');
    try {
      const user = userEvent.setup();
      mount(inspection({ results: [result(2, 'HELD', [2]), result(3, 'ACCEPTED', [1])] }));

      await user.click(await screen.findByRole('button', { name: t.results.add }));
      await screen.findByRole('dialog');
      expect(screen.queryByRole('dialog', { name: t.drawer.editTitle(2) })).toBeNull();
    } finally {
      window.localStorage.removeItem(key);
    }
  });

  it('[검사 결과 추가] — 자재 관리 LOT 이 여럿이면 고르지 않고 연다', async () => {
    const user = userEvent.setup();
    mount(inspection());

    await user.click(await screen.findByRole('button', { name: t.results.add }));
    const drawer = await screen.findByRole('dialog', { name: t.drawer.addTitle(3) });
    expect(within(drawer).getByRole('checkbox', { name: lot(1).lotNo })).not.toBeChecked();
    expect(within(drawer).getByRole('checkbox', { name: lot(2).lotNo })).not.toBeChecked();
  });

  it('결과 드로어 제목의 순번은 서버의 다음 순번을 쓴다 — 지운 순번은 다시 쓰지 않는다', async () => {
    const user = userEvent.setup();
    mount(inspection({ nextResultSeqNo: 5 }));

    await user.click(await screen.findByRole('button', { name: t.results.add }));
    expect(await screen.findByRole('dialog', { name: t.drawer.addTitle(5) })).toBeInTheDocument();
  });

  it('US3-5 종합 판정 미리 보기는 불합격 > 보류 > 합격이고, 자재 관리 LOT 상태는 검사 대기 그대로다', async () => {
    mount(inspection());

    const band = await screen.findByRole('group', { name: t.detail.band.label });
    expect(band).toHaveTextContent(t.detail.band.results(2));
    expect(band).toHaveTextContent(t.detail.band.latest(2, '불합격'));
    expect(screen.queryByText(t.detail.facts.judgment)).toBeNull();
    expect(screen.queryByText(/예상 종합 판정/u)).toBeNull();
    const lots = screen.getByRole('table', { name: t.detail.lotsHeading(3) });
    expect(within(lots).getAllByText(t.detail.lotStatus.INSPECTION_PENDING)).toHaveLength(3);
  });

  it('결과가 없으면 안내 띠 없이 「등록된 검사 결과가 없습니다.」만(omf-all-around#274)', async () => {
    const user = userEvent.setup();
    mount(inspection({ results: [], previewJudgmentCode: null }));

    expect(await screen.findByRole('group', { name: t.detail.band.label })).toHaveTextContent(
      t.detail.band.results(0),
    );
    await openResultsTab(user);
    expect(await screen.findByText(t.results.empty)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/입하 마감으로 구성이 고정/)).toBeNull();
  });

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

  it('US3-6 변경 이력 — 누가 · 언제 · 무엇을, 서버가 만든 내용 그대로', async () => {
    const user = userEvent.setup();
    mount(inspection(), [
      {
        occurredAt: '2099-11-11T02:00:00Z',
        eventCode: 'RESULT_UPDATED',
        actorName: '합성 검사자',
        detail: '결과 2 수정 — 합격 → 불합격',
      },
    ]);

    await user.click(await screen.findByRole('tab', { name: t.history.open }));
    const history = await screen.findByRole('table', {
      name: t.history.title('IL-20991111-0003'),
    });

    expect(await within(history).findByText('2차 수정 · 합격 → 불합격')).toBeInTheDocument();
    expect(within(history).getByText(t.history.events.RESULT_UPDATED ?? '')).toBeInTheDocument();
    expect(within(history).getByText('99.11.11 09:00')).toBeInTheDocument();
    expect(
      within(history)
        .getAllByRole('columnheader')
        .map((head) => head.textContent),
    ).toEqual([
      t.history.columns.when,
      t.history.columns.what,
      t.history.columns.detail,
      t.history.columns.who,
    ]);
  });

  it('US3-6 이력 유형은 공통코드 INSPECTION_REQUEST_EVENT_TYPE 값 그대로 — 열 값과 서버가 첫 줄로 싣는 REQUESTED(G2 L1) 모두 이름이 있다', () => {
    const codes = [
      'PLAN_VERSION_UPDATED',
      'REQUESTED',
      'RESULT_ADDED',
      'RESULT_UPDATED',
      'RESULT_DELETED',
      'CONFIRMED',
      'CONFIRM_CANCELLED',
      'REOPENED_BY_REWORK',
      'SKIPPED',
      'SPLIT_OUT',
      'SPLIT_IN',
      'CANCELLED_BY_REOPEN',
    ];

    expect(codes.filter((code) => t.history.events[code] === undefined)).toEqual([]);
    expect(Object.keys(t.history.events).sort()).toEqual([...codes].sort());
  });

  it('판정 확정 뒤에는 결과를 고치거나 지울 수 없고, 판정 띠가 확정을 말하며 분리 단추는 감춘다', async () => {
    const user = userEvent.setup();
    mount(
      inspection({
        confirmedAt: '2099-11-11T03:00:00Z',
        overallJudgmentCode: 'ACCEPTED',
        previewJudgmentCode: 'ACCEPTED',
        confirmedByName: '합성 확정자',
        results: [result(1, 'ACCEPTED', [1])],
        lots: [{ ...lot(1, 'NORMAL'), goodsReceived: true }, lot(2), lot(3)],
      }),
    );

    const band = await screen.findByRole('group', { name: t.detail.band.label });
    expect(band).toHaveTextContent(t.detail.band.accepted);
    expect(band).toHaveTextContent(t.detail.band.applied(1));
    expect(band).not.toHaveTextContent('입고할 수 있습니다');
    const lots = screen.getByRole('table', { name: t.detail.lotsHeading(3) });
    expect(within(lots).getByText(t.detail.lotStatus.NORMAL)).toBeInTheDocument();
    expect(within(lots).queryByText('입고 완료')).toBeNull();
    expect(screen.queryByText(t.detail.banner.acceptedTitle)).toBeNull();
    expect(screen.queryByRole('button', { name: t.results.add })).toBeNull();
    expect(screen.queryByRole('button', { name: t.split.open })).toBeNull();

    await openResultsTab(user);
    const table = await screen.findByRole('table', { name: t.results.heading(1) });
    expect(within(table).queryByRole('button')).toBeNull();
    expect(within(table).queryByText(t.results.lockedRow)).toBeNull();
    expect(screen.queryByRole('button', { name: t.results.add })).toBeNull();
  });

  it('불합격 확정은 빨간 판정 띠에 부적합 번호와 다음 할 일(시안 D · 사용자 결정 2026-12-06)', async () => {
    mount(
      inspection({
        confirmedAt: '2099-11-11T03:00:00Z',
        overallJudgmentCode: 'REJECTED',
        previewJudgmentCode: 'REJECTED',
        nonconformanceNo: 'TST-NC-0001',
        results: [result(1, 'REJECTED', [1, 2, 3])],
      }),
    );

    const band = await screen.findByRole('group', { name: t.detail.band.label });
    expect(band).toHaveAttribute('data-tone', 'error');
    expect(band).toHaveTextContent(t.detail.band.rejected);
    expect(band).toHaveTextContent(t.detail.band.nonconformance('TST-NC-0001'));
    expect(band).toHaveTextContent(t.detail.band.rejectedNext);
  });

  it('자재 관리 LOT 가 하나면 분리 단추가 잠긴다', async () => {
    mount(inspection({ lots: [lot(1)], results: [] }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.split.open })).toHaveAccessibleDescription(
        t.split.lockedSingle,
      ),
    );
  });

  it('US3-8 자재 관리 LOT 별 판정 — 서버 lotJudgments 로 LOT 마다 판정 · 결과, 대체는 「LOT 0001: 결과 1 불합격 → 결과 2 합격(사유)」', async () => {
    mount(
      inspection({
        previewJudgmentCode: 'REJECTED',
        results: [
          result(1, 'REJECTED', [1, 2]),
          {
            ...result(2, 'ACCEPTED', [1]),
            reinspectionReasonCode: 'TST-REMEASURE',
            reinspectionReasonName: '합성 재측정',
          },
        ],
        lotJudgments: [
          {
            lotId: 2,
            lotNo: lot(2).lotNo,
            judgmentCode: 'REJECTED',
            resultId: 701,
            resultSeqNo: 1,
            superseded: [],
            reinspectionReasonCode: null,
            reinspectionReasonName: null,
          },
          {
            lotId: 1,
            lotNo: lot(1).lotNo,
            judgmentCode: 'ACCEPTED',
            resultId: 702,
            resultSeqNo: 2,
            superseded: [{ resultId: 701, resultSeqNo: 1, judgmentCode: 'REJECTED' }],
            reinspectionReasonCode: 'TST-REMEASURE',
            reinspectionReasonName: '합성 재측정',
          },
        ],
      }),
    );
    const user = userEvent.setup();

    const lots = await screen.findByRole('table', { name: t.detail.lotsHeading(3) });
    const rows = within(lots).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent(`합격${t.detail.appliedSeq(2)}`);
    expect(rows[1]).toHaveTextContent(`불합격${t.detail.appliedSeq(1)}`);
    expect(rows[2]).toHaveTextContent(`${t.detail.noJudgment}${t.detail.appliedNone}`);
    await openResultsTab(user);
    const table = await screen.findByRole('table', { name: t.results.heading(2) });
    expect(screen.queryByText(/→/u)).toBeNull();
    expect(within(table).getAllByRole('row')[2]).toHaveTextContent(t.results.reason('합성 재측정'));
  });

  it('G2 M1 서버가 매칭 결과 없는 LOT 을 null 줄로 실으면 「결과 null」 대신 매칭 없음으로 센다', async () => {
    mount(
      inspection({
        results: [result(1, 'ACCEPTED', [1])],
        previewJudgmentCode: 'ACCEPTED',
        lotJudgments: [
          {
            lotId: 1,
            lotNo: lot(1).lotNo,
            judgmentCode: 'ACCEPTED',
            resultId: 701,
            resultSeqNo: 1,
            superseded: [],
            reinspectionReasonCode: null,
            reinspectionReasonName: null,
          },
          ...[2, 3].map((lotId) => ({
            lotId,
            lotNo: lot(lotId).lotNo,
            judgmentCode: null,
            resultId: null,
            resultSeqNo: null,
            superseded: [],
            reinspectionReasonCode: null,
            reinspectionReasonName: null,
          })),
        ],
      }),
    );

    const lots = await screen.findByRole('table', { name: t.detail.lotsHeading(3) });
    const rows = within(lots).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(lots).not.toHaveTextContent('null');
    expect(rows[1]).toHaveTextContent(`${t.detail.noJudgment}${t.detail.appliedNone}`);
    expect(rows[2]).toHaveTextContent(`${t.detail.noJudgment}${t.detail.appliedNone}`);
    expect(screen.queryByText(/→/u)).toBeNull();
  });

  it('최종 결과만 — 모든 LOT 에서 덮인 앞 회차는 검사 결과 탭에 없고, 최종 결과마다 입력 값을 그린다(사용자 지시 2026-12-06)', async () => {
    const user = userEvent.setup();
    const drawn: number[] = [];
    mount(
      inspection({
        results: [
          result(1, 'REJECTED', [1]),
          {
            ...result(2, 'ACCEPTED', [1]),
            reinspectionReasonCode: 'TST-REMEASURE',
            reinspectionReasonName: '합성 재측정',
          },
        ],
      }),
      [],
      {
        renderValues: (each) => {
          drawn.push(each.seqNo);
          return <p>{`입력 값 자리 ${String(each.seqNo)}`}</p>;
        },
      },
    );

    expect(await screen.findByRole('tab', { name: /^검사 결과/u })).toHaveTextContent('1');
    await openResultsTab(user);
    const table = await screen.findByRole('table', { name: t.results.heading(1) });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(t.results.seq(2));
    expect(screen.getByText('입력 값 자리 2')).toBeInTheDocument();
    expect(screen.queryByText('입력 값 자리 1')).toBeNull();
    expect(drawn).not.toContain(1);
    expect(screen.queryByText(/→/u)).toBeNull();
  });

  it('판정을 안 고른 임시 저장 결과도 LOT 을 매칭했으면 검사 결과 탭에 남고, LOT 의 적용 검사는 판정 있는 회차다(#493)', async () => {
    const user = userEvent.setup();
    // 서버는 판정 없는 2회차를 LOT 판정에서 뺀다 — LOT 0001 의 적용 검사는 1회차.
    mount(
      inspection({
        results: [result(1, 'ACCEPTED', [1]), result(2, null, [1])],
        lotJudgments: [
          {
            lotId: 1,
            lotNo: lot(1).lotNo,
            judgmentCode: 'ACCEPTED',
            resultId: 701,
            resultSeqNo: 1,
            superseded: [],
            reinspectionReasonCode: null,
            reinspectionReasonName: null,
          },
        ],
      }),
    );

    await openResultsTab(user);
    const table = await screen.findByRole('table', { name: t.results.heading(2) });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining(t.results.seq(1)),
      expect.stringContaining(t.results.seq(2)),
    ]);
  });
});
