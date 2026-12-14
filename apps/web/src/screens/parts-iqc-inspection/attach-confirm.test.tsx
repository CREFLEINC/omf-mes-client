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
    useInspectionRounds: () => done([]),
    useInspectionItemSpecs: () => done(detailOf.specs),
    useDefectCodes: () => done([]),
    useRejectedLotFollowUp: () => done(undefined),
    useMeasurements: () => done([]),
  };
});

vi.mock('./queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./queries')>()),
  usePlanVersion: () =>
    done({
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

const p = messages.partsIqcInspection;
const t = messages.iqcInboundLot;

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

const attachment = (attachmentId: number, targetId: number, fileName: string) => ({
  attachmentId,
  targetId,
  fileName,
  contentType: 'application/pdf',
  byteSize: 2048,
  uploadedAt: '2099-11-11T01:00:00Z',
  uploadedBy: 9,
});

const spec = (id: number, name: string) => ({
  inspectionItemSpecId: id,
  inspectionPlanVersionId: 3,
  sequenceNo: id,
  inspectionItemCode: `TST-VIS-${String(id)}`,
  inspectionItemName: name,
  dataTypeCode: 'BOOLEAN',
  measurementCount: 1,
  requiredFlag: true,
  automaticJudgment: false,
});

/** LOT 0001 과 검사 의뢰에만 파일이 있다. LOT 0002 에는 없다. */
/** files — 'two': 검사 건 전체 + LOT 0001 파일, 'request': 검사 건 전체 파일 한 건, 'lot': LOT 0001 파일 한 건, 'none': 없음. */
const mount = (results: unknown[] = [], files: 'two' | 'request' | 'lot' | 'none' = 'two') => {
  const requestFile = files === 'two' || files === 'request';
  const lotFile = files === 'two' || files === 'lot';
  const posts: string[] = [];
  const linkBodies: unknown[] = [];
  const resultBodies: { matchedLotIds?: number[] }[] = [];
  detailOf.value = request;
  detailOf.specs = [spec(1, '합성 외관'), spec(2, '합성 포장')];
  renderWithProviders(
    <SessionProvider>
      <InspectionDetail oa={false} inspectionRequestId={501} />
    </SessionProvider>,
    {
      session,
      fetch: createStubFetch([
        {
          match: (r) => new URL(r.url).pathname === '/quality/inspection-requests/501',
          respond: () =>
            jsonResponse({
              ...request,
              targetId: 77,
              inboundLotId: 77,
              inboundLotNo: 'IL-20991111-0003',
              versionNo: 5,
              confirmedAt: null,
              previewJudgmentCode: null,
              lots: [lot(1), lot(2)],
              results,
              nextResultSeqNo: 1,
            }),
        },
        {
          match: (r) => r.method === 'GET' && new URL(r.url).pathname === '/app/attachments',
          respond: (r) => {
            const params = new URL(r.url).searchParams;
            if (params.get('targetTypeCode') === 'INSPECTION_REQUEST')
              return jsonResponse({
                items: requestFile ? [attachment(20, 501, 'request-only.pdf')] : [],
              });
            return jsonResponse({
              items:
                lotFile && params.get('targetId') === '1' ? [attachment(11, 1, 'lot-1.pdf')] : [],
            });
          },
        },
        {
          match: (r) => r.method === 'POST',
          respond: async (r) => {
            const path = new URL(r.url).pathname;
            const text = await r.clone().text();
            const target = /name="targetId"\r\n\r\n(\d+)/.exec(text)?.[1];
            posts.push(target === undefined ? path : `${path}#${target}`);
            if (path === '/app/attachments' && failUploadOnce.has(Number(target))) {
              failUploadOnce.delete(Number(target));
              return jsonResponse({ message: '합성 실패' }, { status: 500 });
            }
            if (path.endsWith(':link-lots')) linkBodies.push(JSON.parse(text) as unknown);
            if (path === '/quality/inspection-results')
              resultBodies.push(JSON.parse(text) as { matchedLotIds?: number[] });
            return jsonResponse(
              path === '/app/attachments'
                ? attachment(30, Number(target), 'picked.pdf')
                : { inspectionResultId: 901, statusCode: 'DRAFT', versionNo: 1 },
              { status: 201 },
            );
          },
        },
        {
          match: (r) =>
            r.method === 'GET' && new URL(r.url).pathname === '/quality/inspection-results/701',
          respond: () =>
            jsonResponse({
              inspectionResultId: 701,
              inspectedQty: 200,
              inspectedAt: '2099-11-11T01:00:00Z',
              overallJudgmentCode: 'HELD',
              remarks: '',
              defects: [],
            }),
        },
        {
          match: () => true,
          respond: () => jsonResponse({ items: [], page: 1, size: 20, totalCount: 0 }),
        },
      ]),
    },
  );
  return { posts, linkBodies, resultBodies };
};

/** 이 LOT 으로 가는 첫 파일 올리기를 한 번 실패시킨다. */
const failUploadOnce = new Set<number>();

const openAdd = async () => {
  await userEvent.click(await screen.findByRole('button', { name: t.results.add }));
  return within(await screen.findByRole('dialog'));
};

/** [파일 첨부]로 고르면 바로 뜨는 LOT 창 — 고른 LOT 으로 담는다(없이도 된다 · #493). */
const pickLots = async (lotNos: string[]) => {
  const ask = within(await screen.findByRole('dialog', { name: t.attachments.linkTitle }));
  for (const lotNo of lotNos) await userEvent.click(ask.getByRole('checkbox', { name: lotNo }));
  await userEvent.click(ask.getByRole('button', { name: t.attachments.save }));
};

const verdictOf = (drawer: ReturnType<typeof within>) =>
  within(drawer.getByRole('group', { name: p.verdict.overall }));

describe('#493 IQC 검사 항목을 다 입력하지 않아도 매칭한 LOT 의 첨부 파일 + 종합 판정이면 저장 · 확정', () => {
  it('검사 항목을 다 채우지 않아도 종합 판정은 고를 수 있지만, LOT 에 연결된 파일이 없으면 [제출]은 막히고 경고 안내가 보인다', async () => {
    mount([], 'request');
    const drawer = await openAdd();

    expect(await drawer.findByText(t.drawer.fileRequired)).toBeInTheDocument();
    await userEvent.click(verdictOf(drawer).getByRole('button', { name: p.judgment.ACCEPTED }));
    expect(verdictOf(drawer).getByRole('button', { name: p.judgment.ACCEPTED })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(drawer.getByRole('button', { name: t.drawer.save })).toBeDisabled();
  });

  it('이미 종합 판정을 저장한 결과는 파일이 없어도 수정할 때 판정을 바꿀 수 있다', async () => {
    mount([
      {
        inspectionResultId: 701,
        inspectionResultNo: 'TST-IR-1',
        seqNo: 1,
        overallJudgmentCode: 'HELD',
        inspectedQty: 200,
        rejectedQty: 0,
        defectNames: [],
        matchedLotIds: [2],
        inspectorName: '합성 검사자',
        inspectedAt: '2099-11-11T01:00:00Z',
        statusCode: 'DRAFT',
        confirmCycle: null,
        acceptedQty: 0,
        heldQty: 200,
        matchedLotNos: [lot(2).lotNo],
        reinspectionReasonCode: null,
        reinspectionReasonName: null,
        versionNo: 2,
      },
    ]);
    await userEvent.click(
      await screen.findByRole('tab', { name: new RegExp(`^${t.results.title}`, 'u') }),
    );
    await userEvent.click(
      await screen.findByRole('button', { name: `${t.results.seq(1)} ${t.results.edit}` }),
    );
    const drawer = within(await screen.findByRole('dialog'));
    const verdict = verdictOf(drawer);

    await waitFor(() =>
      expect(verdict.getByRole('button', { name: p.judgment.HELD })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
    expect(drawer.getByText(t.drawer.fileRequired)).toBeInTheDocument();
    await userEvent.click(verdict.getByRole('button', { name: p.judgment.REJECTED }));
    expect(verdict.getByRole('button', { name: p.judgment.REJECTED })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('파일이 두 건 이상이면 매칭해도 연결이 따라가지 않는다 — 파일 없는 LOT 0002 만 매칭하면 그대로 막힌다', async () => {
    mount();
    const drawer = await openAdd();

    await userEvent.click(drawer.getByRole('checkbox', { name: lot(2).lotNo }));

    expect(drawer.getByText(t.drawer.fileRequired)).toBeInTheDocument();
    await userEvent.click(verdictOf(drawer).getByRole('button', { name: p.judgment.ACCEPTED }));
    expect(drawer.getByRole('button', { name: t.drawer.save })).toBeDisabled();
  });

  it('올라간 파일의 연결 LOT 은 자재 관리 LOT 매칭과 상관없다 — [LOT 번호 수정]이 늘 보이고, [임시 저장]해도 연결을 바꾸지 않는다', async () => {
    const { posts } = mount([], 'lot');
    const drawer = await openAdd();

    expect(
      await drawer.findByRole('button', { name: t.attachments.relinkLabel('lot-1.pdf') }),
    ).toBeInTheDocument();
    await userEvent.click(drawer.getByRole('checkbox', { name: lot(2).lotNo }));

    expect(
      drawer.getByRole('button', { name: t.attachments.relinkLabel('lot-1.pdf') }),
    ).toBeInTheDocument();
    expect(
      drawer.queryByText(lot(2).lotNo, { selector: '.iqc-inbound-attach-lot-list *' }),
    ).toBeNull();
    await userEvent.click(drawer.getByRole('button', { name: messages.iqcInspection.result.save }));
    await waitFor(() => expect(posts).toEqual(['/quality/inspection-results']));
  });

  it('검사 건 전체 파일 한 건도 매칭을 따라 연결되지 않는다 — [LOT 번호 연결]이 그대로 남는다', async () => {
    const { posts } = mount([], 'request');
    const drawer = await openAdd();

    await drawer.findByRole('button', { name: t.attachments.linkLabel('request-only.pdf') });
    await userEvent.click(drawer.getByRole('checkbox', { name: lot(1).lotNo }));
    expect(
      drawer.getByRole('button', { name: t.attachments.linkLabel('request-only.pdf') }),
    ).toBeInTheDocument();
    await userEvent.click(drawer.getByRole('button', { name: messages.iqcInspection.result.save }));
    await waitFor(() => expect(posts).toEqual(['/quality/inspection-results']));
  });

  it('파일이 있는 LOT 0001 을 매칭하면 [제출]이 열리고, 파일 없는 0002 만 매칭하면 막힌다', async () => {
    mount();
    const drawer = await openAdd();

    await userEvent.click(drawer.getByRole('checkbox', { name: lot(1).lotNo }));
    expect(await drawer.findByText(t.drawer.fileUnlocked)).toBeInTheDocument();
    await userEvent.click(verdictOf(drawer).getByRole('button', { name: p.judgment.ACCEPTED }));
    expect(drawer.getByRole('button', { name: t.drawer.save })).toBeEnabled();

    await userEvent.click(drawer.getByRole('checkbox', { name: lot(1).lotNo }));
    await userEvent.click(drawer.getByRole('checkbox', { name: lot(2).lotNo }));
    expect(drawer.getByText(t.drawer.fileRequired)).toBeInTheDocument();
    expect(drawer.getByRole('button', { name: t.drawer.save })).toBeDisabled();
  });

  it('매칭을 비워 두면 첨부 파일이 연결된 LOT 에 결과를 적용한다 — [제출]이 열리고 그 LOT 으로 보낸다', async () => {
    const { resultBodies } = mount();
    const drawer = await openAdd();

    expect(await drawer.findByText(t.drawer.fileUnlocked)).toBeInTheDocument();
    await userEvent.click(verdictOf(drawer).getByRole('button', { name: p.judgment.ACCEPTED }));
    await userEvent.click(drawer.getByRole('button', { name: t.drawer.save }));

    await waitFor(() => expect(resultBodies).toHaveLength(1));
    expect(resultBodies[0]?.matchedLotIds).toEqual([1]);
    expect(drawer.getByRole('checkbox', { name: lot(1).lotNo })).not.toBeChecked();
  });

  it('파일을 고르면 바로 연결할 LOT 을 묻고, 바로 올리지 않다가 [임시 저장]할 때 고른 LOT 에 올린 뒤 결과를 저장한다', async () => {
    const { posts } = mount([], 'lot');
    const drawer = await openAdd();

    await userEvent.upload(
      drawer.getByTestId('direct-attach-input'),
      new File(['x'], 'picked.pdf', { type: 'application/pdf' }),
    );
    await pickLots([lot(2).lotNo]);
    // 파일의 연결 LOT 은 매칭과 따로다 — 매칭은 직접 체크한다.
    expect(drawer.getByRole('checkbox', { name: lot(2).lotNo })).not.toBeChecked();
    await userEvent.click(drawer.getByRole('checkbox', { name: lot(2).lotNo }));

    expect(drawer.getByText('picked.pdf')).toBeInTheDocument();
    expect(drawer.getByText(t.attachments.staged)).toBeInTheDocument();
    expect(await drawer.findByText(t.drawer.fileUnlocked)).toBeInTheDocument();
    expect(posts).toEqual([]);

    await userEvent.click(drawer.getByRole('button', { name: messages.iqcInspection.result.save }));

    await waitFor(() =>
      expect(posts).toEqual(['/app/attachments#2', '/quality/inspection-results']),
    );
  });

  it('[제출]은 고른 파일을 올리지 않는다 — 결과만 저장한다(제출 ≠ 판정 확정)', async () => {
    const { posts } = mount([], 'lot');
    const drawer = await openAdd();

    await userEvent.upload(
      drawer.getByTestId('direct-attach-input'),
      new File(['x'], 'picked.pdf', { type: 'application/pdf' }),
    );
    await pickLots([lot(2).lotNo]);
    await userEvent.click(drawer.getByRole('checkbox', { name: lot(2).lotNo }));
    await userEvent.click(verdictOf(drawer).getByRole('button', { name: p.judgment.ACCEPTED }));
    await userEvent.click(drawer.getByRole('button', { name: t.drawer.save }));

    await waitFor(() => expect(posts).toEqual(['/quality/inspection-results']));
  });

  it('종합 판정 단추를 한 번 더 누르면 해제된다', async () => {
    mount([], 'lot');
    const drawer = await openAdd();

    await userEvent.click(drawer.getByRole('checkbox', { name: lot(1).lotNo }));
    const accept = verdictOf(drawer).getByRole('button', { name: p.judgment.ACCEPTED });
    await userEvent.click(accept);
    expect(accept).toHaveAttribute('aria-pressed', 'true');
    expect(drawer.getByRole('button', { name: t.drawer.save })).toBeEnabled();

    await userEvent.click(accept);
    expect(accept).toHaveAttribute('aria-pressed', 'false');
    expect(drawer.getByRole('button', { name: t.drawer.save })).toBeDisabled();
  });

  it('고른 파일은 [제거]로 뺄 수 있고, 빼면 다시 막힌다', async () => {
    const { posts } = mount([], 'none');
    const drawer = await openAdd();

    await userEvent.upload(
      drawer.getByTestId('direct-attach-input'),
      new File(['x'], 'picked.pdf', { type: 'application/pdf' }),
    );
    await pickLots([lot(2).lotNo]);
    await userEvent.click(
      drawer.getByRole('button', { name: t.attachments.removeFile('picked.pdf') }),
    );

    expect(drawer.queryByText('picked.pdf')).toBeNull();
    expect(drawer.getByText(t.drawer.fileRequired)).toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it('첨부 파일 「LOT 번호 연결」은 자재 관리 LOT 매칭을 바꾸지 않고, 결과 창 안에서는 연결 알림도 띄우지 않는다', async () => {
    const { posts } = mount();
    const drawer = await openAdd();

    await userEvent.click(
      await drawer.findByRole('button', { name: t.attachments.linkLabel('request-only.pdf') }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: t.attachments.linkTitle }));
    await userEvent.click(dialog.getByRole('checkbox', { name: lot(2).lotNo }));
    await userEvent.click(dialog.getByRole('button', { name: t.attachments.save }));

    await waitFor(() => expect(posts).toContain('/app/attachments/20:link-lots'));
    expect(drawer.getByRole('checkbox', { name: lot(2).lotNo })).not.toBeChecked();
    expect(drawer.getByRole('checkbox', { name: lot(1).lotNo })).not.toBeChecked();
    expect(screen.queryByText(t.attachments.linked(1))).toBeNull();
  });

  it('파일을 두 LOT 에 올리다 한 곳에서 실패하면, 다시 [임시 저장]할 때 못 올린 LOT 에만 올린다 — 같은 파일이 겹쳐 붙지 않는다(#493 리뷰)', async () => {
    const { posts } = mount([], 'none');
    failUploadOnce.add(lot(2).lotId);
    const drawer = await openAdd();

    await userEvent.upload(
      drawer.getByTestId('direct-attach-input'),
      new File(['x'], 'picked.pdf', { type: 'application/pdf' }),
    );
    await pickLots([lot(1).lotNo, lot(2).lotNo]);
    await userEvent.click(drawer.getByRole('checkbox', { name: lot(1).lotNo }));
    const draft = drawer.getByRole('button', { name: messages.iqcInspection.result.save });

    await userEvent.click(draft);
    await waitFor(() =>
      expect(posts).toEqual([
        `/app/attachments#${lot(1).lotId}`,
        `/app/attachments#${lot(2).lotId}`,
      ]),
    );
    expect(drawer.getByText('picked.pdf')).toBeInTheDocument();
    await waitFor(() => expect(draft).toBeEnabled());

    await userEvent.click(draft);
    await waitFor(() =>
      expect(posts).toEqual([
        `/app/attachments#${lot(1).lotId}`,
        `/app/attachments#${lot(2).lotId}`,
        `/app/attachments#${lot(2).lotId}`,
        '/quality/inspection-results',
      ]),
    );
  });
});
