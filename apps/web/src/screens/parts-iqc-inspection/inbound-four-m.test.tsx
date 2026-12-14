import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SessionProvider, type Session } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';

const detailOf = vi.hoisted(() => ({
  value: null as unknown,
  slow: false,
  specs: [] as unknown[],
}));

const done = <T,>(data: T) => ({
  data,
  isPending: false,
  isError: false,
  isSuccess: true,
  error: null,
  refetch: () => Promise.resolve({ data }),
});

vi.mock('../iqc-inspection/queries', async (importOriginal) => {
  const { useEffect, useState } = await import('react');

  return {
    ...(await importOriginal<typeof import('../iqc-inspection/queries')>()),
    useInspectionRequestDetail: () => {
      const [ready, setReady] = useState(!detailOf.slow);
      useEffect(() => {
        if (ready) return undefined;
        const id = setTimeout(() => setReady(true), 0);
        return () => clearTimeout(id);
      }, [ready]);
      return ready
        ? done(detailOf.value)
        : {
            data: undefined,
            isPending: true,
            isError: false,
            isSuccess: false,
            error: null,
            refetch: () => Promise.resolve({ data: undefined }),
          };
    },
    useInspectionItemSpecs: () => done(detailOf.specs),
    useDefectCodes: () => done([]),
    useMeasurements: () => done([]),
  };
});

vi.mock('./queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./queries')>()),
  usePlanVersion: (inspectionPlanVersionId: number | null) =>
    inspectionPlanVersionId === null
      ? {
          data: undefined,
          isPending: true,
          isError: false,
          isSuccess: false,
          error: null,
          refetch: () => Promise.resolve({ data: undefined }),
        }
      : done({
          inspectionPlanVersionId: 3,
          inspectionPlanId: 4,
          samplingMethodCode: 'FIXED',
          samplingQty: 5,
          samplingRatio: null,
          acceptanceNumber: 0,
          aqlValue: null,
        }),
  useInspectionPlan: () =>
    done({ inspectionPlanCode: 'TST-PLAN', inspectionPlanName: '합성 기준' }),
  useDrawings: () => done([]),
  useInboundInfo: () => done({ supplierLabel: '합성 공급사', receivedAt: null }),
}));

vi.mock('../iqc-inspection/reference-lookup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../iqc-inspection/reference-lookup')>()),
  useItemNames: () => ({ partsOf: () => ({ code: 'TST-ITEM', name: '합성 자재' }) }),
  useLotNumbers: () => ({ labelOf: () => 'TST-LOT-0001' }),
}));

vi.mock('../iqc-inspection/uom-lookup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../iqc-inspection/uom-lookup')>()),
  useUomLookup: () => ({ codeOf: () => 'EA' }),
}));

vi.mock('../inspection-documents/attachment-panel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../inspection-documents/attachment-panel')>()),
  useAttachments: () => done([]),
}));

vi.mock('../../patterns/inspection-guide', () => ({ InspectionGuideNotice: () => null }));

const { InspectionDetail } = await import('./inspection-detail');

const t = messages.iqcInboundLot;
const four = messages.iqcInspection.result.fourMChange;

const session: Session = {
  userId: 8101,
  loginId: 'TST-LOGIN-01',
  userName: '합성 사용자',
  scopes: [{ businessUnitId: 8301 }],
  mustChangePassword: false,
  roles: [],
  permissions: ['W-01-01', 'W-01-15'],
  worker: { workerNo: '900028', workerName: '합성 검사자' },
} as unknown as Session;

const FIRST_LOT_NO = 'TST-ITEM|1000|991111|TS01|0001';

const request = {
  inspectionRequestId: 501,
  inspectionRequestNo: 'TST-REQ-0501',
  inspectionTypeCode: 'IQC',
  inspectionPlanVersionId: 3,
  lotId: null,
  itemId: 31,
  targetQty: 1000,
  uomId: 1,
  statusCode: 'IN_PROGRESS',
  requestedAt: '2099-11-11T01:00:00Z',
  fourMChange: null,
  skipBasisCode: null,
  aqlPlan: null,
  targetTypeCode: 'INBOUND_LOT',
};

const lot = (lotId: number) => ({
  lotId,
  lotNo: `TST-ITEM|1000|991111|TS01|${String(lotId).padStart(4, '0')}`,
  lotQty: 1000,
  package: null,
  statusCode: 'INSPECTION_PENDING',
  goodsReceived: false,
});

