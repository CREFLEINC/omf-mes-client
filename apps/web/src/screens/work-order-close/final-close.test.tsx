import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { WorkOrderCloseCandidateScreen } from './candidate-screen';
import { toWorkOrderCloseCandidateFilters } from './candidate-screen-model';
import { canFilterByJudgment } from './filter-initialization';
import {
  autoFinalizeText,
  finalCloseLeadOf,
  finalizeErrorText,
  NOT_FINALIZED_STATUS_FILTER,
  toFinalCloseBlockers,
  toFinalCloseNotices,
  toFinalCloseSummary,
} from './final-close-model';
import type { WorkOrderFinalClosePreview, WorkOrderFinalClosePreviewMaterial } from './queries';

/*
 * 피처 017 W-02-05 최종 마감(screens/W-02-05 노트 · 시안 ①②③). 시험 이름 앞 ID 는 verification.md 의 것이다.
 * 값은 모두 합성값이다(공개 저장소).
 */
const t = messages.workOrderClose;
const f = t.finalClose;
const etag = '"synthetic-final-version-3"';

const material = (
  extra: Partial<WorkOrderFinalClosePreviewMaterial> = {},
): WorkOrderFinalClosePreviewMaterial => ({
  itemId: 1,
  itemCode: 'SYN-A',
  itemName: '합성 원자재 A',
  uomCode: 'EA',
  source: 'INPUT',
  issueQty: 220,
  inputQty: 200,
  returnQty: 20,
  usedQty: 200,
  requiredQty: 200,
  leftoverQty: 0,
  shortageQty: 0,
  uomConvertible: true,
  noSource: false,
  lotCount: 2,
  unconvertibleLotNos: [],
  ...extra,
});

const previewOf = (
  extra: Partial<WorkOrderFinalClosePreview> = {},
): WorkOrderFinalClosePreview => ({
  workOrderId: 801,
  closed: true,
  finalized: false,
  openSessionCount: 0,
  pendingCorrectionCount: 0,
  autoFinalizeOn: '2026-11-30',
  materialInputScan: true,
  productionLots: [
    { lotId: 11, lotNo: 'SYN-P1', producedQty: 100 },
    { lotId: 12, lotNo: 'SYN-P2', producedQty: 100 },
  ],
  materials: [
    material(),
    material({
      itemId: 2,
      itemCode: 'SYN-B',
      itemName: '합성 원자재 B',
      issueQty: 50,
      inputQty: 30,
      returnQty: 0,
      usedQty: 30,
      requiredQty: 40,
      leftoverQty: 20,
      shortageQty: 10,
      lotCount: 1,
    }),
    material({
      itemId: 3,
      itemCode: 'SYN-C',
      itemName: '합성 원자재 C',
      issueQty: 0,
      inputQty: 0,
      returnQty: 0,
      usedQty: 0,
      requiredQty: 10,
      noSource: true,
      lotCount: 0,
    }),
    material({
      itemId: 4,
      itemCode: 'SYN-D',
      itemName: '합성 포장재 D',
      issueQty: 4,
      inputQty: 4,
      returnQty: 0,
      usedQty: 4,
      requiredQty: null,
      uomConvertible: false,
      lotCount: 1,
    }),
    material({
      itemId: 5,
      itemCode: 'SYN-E',
      itemName: '합성 원자재 E',
      issueQty: 6,
      inputQty: 6,
      returnQty: 0,
      usedQty: 6,
      requiredQty: 6,
      uomConvertible: false,
      lotCount: 1,
      unconvertibleLotNos: ['SYN-E-LOT9'],
    }),
  ],
  ...extra,
});