const result = {
  inspectionResultId: 701,
  inspectionResultNo: 'TST-IR-1',
  seqNo: 1,
  overallJudgmentCode: 'ACCEPTED',
  inspectedQty: 5,
  rejectedQty: 0,
  defectNames: [],
  matchedLotIds: [1, 2],
  inspectorName: '합성 검사자',
  inspectedAt: '2099-11-11T01:00:00Z',
  statusCode: 'DRAFT',
  versionNo: 1,
};

const mount = (
  oa: boolean,
  stored: { remarks: string } | null,
  withResult = false,
  scan: { lotId: number | null; onResultClosed?: () => void } | null = null,
  override: Partial<Record<keyof typeof request, unknown>> = {},
) => {
  const lotQueries: URL[] = [];
  const posts: { path: string; body: unknown }[] = [];
  detailOf.value = { ...request, ...override };
  renderWithProviders(
    <SessionProvider>
      <InspectionDetail
        oa={oa}
        inspectionRequestId={501}
        {...(scan === null
          ? {}
          : {
              scanOpen: { lotId: scan.lotId, key: 1 },
              ...(scan.onResultClosed === undefined ? {} : { onResultClosed: scan.onResultClosed }),
            })}
      />
    </SessionProvider>,
    {
      session,
      fetch: createStubFetch([
        {
          match: (r) => new URL(r.url).pathname === '/quality/inspection-requests/501',
          respond: () =>
            jsonResponse({
              ...request,
              ...override,
              targetId: 77,
              inboundLotId: 77,
              inboundLotNo: 'IL-20991111-0003',
              versionNo: 5,
              confirmedAt: null,
              previewJudgmentCode: withResult ? 'ACCEPTED' : null,
              lots: [lot(1), lot(2)],
              results: withResult ? [result] : [],
              nextResultSeqNo: withResult ? 2 : 1,
            }),
        },
        {
          match: (r) => new URL(r.url).pathname === '/trace/lots',
          respond: (r) => {
            lotQueries.push(new URL(r.url));
            return jsonResponse({
              items: [
                {
                  lotId: 1,
                  lotNo: FIRST_LOT_NO,
                  ...(stored === null ? {} : { fourMChange: stored }),
                },
              ],
              page: 1,
              size: 1,
              totalCount: 1,
            });
          },
        },
        {
          match: (r) => r.method === 'POST',
          respond: async (r) => {
            const text = await r.clone().text();
            const field = (name: string): string =>
              new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r\\n]*)`).exec(text)?.[1] ?? '';
            const body: unknown = text.includes('name="targetTypeCode"')
              ? { targetTypeCode: field('targetTypeCode'), targetId: field('targetId') }
              : (JSON.parse(text) as unknown);
            posts.push({ path: new URL(r.url).pathname, body });
            return jsonResponse({});
          },
        },
        {
          match: () => true,
          respond: () => jsonResponse({ items: [], page: 1, size: 20, totalCount: 0 }),
        },
      ]),
    },
  );
  return { lotQueries, posts };
};

const openAdd = async () => {
  await userEvent.click(await screen.findByRole('button', { name: t.results.add }));
  return screen.findByRole('dialog');
};

describe('#290 새 흐름 [결과 추가] 창의 4M 변경 정보', () => {
  it('OA — 창에 4M 칸이 있고, 맨 앞 자재 관리 LOT 에 적어 둔 비고가 채워져 있다', async () => {
    const { lotQueries } = mount(true, { remarks: '합성 — 사출 금형 변경' });

    const drawer = await openAdd();

    expect(await within(drawer).findByRole('group', { name: four.label })).toBeInTheDocument();
    expect(within(drawer).getByRole('checkbox', { name: four.label })).toBeChecked();
    expect(within(drawer).getByText('합성 — 사출 금형 변경')).toBeInTheDocument();
    expect(lotQueries[0]?.searchParams.get('lotNo')).toBe(FIRST_LOT_NO);
    expect(lotQueries[0]?.searchParams.get('itemId')).toBe('31');
  });

  it('OA — 적어 둔 4M 이 없으면 체크가 풀린 채로 보인다', async () => {
    mount(true, null);

    const drawer = await openAdd();

    expect(await within(drawer).findByRole('checkbox', { name: four.label })).not.toBeChecked();
  });

  it('OA — 골라 둔 검사 수준은 [판정 확정]이 끝난 뒤 저장한다', async () => {
    window.localStorage.setItem(
      'omf-mes:iqc-inspection:pending-level:501',
      JSON.stringify({ itemId: 31, level: 'TIGHTENED', reason: '' }),
    );
    try {
      const { posts } = mount(true, null, true);

      await userEvent.click(await screen.findByRole('button', { name: t.confirm.open }));

      await vi.waitFor(() =>
        expect(posts.map((post) => post.path)).toEqual([
          '/quality/inspection-requests/501:confirm',
          '/quality/item-inspection-levels',
        ]),
      );
      expect(posts[1]?.body).toEqual({ itemId: 31, inspectionLevelCode: 'TIGHTENED' });
      expect(window.localStorage.getItem('omf-mes:iqc-inspection:pending-level:501')).toBeNull();
    } finally {
      window.localStorage.removeItem('omf-mes:iqc-inspection:pending-level:501');
    }
  });

  it('OA — 결과 창에서 고른 검사 수준은 [취소]하면 버리고, [임시 저장]하면 남는다(#493)', async () => {
    const key = 'omf-mes:iqc-inspection:pending-level:501';
    const levelOf = (drawer: HTMLElement) =>
      drawer.querySelector('.iqc-inspection-level-step')?.textContent ?? '';
    const pick = async (drawer: HTMLElement) => {
      await userEvent.click(
        await within(drawer).findByRole('button', {
          name: messages.iqcInspection.detail.level.set,
        }),
      );
      const dialogs = await screen.findAllByRole('dialog');
      const levelDialog = dialogs[dialogs.length - 1] as HTMLElement;
      await userEvent.click(within(levelDialog).getByRole('button', { name: /저장/u }));
    };
    const before = session.permissions;
    // 검사 수준 [지정]은 검사 기준 화면(W-06-02) 권한이 있어야 보인다.
    session.permissions = [...(before ?? []), 'W-06-02'];
    try {
      mount(true, null);
      let drawer = await openAdd();
      await pick(drawer);
      expect(levelOf(drawer)).not.toContain(messages.iqcInspection.detail.level.unset);
      expect(window.localStorage.getItem(key)).toBeNull();

      await userEvent.click(within(drawer).getByRole('button', { name: t.drawer.cancel }));
      // 저장하지 않은 검사 수준도 「나가시겠습니까」를 묻는다.
      const leave = screen.getAllByRole('dialog').at(-1) as HTMLElement;
      expect(leave).not.toBe(drawer);
      await userEvent.click(within(leave).getAllByRole('button').at(-1) as HTMLElement);
      drawer = await openAdd();
      expect(levelOf(drawer)).toContain(messages.iqcInspection.detail.level.unset);

      await pick(drawer);
      await userEvent.click(
        within(drawer).getByRole('button', { name: messages.iqcInspection.result.save }),
      );
      await vi.waitFor(() => expect(window.localStorage.getItem(key)).not.toBeNull());
    } finally {
      session.permissions = before;
      window.localStorage.removeItem(key);
    }
  });

  it('부품 화면 — 4M 칸이 없고 4M 을 읽지도 않는다', async () => {
    const { lotQueries } = mount(false, { remarks: '합성 — 읽으면 안 됨' });

    const drawer = await openAdd();

    expect(
      await within(drawer).findByText(messages.partsIqcInspection.visual.remarks),
    ).toBeInTheDocument();
    expect(within(drawer).queryByRole('group', { name: four.label })).toBeNull();
    expect(lotQueries).toHaveLength(0);
  });
});

describe('#356 결과 창 되돌리기 · 다시 실행과 LOT 매칭', () => {
  it('값을 적고 LOT 을 고른 뒤 [되돌리기]는 LOT 고름부터 되돌리고, [다시 실행]이 다시 고른다 — 비우기는 LOT 을 남긴다', async () => {
    const user = userEvent.setup();
    mount(false, null);
    const drawer = within(await openAdd());
    const p = messages.partsIqcInspection;
    const remarks = await drawer.findByRole('textbox', { name: p.visual.remarks });
    const firstLot = drawer.getByRole('checkbox', { name: lot(1).lotNo });
    const undo = drawer.getByRole('button', { name: p.footer.undo });
    const redo = drawer.getByRole('button', { name: p.footer.redo });

    await user.type(remarks, 'A');
    await user.click(firstLot);
    expect(firstLot).toBeChecked();

    await user.click(undo);
    expect(firstLot).not.toBeChecked();
    expect(remarks).toHaveValue('A');

    await user.click(undo);
    expect(remarks).toHaveValue('');
    expect(firstLot).not.toBeChecked();

    await user.click(redo);
    expect(remarks).toHaveValue('A');
    await user.click(redo);
    expect(firstLot).toBeChecked();

    const secondLot = drawer.getByRole('checkbox', { name: lot(2).lotNo });
    await user.click(drawer.getByRole('checkbox', { name: t.drawer.selectAll }));
    expect(secondLot).toBeChecked();
    await user.click(undo);
    expect(secondLot).not.toBeChecked();
    expect(firstLot).toBeChecked();
    expect(remarks).toHaveValue('A');

    await user.click(drawer.getByRole('button', { name: p.footer.clear }));
    expect(remarks).toHaveValue('');
    expect(firstLot).toBeChecked();
  });
});

describe('결과 입력 창 한 장 배치', () => {
  const p = messages.partsIqcInspection;
  const checkSpec = (id: number, inspectionItemName: string) => ({
    inspectionItemSpecId: id,
    inspectionPlanVersionId: 3,
    sequenceNo: id,
    inspectionItemName,
    dataTypeCode: 'BOOLEAN',
    measurementCount: 1,
    requiredFlag: true,
    automaticJudgment: true,
    targetValue: null,
    lowerLimit: null,
    upperLimit: null,
    uomId: null,
  });

  it('검사 대상 표 아래 LOT 정보 칸에 입하 LOT 번호를 싣고, 회차를 제목 옆에 보인다', async () => {
    mount(false, null);
    const drawer = within(await openAdd());

    expect(await drawer.findByRole('heading', { name: p.target.heading })).toBeInTheDocument();
    expect(drawer.getByRole('heading', { name: p.lot.heading })).toBeInTheDocument();
    const lotTable = drawer.getByLabelText(p.lot.heading, { selector: 'dl' });
    expect(within(lotTable).getByText('IL-20991111-0003')).toBeInTheDocument();
    expect(within(lotTable).getByText(t.detail.facts.inboundLot)).toBeInTheDocument();
    expect(within(lotTable).getByLabelText(p.lot.inspectedQty)).toBeInTheDocument();
    expect(drawer.getByText(t.results.seq(1))).toBeInTheDocument();
    expect(drawer.queryByText(p.target.planName)).toBeNull();
  });

  it('종합 판정은 펼침 목록 대신 단추 셋으로 고른다', async () => {
    const user = userEvent.setup();
    mount(false, null);
    const drawer = within(await openAdd());

    const verdict = within(await drawer.findByRole('group', { name: p.verdict.overall }));
    expect(verdict.getAllByRole('button')).toHaveLength(3);
    expect(drawer.queryByRole('combobox', { name: p.verdict.overall })).toBeNull();

    await user.click(verdict.getByRole('button', { name: p.judgment.HELD ?? '' }));
    expect(verdict.getByRole('button', { name: p.judgment.HELD ?? '' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(verdict.getByRole('button', { name: p.judgment.ACCEPTED ?? '' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('#467 시료 수는 검사 기준의 시료 수(n=5)다 — 치수 항목의 측정 횟수(1)가 아니다', async () => {
    detailOf.specs = [
      {
        inspectionItemSpecId: 11,
        inspectionPlanVersionId: 3,
        sequenceNo: 1,
        inspectionItemName: '합성 치수',
        inspectionItemCode: 'TST-DIM',
        dataTypeCode: 'NUMERIC',
        measurementCount: 1,
        requiredFlag: true,
        automaticJudgment: true,
        targetValue: 10,
        lowerLimit: 9,
        upperLimit: 11,
        uomId: null,
      },
    ];
    try {
      mount(false, null);
      const drawer = within(await openAdd());

      expect(await drawer.findByText(p.target.sampleValue(5, 0))).toBeInTheDocument();
      expect(drawer.queryByText(p.target.sampleValue(1, 0))).toBeNull();
    } finally {
      detailOf.specs = [];
    }
  });

  it('#351 검사 기준이 없으면 항목 없이 종합 판정을 직접 고른다 — 기준 조회 단추 없이 안내만', async () => {
    mount(false, null, false, null, { inspectionPlanVersionId: null });
    const drawer = within(await openAdd());

    expect(await drawer.findByText(p.dialog.noPlan)).toBeInTheDocument();
    expect(drawer.queryByRole('button', { name: p.plan.open })).toBeNull();
    const verdict = within(drawer.getByRole('group', { name: p.verdict.overall }));
    for (const button of verdict.getAllByRole('button')) expect(button).toBeEnabled();
  });
});

describe('재스캔 — 이미 검사 결과가 있는 LOT', () => {
  const p = messages.partsIqcInspection;
  const rescan = t.results.rescan;

  it('결과가 있다고 알리고, [추가 검사]를 눌러야 그 LOT 을 고른 채로 결과 입력 창을 연다', async () => {
    const user = userEvent.setup();
    mount(false, null, true, { lotId: 1 });

    const ask = await screen.findByRole('dialog', { name: rescan.title });
    expect(
      within(ask).getByText(rescan.body(1, `${t.results.seq(1)} ${p.judgment.ACCEPTED ?? ''}`)),
    ).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: p.verdict.overall })).toBeNull();

    await user.click(within(ask).getByRole('button', { name: rescan.confirm }));

    expect(await screen.findByRole('group', { name: p.verdict.overall })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: lot(1).lotNo })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: lot(2).lotNo })).not.toBeChecked();
    expect(screen.queryByRole('dialog', { name: rescan.title })).toBeNull();
  });

  it('[취소]면 결과 입력 창을 열지 않고 스캔 칸으로 돌아가게 알린다', async () => {
    const user = userEvent.setup();
    const onResultClosed = vi.fn();
    mount(false, null, true, { lotId: 1, onResultClosed });

    const ask = await screen.findByRole('dialog', { name: rescan.title });
    await user.click(within(ask).getByRole('button', { name: rescan.cancel }));

    expect(screen.queryByRole('dialog', { name: rescan.title })).toBeNull();
    expect(screen.queryByRole('group', { name: p.verdict.overall })).toBeNull();
    expect(onResultClosed).toHaveBeenCalledTimes(1);
  });

  it('입하 LOT 번호로 찾았어도 이 의뢰에 결과가 있으면 묻는다', async () => {
    mount(false, null, true, { lotId: null });

    expect(await screen.findByRole('dialog', { name: rescan.title })).toBeInTheDocument();
  });

  it('검사 결과가 없는 LOT 은 묻지 않고 바로 연다', async () => {
    mount(false, null, false, { lotId: 2 });

    expect(await screen.findByRole('group', { name: p.verdict.overall })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: rescan.title })).toBeNull();
    expect(screen.getByRole('checkbox', { name: lot(2).lotNo })).toBeChecked();
  });
});

describe('결과 입력 창 — 파일 첨부 · 판정 확정', () => {
  const p = messages.partsIqcInspection;

  it('창 안에 첨부 파일 표와 [파일 첨부]가 있고, 고르면 바로 연결할 LOT 을 물어 담아 두었다가 저장할 때 그 LOT 에 붙는다(#493)', async () => {
    const user = userEvent.setup();
    const { posts } = mount(false, null);
    const drawer = within(await openAdd());

    expect((await drawer.findAllByText(t.attachments.tableTitle)).length).toBeGreaterThan(0);
    expect(drawer.queryByText(t.results.columns.confirmedAt)).toBeNull();

    expect(drawer.getByRole('button', { name: t.attachments.open })).toBeEnabled();
    await user.upload(
      drawer.getByTestId('direct-attach-input'),
      new File(['x'], 'report.pdf', { type: 'application/pdf' }),
    );

    const ask = within(await screen.findByRole('dialog', { name: t.attachments.linkTitle }));
    await user.click(ask.getByRole('checkbox', { name: lot(2).lotNo }));
    await user.click(ask.getByRole('button', { name: t.attachments.save }));
    expect(posts.filter((post) => post.path === '/app/attachments')).toHaveLength(0);
    await user.click(drawer.getByRole('button', { name: messages.iqcInspection.result.save }));
    await vi.waitFor(() =>
      expect(posts.filter((post) => post.path === '/app/attachments')).toHaveLength(1),
    );
    expect(posts.find((post) => post.path === '/app/attachments')?.body).toMatchObject({
      targetTypeCode: 'LOT',
      targetId: String(lot(2).lotId),
    });
  });

  it('[판정 확정]은 결과를 저장한 뒤 창을 닫고 확인 창 없이 바로 확정한다 — 끝나면 스캔 칸으로 돌아가게 알린다', async () => {
    const user = userEvent.setup();
    const onResultClosed = vi.fn();
    const { posts } = mount(false, null, true, { lotId: null, onResultClosed });

    const ask = await screen.findByRole('dialog', { name: t.results.rescan.title });
    await user.click(within(ask).getByRole('button', { name: t.results.rescan.confirm }));
    const verdict = await screen.findByRole('group', { name: p.verdict.overall });
    const drawer = within(verdict.closest('dialog') as HTMLElement);

    await user.click(drawer.getByRole('checkbox', { name: lot(1).lotNo }));
    await user.click(within(verdict).getByRole('button', { name: p.judgment.ACCEPTED ?? '' }));
    await user.click(drawer.getByRole('button', { name: t.confirm.open }));

    await vi.waitFor(() =>
      expect(posts.at(-1)?.path).toBe('/quality/inspection-requests/501:confirm'),
    );
    expect(posts.length).toBeGreaterThan(1);
    expect(screen.queryByRole('dialog', { name: messages.judgmentConfirm.title })).toBeNull();
    expect(screen.queryByRole('group', { name: p.verdict.overall })).toBeNull();
    await vi.waitFor(() => expect(onResultClosed).toHaveBeenCalledTimes(1));
  });

  it('[제출]은 종전처럼 결과만 저장하고 닫는다 — 판정 확정 확인은 열지 않는다', async () => {
    const user = userEvent.setup();
    const onResultClosed = vi.fn();
    mount(false, null, false, { lotId: 1, onResultClosed });

    const verdict = await screen.findByRole('group', { name: p.verdict.overall });
    const drawer = within(verdict.closest('dialog') as HTMLElement);
    await user.click(within(verdict).getByRole('button', { name: p.judgment.ACCEPTED ?? '' }));
    await user.click(drawer.getByRole('button', { name: t.drawer.save }));

    await vi.waitFor(() => expect(onResultClosed).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog', { name: messages.judgmentConfirm.title })).toBeNull();
  });

  it('⭐ [임시 저장]은 늘 보이고 늘 눌린다 — 고친 것이 없어도 결과만 남기고 「임시 저장했습니다」, 창은 닫지 않는다', async () => {
    const user = userEvent.setup();
    const onResultClosed = vi.fn();
    const { posts } = mount(false, null, false, { lotId: 1, onResultClosed });

    const verdict = await screen.findByRole('group', { name: p.verdict.overall });
    const dialog = verdict.closest('dialog') as HTMLElement;
    const drawer = within(dialog);
    const draftButton = drawer.getByRole('button', { name: messages.iqcInspection.result.save });
    expect(draftButton).toBeEnabled();
    await user.click(draftButton);

    await vi.waitFor(() =>
      expect(posts.filter((post) => post.path === '/quality/inspection-results')).toHaveLength(1),
    );
    expect(posts[0]?.body).toMatchObject({ statusCode: 'DRAFT', matchedLotIds: [1] });
    expect(posts.some((post) => post.path.endsWith(':confirm'))).toBe(false);
    expect(await screen.findByText(messages.iqcInspection.result.draftSaved)).toBeInTheDocument();
    expect(dialog).toBeInTheDocument();
    expect(draftButton).toBeEnabled();
    expect(onResultClosed).not.toHaveBeenCalled();

    await user.click(drawer.getByRole('button', { name: t.drawer.cancel }));
    expect(screen.queryByRole('dialog', { name: messages.common.unsavedLeave.title })).toBeNull();
    await vi.waitFor(() => expect(onResultClosed).toHaveBeenCalledTimes(1));
  });

  it('[임시 저장]으로 보낼 수 없는 값이면 저장하지 않고 까닭을 알린다 — LOT 매칭이 없어도 임시 저장은 된다(#493)', async () => {
    const user = userEvent.setup();
    const { posts } = mount(false, null, false, { lotId: 1 });

    const verdict = await screen.findByRole('group', { name: p.verdict.overall });
    const drawer = within(verdict.closest('dialog') as HTMLElement);
    const draftButton = drawer.getByRole('button', { name: messages.iqcInspection.result.save });

    const qty = drawer.getByLabelText(p.lot.inspectedQty);
    await user.clear(qty);
    await user.click(draftButton);
    expect(
      await screen.findByText(messages.iqcInspection.result.draftBlocked.inspectedQty),
    ).toBeInTheDocument();

    await user.type(qty, '4');
    await user.click(drawer.getByRole('checkbox', { name: lot(1).lotNo }));
    await user.click(draftButton);
    expect(drawer.queryByText(t.drawer.matchRequired)).toBeNull();
    await waitFor(() =>
      expect(posts.some((post) => post.path === '/quality/inspection-results')).toBe(true),
    );
  });
});