describe('최종 마감 — 순수 판정', () => {
  it('US4-5 「최종 마감 전」은 합성 보기 — statusCode=CLOSED · finalized=false 로 묻고 판정으로 거르지 않는다', () => {
    const filters = toWorkOrderCloseCandidateFilters({
      initializationKind: 'READY',
      appliedFilters: {
        productionOrderId: '',
        plannedStartFrom: '',
        plannedStartTo: '',
        statusCode: NOT_FINALIZED_STATUS_FILTER,
        judgmentCode: 'UNDER',
      },
      page: 1,
      selectedWorkOrderId: null,
    });
    expect(filters.statusCode).toBe('CLOSED');
    expect(filters.finalized).toBe(false);
    expect(filters.completionJudgmentCode).toBeNull();
    expect(canFilterByJudgment(NOT_FINALIZED_STATUS_FILTER)).toBe(false);
  });

  it('US4-3 US4-4 안내 넷 — 반납하지 않은 자재 · 스캔 부족 · 기록 없음 · 환산 불가(두 경우 문구를 나눈다)', () => {
    const notices = toFinalCloseNotices(previewOf().materials);
    expect(notices.map((notice) => [notice.kind, notice.itemCode])).toEqual([
      ['leftover', 'SYN-B'],
      ['shortage', 'SYN-B'],
      ['noSource', 'SYN-C'],
      ['requiredUnconvertible', 'SYN-D'],
      ['lotUnconvertible', 'SYN-E'],
    ]);
    expect(notices[0]?.detail).toBe(
      'SYN-B 20 EA — 남은 자재가 있으면 최종 마감 전에 반납 입고하세요.',
    );
    expect(notices[1]?.detail).toBe('SYN-B 모자란 양 10 EA');
    expect(notices[3]?.detail).toBe(
      'SYN-D — 소요량 단위를 재고 단위로 바꿀 수 없어 소요량을 비웁니다.',
    );
    expect(notices[4]?.detail).toBe(
      'SYN-E — 투입 단위를 재고 단위로 바꿀 수 없어 SYN-E-LOT9 은 잇지 않습니다.',
    );
  });

  it('US6-1 스캔 미사용 공정(출고)은 스캔 부족을 말하지 않는다', () => {
    const notices = toFinalCloseNotices([
      material({ source: 'ISSUE', inputQty: null, shortageQty: 5 }),
    ]);
    expect(notices).toEqual([]);
  });

  it('US6-3 F3 앞 공정 반제품 줄 — requiredQty=null · uomConvertible=true 는 환산 불가가 아니다', () => {
    const wip = material({
      source: 'WIP_CHAIN',
      inputQty: null,
      issueQty: 0,
      usedQty: 150,
      requiredQty: null,
      uomConvertible: true,
    });
    expect(toFinalCloseNotices([wip])).toEqual([]);
    expect(
      toFinalCloseNotices([{ ...wip, uomConvertible: false }]).map((notice) => notice.kind),
    ).toEqual(['requiredUnconvertible']);
  });

  it('US4-4 O7 기록 없는 품목은 「투입·출고 기록 없음」만 — 모자란 양 안내를 함께 내지 않는다', () => {
    const notices = toFinalCloseNotices([
      material({ noSource: true, issueQty: 0, inputQty: 0, usedQty: 0, shortageQty: 100 }),
    ]);
    expect(notices.map((notice) => notice.kind)).toEqual(['noSource']);
  });

  it('US4-3 O3 구역 첫 줄·확인 대화 본문은 매칭 방식대로, 섞였거나 모르면 방식 중립', () => {
    expect(finalCloseLeadOf([material()])).toBe(f.leadBy.INPUT);
    expect(finalCloseLeadOf([material({ source: 'ISSUE', inputQty: null })])).toBe(f.leadBy.ISSUE);
    expect(finalCloseLeadOf([material({ source: 'WIP_CHAIN', inputQty: null })])).toBe(
      f.leadBy.WIP_CHAIN,
    );
    expect(f.leadBy.ISSUE).toContain('출고 기록으로');
    expect(f.leadBy.WIP_CHAIN).not.toContain('투입 기록');
    expect(finalCloseLeadOf([material(), material({ itemId: 9, source: 'ISSUE' })])).toBe(f.lead);
    expect(finalCloseLeadOf(null)).toBe(f.lead);
    expect(f.lead).not.toContain('투입 기록');
  });

  it('US4-4 T059 출고는 있는데 투입 스캔이 0 인 자재 — 「투입 스캔 없음」, 모자란 양은 내지 않고 반납하지 않은 자재는 남긴다', () => {
    const zero = material({
      itemCode: 'SYN-F',
      issueQty: 50,
      inputQty: 0,
      returnQty: 0,
      usedQty: 0,
      requiredQty: 40,
      leftoverQty: 50,
      shortageQty: 40,
      lotCount: 0,
    });
    const notices = toFinalCloseNotices([zero]);
    expect(notices.map((notice) => notice.kind)).toEqual(['noInputScan', 'leftover']);
    expect(notices[0]?.title).toBe('투입 스캔 없음');
    expect(notices[0]?.detail).toBe(
      'SYN-F — 출고는 있는데 투입 스캔이 없어 이 자재는 생산 LOT 에 잇지 않습니다.',
    );
    /* 기록 없음 · 스캔 미사용(출고 방식) · 투입이 조금이라도 있으면 해당하지 않는다. */
    expect(
      toFinalCloseNotices([{ ...zero, noSource: true, issueQty: 0 }]).map((n) => n.kind),
    ).toEqual(['noSource', 'leftover']);
    expect(
      toFinalCloseNotices([{ ...zero, source: 'ISSUE', inputQty: null }]).map((n) => n.kind),
    ).toEqual(['leftover']);
    expect(toFinalCloseNotices([{ ...zero, inputQty: 10 }]).map((n) => n.kind)).toEqual([
      'leftover',
      'shortage',
    ]);
  });

  it('US4-4 T059 확인 대화 요약 — 투입 스캔 없는 자재는 「{자재}는 투입 스캔이 없어 잇지 않습니다.」', () => {
    const lines = toFinalCloseSummary(
      previewOf({
        materials: [
          material(),
          material({ itemId: 6, itemCode: 'SYN-F', inputQty: 0, lotCount: 0 }),
        ],
      }),
    );
    expect(lines).toContain('SYN-F는 투입 스캔이 없어 잇지 않습니다.');
  });

  it('T059 이을 LOT 이 하나도 없으면 「LOT 0개」 대신 「이을 자재 LOT 이 없습니다」', () => {
    const lines = toFinalCloseSummary(
      previewOf({
        materials: [material({ itemId: 6, itemCode: 'SYN-F', inputQty: 0, lotCount: 0 })],
      }),
    );
    expect(lines[0]).toMatch(/^생산 LOT .+ 에 이을 자재 LOT 이 없습니다\.$/);
    expect(lines.join(' ')).not.toContain('0개');
    expect(lines).toContain('SYN-F는 투입 스캔이 없어 잇지 않습니다.');
  });

  it('US4-2 막힘은 승인 대기 정정 · 열린 세션 두 가지만', () => {
    expect(toFinalCloseBlockers(previewOf())).toEqual([]);
    expect(
      toFinalCloseBlockers(previewOf({ pendingCorrectionCount: 1, openSessionCount: 2 })),
    ).toEqual([
      '승인 대기 중인 실적 정정이 1건 있습니다 — 승인·반려 뒤 최종 마감하세요.',
      f.blockers.openSession(2),
    ]);
  });

  it('US4-3 확인 대화 요약 — 방식 순서로 자재 LOT 수를 생산 LOT 에 잇고, 기록 없는 품목을 따로 말한다', () => {
    expect(toFinalCloseSummary(previewOf())).toEqual([
      '투입 스캔 순서로 자재 LOT 5개를 생산 LOT SYN-P1·SYN-P2 에 잇습니다.',
      'SYN-C는 기록이 없어 잇지 않습니다.',
    ]);
  });

  it('US6-3 확인 대화 요약 — 앞 공정 반제품 방식이면 「반제품 LOT」을 잇는다', () => {
    const [first] = toFinalCloseSummary(
      previewOf({ materials: [material({ source: 'WIP_CHAIN', inputQty: null, lotCount: 2 })] }),
    );
    expect(first).toBe('앞 공정 반제품으로 반제품 LOT 2개를 생산 LOT SYN-P1·SYN-P2 에 잇습니다.');
    expect(first).not.toContain('자재 LOT');
  });

  it('US5-1 자동 최종 마감 한 줄 — 11-27 POP 마감 + 2일 → 11-30', () => {
    expect(autoFinalizeText('2026-11-27T17:40:00+07:00', '2026-11-30')).toBe(
      'POP 마감 뒤 2일(공장 설정)이 지나면 11-30 에 자동으로 최종 마감됩니다.',
    );
    expect(autoFinalizeText(null, '2026-11-30')).toBe('11-30 에 자동으로 최종 마감됩니다.');
    expect(autoFinalizeText('2026-11-27T17:40:00+07:00', null)).toBeNull();
  });

  it('US4-2 409 문구는 서버 것을 그대로, 없으면 코드별 문구', () => {
    expect(
      finalizeErrorText({
        kind: 'http',
        status: 409,
        code: 'ALREADY_FINALIZED',
        message: '서버 문구',
      }),
    ).toBe('서버 문구');
    expect(finalizeErrorText({ kind: 'http', status: 409, code: 'ALREADY_FINALIZED' })).toBe(
      f.errors.ALREADY_FINALIZED,
    );
  });
});

type FinalizeMode = 'success' | 'approval' | 'forbidden';

interface Api {
  fetch: StubFetch;
  urls: URL[];
  finalizeRequests: { etag: string | null; key: string | null; body: unknown }[];
  setFinalized: (value: boolean) => void;
  setFinalizeMode: (mode: FinalizeMode) => void;
  setPreview: (preview: WorkOrderFinalClosePreview) => void;
  setHasOpenSession: (value: boolean) => void;
}

const makeApi = (): Api => {
  const urls: URL[] = [];
  const finalizeRequests: Api['finalizeRequests'] = [];
  let finalized = false;
  let finalizeMode: FinalizeMode = 'success';
  let preview = previewOf();
  let hasOpenSession = false;

  const workOrder = (id: number, statusCode: string) => ({
    workOrderId: id,
    workOrderNo: `SYN-WO-${String(id)}`,
    productionPlanId: 501,
    routingOperationId: 601,
    itemId: 910001,
    orderQty: 200,
    uomId: 920001,
    workOrderTypeCode: 'NORMAL',
    processId: 901,
    priorityNo: 1,
    statusCode,
    progress: {
      goodQty: 200,
      defectQty: 0,
      achievementRate: 1,
      varianceQty: 0,
      completionJudgmentCode: 'NORMAL',
    },
    preIssuedLots: { slotCount: 2, withResultCount: 2, withoutResultCount: 0 },
    ...(statusCode === 'CLOSED'
      ? {
          closedAt: '2026-11-27T17:40:00+07:00',
          closedWorkerName: '합성 작업자',
          closedWorkerNo: '900001',
          closeJudgmentCode: 'NORMAL',
          finalizedAt: finalized ? '2026-11-29T10:14:00+07:00' : null,
          finalizedByName: finalized ? '합성 관리자' : null,
          finalizeMethodCode: finalized ? 'MANUAL' : null,
        }
      : { finalizedAt: null, finalizedByName: null, finalizeMethodCode: null }),
  });

  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    urls.push(url);
    const path = url.pathname;
    if (path === '/mdm/code-values') {
      const group = url.searchParams.get('codeGroupCode');
      const items =
        group === 'WORK_ORDER_STATUS'
          ? [
              { code: 'IN_PROGRESS', codeName: '진행', displayOrder: 1, isActive: true },
              { code: 'CLOSED', codeName: '마감', displayOrder: 2, isActive: true },
              { code: 'CANCELLED', codeName: '취소', displayOrder: 3, isActive: true },
            ]
          : [];
      return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    }
    if (path === '/planning/production-orders')
      return jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } });
    if (path === '/production/work-orders') {
      const closed = url.searchParams.get('statusCode') === 'CLOSED';
      return jsonResponse({
        items: [closed ? workOrder(801, 'CLOSED') : workOrder(701, 'IN_PROGRESS')],
        page: { page: 1, size: 50, total: 1 },
      });
    }
    if (request.method === 'POST' && path.endsWith(':finalize')) {
      finalizeRequests.push({
        etag: request.headers.get('If-Match'),
        key: request.headers.get('Idempotency-Key'),
        body: await request.clone().json(),
      });
      if (finalizeMode === 'approval')
        return jsonResponse(
          {
            code: 'APPROVAL_IN_PROGRESS',
            message: '승인 대기 중인 실적 정정이 1건 있습니다 — 승인·반려 뒤 최종 마감하세요(서버)',
            meta: { pendingCount: 1 },
          },
          { status: 409 },
        );
      if (finalizeMode === 'forbidden')
        return jsonResponse(
          { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: '권한 없음(합성)' }] },
          { status: 403 },
        );
      finalized = true;
      preview = { ...preview, finalized: true };
      return jsonResponse({ ...workOrder(801, 'CLOSED'), matchedRelationCount: 6 });
    }
    if (/\/production\/work-orders\/\d+\/final-close-preview$/.test(path))
      return jsonResponse(preview);
    if (/\/production\/work-orders\/\d+\/daily-results$/.test(path))
      return jsonResponse({
        uomId: 920001,
        uomCode: 'EA',
        orderQty: 200,
        items: [],
        totals: {
          goodQty: 0,
          defectQty: 0,
          holdQty: 0,
          scrapQty: 0,
          reworkQty: 0,
          resultCount: 0,
          correctedCount: 0,
        },
      });
    if (/^\/production\/work-orders\/\d+$/.test(path)) {
      const id = Number(path.split('/').at(-1));
      return jsonResponse(workOrder(id, id === 801 ? 'CLOSED' : 'IN_PROGRESS'), {
        headers: { ETag: etag },
      });
    }
    if (path === '/production/production-results')
      return jsonResponse({
        items: [
          {
            productionResultId: 9001,
            workOrderId: 801,
            resultSequence: 1,
            occurredAt: '2026-11-27T10:02:00+07:00',
            goodQty: 100,
            defectQty: 0,
            holdQty: 0,
            scrapQty: 0,
            reworkQty: 0,
            workerId: 1,
          },
        ],
        page: { page: 1, size: 200, total: 1 },
      });
    if (path === '/mdm/workers')
      return jsonResponse({
        items: [{ workerId: 1, workerName: '합성 작업자' }],
        page: { page: 1, size: 200, total: 1 },
      });
    if (path === '/production/work-sessions')
      return jsonResponse({
        items: hasOpenSession
          ? [
              {
                workSessionId: 930001,
                workOrderId: 701,
                sessionNo: 1,
                shiftId: 401,
                terminalId: 501,
                versionNo: 1,
                statusCode: 'RUNNING',
                startedAt: '2026-11-27T09:00:00+07:00',
              },
            ]
          : [],
        page: { page: 1, size: 20, total: hasOpenSession ? 1 : 0 },
      });
    if (path === '/trace/lots')
      return jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } });
    if (path === '/integration/outbound-item-settings') return jsonResponse({ items: [] });
    if (path === '/mdm/uoms')
      return jsonResponse({
        items: [{ uomId: 920001, uomCode: 'EA', uomName: 'Each', decimalScale: 0, isActive: true }],
        page: { page: 1, size: 20, total: 1 },
      });
    if (path.startsWith('/mdm/items/'))
      return jsonResponse({
        item: {
          itemId: 910001,
          itemCode: 'SYN-ITEM',
          itemName: '합성 품목',
          itemTypeCode: 'PRODUCT',
          baseUomId: 920001,
          lotControlled: true,
          serialControlTypeCode: 'NONE',
          inspectionRequired: false,
          fifoPolicyCode: 'FIFO',
          negativeStockAllowed: false,
          isActive: true,
        },
        editability: { codeEditable: false, reason: 'RECEIVED_FROM_ERP', referenceCount: null },
      });
    throw new Error(`Unexpected request: ${request.method} ${path}`);
  };

  return {
    fetch,
    urls,
    finalizeRequests,
    setFinalized: (value) => {
      finalized = value;
      preview = { ...preview, finalized: value };
    },
    setFinalizeMode: (mode) => (finalizeMode = mode),
    setPreview: (value) => (preview = value),
    setHasOpenSession: (value) => (hasOpenSession = value),
  };
};

const withFinal = { ...SYNTHETIC_SESSION, permissions: ['W-02-05', 'W-02-05-FINAL'] };
const withoutFinal = { ...SYNTHETIC_SESSION, permissions: ['W-02-05'] };

/** 「최종 마감 전」 보기로 조회하고 W/O 를 고른다. */
const openNotFinalized = async (user: ReturnType<typeof userEvent.setup>) => {
  await screen.findByRole('button', { name: 'SYN-WO-701 선택' });
  await user.click(screen.getByRole('combobox', { name: t.filter.status }));
  await user.click(await screen.findByRole('option', { name: f.chips.notFinalized }));
  await user.click(screen.getByRole('button', { name: t.filter.search }));
  await user.click(await screen.findByRole('button', { name: 'SYN-WO-801 선택' }));
  return screen.findByRole('region', { name: f.pane });
};

describe('W-02-05 최종 마감 화면', () => {
  it('US4-5 「최종 마감 전」 선택지는 「마감」 바로 아래, 조회는 CLOSED + finalized=false, 목록 제목·칩', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      fetch: api.fetch,
      session: withFinal,
    });
    await screen.findByRole('button', { name: 'SYN-WO-701 선택' });
    await user.click(screen.getByRole('combobox', { name: t.filter.status }));
    /* 선택지 글 앞에 고른 표시 아이콘 이름(check)이 붙는다 — 이름만 견준다. */
    const options = (await screen.findAllByRole('option')).map((option) =>
      (option.textContent ?? '').replace(/^check/, ''),
    );
    expect(options.indexOf(f.chips.notFinalized)).toBe(options.indexOf('마감') + 1);
    await user.click(screen.getByRole('option', { name: f.chips.notFinalized }));
    await user.click(screen.getByRole('button', { name: t.filter.search }));
    await waitFor(() => {
      const last = api.urls.filter((url) => url.pathname === '/production/work-orders').at(-1);
      expect(last?.searchParams.get('statusCode')).toBe('CLOSED');
      expect(last?.searchParams.get('finalized')).toBe('false');
      expect(last?.searchParams.has('completionJudgmentCode')).toBe(false);
    });
    const list = await screen.findByRole('region', { name: t.notFinalizedCandidateList.pane });
    expect(await within(list).findByText(t.candidateList.finalizeChips.notFinalized)).toBeVisible();
  });

  it('US4-3 US4-4 최종 마감 구역 — 표 8칸 · 스캔 안 함 · 환산 불가 칩 · 안내 요약과 품목별 줄 · 자동 날짜', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      fetch: api.fetch,
      session: withFinal,
    });
    const pane = await openNotFinalized(user);
    expect(await within(pane).findByText('SYN-A')).toBeVisible();
    for (const column of Object.values(f.columns))
      expect(within(pane).getByRole('columnheader', { name: column })).toBeInTheDocument();
    expect(within(within(pane).getByRole('table')).getByText(f.values.unconvertible)).toBeVisible();
    expect(
      within(pane).getByText(
        '안내 5건이 있습니다 — 반납하지 않은 자재가 있을 수 있습니다 SYN-B 외 4건.',
      ),
    ).toBeInTheDocument();
    expect(within(pane).getByText(/SYN-D — 소요량 단위를 재고 단위로/)).toBeInTheDocument();
    expect(
      within(pane).getByText(/SYN-E — 투입 단위를 재고 단위로 바꿀 수 없어 SYN-E-LOT9/),
    ).toBeInTheDocument();
    expect(
      within(pane).getByText(
        'POP 마감 뒤 2일(공장 설정)이 지나면 11-30 에 자동으로 최종 마감됩니다.',
      ),
    ).toBeVisible();
    /* 안내가 있어도 막지 않는다(FR-009). */
    expect(within(pane).getByRole('button', { name: f.action })).toBeEnabled();
  });

  it('US4-3 확인 대화 → :finalize(If-Match · Idempotency-Key) → 「최종 마감됨」 · 실적 「정정」 단추 없음(FR-012)', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      fetch: api.fetch,
      session: withFinal,
    });
    const pane = await openNotFinalized(user);
    expect(await screen.findByRole('button', { name: t.correction.actions.correct })).toBeVisible();
    await user.click(await within(pane).findByRole('button', { name: f.action }));
    const dialog = await screen.findByRole('dialog', { name: 'SYN-WO-801을 최종 마감할까요?' });
    /* 합성 미리보기는 기록 있는 품목이 모두 투입 스캔 — 본문도 「투입 기록으로」(O3). */
    expect(within(dialog).getByText(f.leadBy.INPUT)).toBeVisible();
    expect(within(dialog).queryByText(f.dialog.alsoClose)).not.toBeInTheDocument();
    expect(
      await within(dialog).findByText(
        '투입 스캔 순서로 자재 LOT 5개를 생산 LOT SYN-P1·SYN-P2 에 잇습니다.',
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: f.dialog.confirm }));
    await waitFor(() => expect(api.finalizeRequests).toHaveLength(1));
    expect(api.finalizeRequests[0]).toMatchObject({ etag, body: {} });
    expect(api.finalizeRequests[0]?.key).toBeTruthy();
    const done = await screen.findByRole('region', { name: f.pane });
    expect(await within(done).findByText(f.chips.finalized)).toBeVisible();
    expect(within(done).getByText('합성 관리자')).toBeVisible();
    expect(within(done).getByText(f.done.byMethod.MANUAL)).toBeVisible();
    expect(within(done).queryByRole('button', { name: f.action })).not.toBeInTheDocument();
    expect(await screen.findByText(t.correction.finalizedLocked)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: t.correction.actions.correct }),
    ).not.toBeInTheDocument();
  });

  it('US4-2 409 승인 대기 정정 — 서버 문구를 구역 위 오류 줄로 보이고 미리보기를 다시 읽는다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setFinalizeMode('approval');
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      fetch: api.fetch,
      session: withFinal,
    });
    const pane = await openNotFinalized(user);
    const previewReads = () =>
      api.urls.filter((url) => url.pathname.endsWith('/final-close-preview')).length;
    await user.click(await within(pane).findByRole('button', { name: f.action }));
    const dialog = await screen.findByRole('dialog');
    const before = previewReads();
    await user.click(within(dialog).getByRole('button', { name: f.dialog.confirm }));
    expect(
      await within(pane).findByText(
        '승인 대기 중인 실적 정정이 1건 있습니다 — 승인·반려 뒤 최종 마감하세요(서버)',
      ),
    ).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(previewReads()).toBeGreaterThan(before));
  });

  it('US4-2 미리보기 막힘(승인 대기 정정) — 빨간 줄과 단추 막힘', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(previewOf({ pendingCorrectionCount: 1 }));
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      fetch: api.fetch,
      session: withFinal,
    });
    const pane = await openNotFinalized(user);
    expect(
      await within(pane).findByText(
        '승인 대기 중인 실적 정정이 1건 있습니다 — 승인·반려 뒤 최종 마감하세요.',
      ),
    ).toBeVisible();
    expect(within(pane).getByRole('button', { name: f.action })).toBeDisabled();
  });

  it('US4-6 W-02-05-FINAL 이 없으면 표·안내는 보이고 단추 대신 권한 안내, 「마감하고 최종 마감」도 없다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      fetch: api.fetch,
      session: withoutFinal,
    });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    await screen.findByRole('button', { name: t.confirm.confirm });
    expect(screen.queryByRole('button', { name: f.closeAndFinalize })).not.toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: t.filter.status }));
    await user.click(await screen.findByRole('option', { name: f.chips.notFinalized }));
    await user.click(screen.getByRole('button', { name: t.filter.search }));
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-801 선택' }));
    const pane = await screen.findByRole('region', { name: f.pane });
    expect(await within(pane).findByText('SYN-A')).toBeVisible();
    expect(within(pane).getByText(f.noPermission)).toBeVisible();
    expect(within(pane).queryByRole('button', { name: f.action })).not.toBeInTheDocument();
  });

  it('US4-1 마감 전 상세 「마감하고 최종 마감」 — 대화 첫 줄 「마감도 함께 합니다.」, 마감 입력 칸으로 :finalize 하나', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      fetch: api.fetch,
      session: withFinal,
    });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    expect(await screen.findByText(f.closeAndFinalizeNote)).toBeVisible();
    const both = await screen.findByRole('button', { name: f.closeAndFinalize });
    await waitFor(() => expect(both).toBeEnabled());
    await user.click(both);
    const dialog = await screen.findByRole('dialog', { name: 'SYN-WO-701을 최종 마감할까요?' });
    expect(within(dialog).getByText(f.dialog.alsoClose)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: f.dialog.confirm }));
    await waitFor(() => expect(api.finalizeRequests).toHaveLength(1));
    expect(api.finalizeRequests[0]).toMatchObject({ etag, body: {} });
    expect(api.urls.some((url) => url.pathname.endsWith(':close'))).toBe(false);
  });

  it('US4-1 열린 작업 세션이면 「작업지시 마감」과 「마감하고 최종 마감」이 함께 막힌다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setHasOpenSession(true);
    renderWithProviders(<WorkOrderCloseCandidateScreen />, {
      fetch: api.fetch,
      session: withFinal,
    });
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    await screen.findByText(t.status.blockers.OPEN_SESSION);
    expect(screen.getByRole('button', { name: t.confirm.confirm })).toBeDisabled();
    expect(screen.getByRole('button', { name: f.closeAndFinalize })).toBeDisabled();
  });
});
