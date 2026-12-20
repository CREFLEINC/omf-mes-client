import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { codeValuesResponse, overallJudgmentCodeValues, pageOf } from './fixtures';
import { OqcInspectionScreen } from './screen';
import {
  partnerNames,
  shipmentLot,
  shipmentOqcRequest,
  shipmentRequestForOqc,
  shipmentResult,
} from './shipment-oqc-fixtures';
import type { InspectionRequestResponse } from './types';

const t = messages.oqcInspection;
const s = messages.oqcInspection.shipment;

const reasonValues = [
  {
    codeValueId: 9901,
    codeGroupId: 990,
    code: 'RECHECK',
    codeName: '재측정',
    displayOrder: 1,
    isActive: true,
  },
];

const appearanceSpec = {
  inspectionItemSpecId: 7902,
  inspectionPlanVersionId: 3101,
  sequenceNo: 10,
  inspectionItemCode: 'APPEAR',
  inspectionItemName: '외관',
  dataTypeCode: 'TEXT',
  measurementCount: 1,
  requiredFlag: true,
  automaticJudgment: false,
};
const xrfSpec = {
  inspectionItemSpecId: 7903,
  inspectionPlanVersionId: 3101,
  sequenceNo: 20,
  inspectionItemCode: 'XRF1',
  inspectionItemName: 'RoHS XRF ① 핀',
  dataTypeCode: 'XRF',
  measurementCount: 1,
  requiredFlag: true,
  automaticJudgment: true,
  xrfMaterialId: 2,
  xrfMaterialCode: 'METAL-BRASS-ZINC',
  xrfMaterialName: '금속 · BRASS-ZINC',
  xrfLimits: [
    { elementCode: 'Cr', upperLimitPpm: 700 },
    { elementCode: 'Cd', upperLimitPpm: 70 },
  ],
};
const iq = messages.partsIqcInspection;

const planVersion = {
  inspectionPlanVersionId: 3101,
  inspectionPlanId: 3001,
  planVersion: 2,
  acceptanceNumber: 0,
};
const inspectionPlan = {
  inspectionPlanId: 3001,
  inspectionPlanCode: 'IP-OQC-01',
  inspectionPlanName: '출하 기준A',
};

interface Options {
  request?: InspectionRequestResponse;
  withItems?: boolean;
  withXrf?: boolean;
  savedMeasurements?: Record<number, unknown[]>;
  save?: (request: Request) => Response | undefined;
  lotFiles?: readonly number[];
}

const renderShipmentOqc = (options: Options = {}) => {
  const request = options.request ?? shipmentOqcRequest();
  const writes: Request[] = [];
  const uploads: string[] = [];

  const stubFetch: StubFetch = async (req) => {
    const url = new URL(req.url);
    const path = url.pathname;

    if (path.endsWith('/app/sessions/current')) return jsonResponse(SYNTHETIC_SESSION);
    if (path === '/quality/inspection-requests') {
      return jsonResponse({ items: [request], page: pageOf(1) });
    }
    if (path === `/quality/inspection-requests/${String(request.inspectionRequestId)}`) {
      return jsonResponse(request);
    }
    if (path === '/quality/inspection-results' && req.method === 'GET') {
      const items = (request.results ?? []).map((result) => ({
        ...result,
        inspectionRequestId: request.inspectionRequestId,
        inspectionRound: result.seqNo,
        uomId: 10,
        overallJudgmentCode: result.overallJudgmentCode ?? '',
        inspectorId: 4001,
      }));
      return jsonResponse({ items, page: pageOf(items.length) });
    }
    if (path === '/quality/inspection-results' && req.method === 'POST') {
      writes.push(req.clone());
      return (
        options.save?.(req) ??
        jsonResponse(
          { ...shipmentResult(3, 'ACCEPTED', [7004]), inspectionRound: 3 },
          { status: 201 },
        )
      );
    }
    if (path.startsWith('/quality/inspection-results/') && req.method === 'PUT') {
      writes.push(req.clone());
      return jsonResponse({ ...shipmentResult(1, 'REJECTED', [7001]), inspectionRound: 1 });
    }
    if (path === '/quality/inspection-plan-versions/3101/items') {
      const items = [
        ...(options.withItems === true ? [appearanceSpec] : []),
        ...(options.withXrf === true ? [xrfSpec] : []),
      ];
      return jsonResponse({ items, page: pageOf(items.length) });
    }
    if (path === '/quality/inspection-plan-versions/3101') {
      return jsonResponse({ inspectionPlanVersion: planVersion });
    }
    if (path === '/quality/inspection-plans/3001') {
      return jsonResponse({ inspectionPlan });
    }
    if (/^\/quality\/inspection-results\/\d+$/u.test(path) && req.method === 'GET') {
      return jsonResponse({ defects: [] });
    }
    const measured = /^\/quality\/inspection-results\/(\d+)\/measurements$/u.exec(path);
    if (measured !== null) {
      const items = options.savedMeasurements?.[Number(measured[1])] ?? [];
      return jsonResponse({ items, page: pageOf(items.length) });
    }
    if (path === '/logistics/shipment-requests/6201') return jsonResponse(shipmentRequestForOqc());
    if (path.startsWith('/mdm/partners/')) {
      const id = Number(path.split('/').at(-1));
      return jsonResponse({
        partnerId: id,
        partnerCode: `P${String(id)}`,
        partnerName: partnerNames[id],
      });
    }
    if (path === '/mdm/code-values') {
      return jsonResponse(
        codeValuesResponse(
          url.searchParams.get('codeGroupCode') === 'REINSPECTION_REASON'
            ? reasonValues
            : overallJudgmentCodeValues,
        ),
      );
    }
    if (path === '/app/attachments' && req.method === 'POST') {
      const text = await req.clone().text();
      uploads.push(/name="targetId"\r\n\r\n(\d+)/u.exec(text)?.[1] ?? '');
      return jsonResponse({ attachmentId: 1 }, { status: 201 });
    }
    if (path === '/app/attachments' && req.method === 'GET') {
      const lotId = Number(url.searchParams.get('targetId'));
      const items =
        url.searchParams.get('targetTypeCode') === 'LOT' && options.lotFiles?.includes(lotId)
          ? [
              {
                attachmentId: lotId,
                targetId: lotId,
                fileName: `lot-${String(lotId)}.pdf`,
                contentType: 'application/pdf',
                byteSize: 2048,
                uploadedAt: '2099-11-11T01:00:00Z',
                uploadedBy: 9,
              },
            ]
          : [];
      return jsonResponse({ items });
    }
    if (path === '/app/approval-requests') return jsonResponse({ items: [], page: pageOf(0) });
    if (req.method === 'GET') return jsonResponse({ message: '없음' }, { status: 404 });

    throw new Error(`스텁에 없는 요청입니다: ${req.method} ${req.url}`);
  };

  renderWithProviders(
    <SessionProvider>
      <OqcInspectionScreen />
    </SessionProvider>,
    { route: `/?ir=${String(request.inspectionRequestId)}`, fetch: stubFetch },
  );

  return { writes, uploads };
};

const lotsTable = async (count = 4) =>
  within(await screen.findByRole('table', { name: s.lots.heading(count) }));

const openAddDrawer = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: s.results.add }));
  const drawer = within(await screen.findByRole('dialog', { name: s.drawer.addTitle(3) }));
  await drawer.findByRole('button', { name: s.drawer.save });
  return drawer;
};

const overallButton = (
  drawer: ReturnType<typeof within>,
  code: 'ACCEPTED' | 'REJECTED' | 'HELD',
): HTMLElement =>
  within(drawer.getByRole('group', { name: iq.verdict.overall })).getByRole('button', {
    name: iq.judgment[code] as string,
  });

const pickOverall = async (
  user: ReturnType<typeof userEvent.setup>,
  drawer: ReturnType<typeof within>,
  code: 'ACCEPTED' | 'REJECTED' | 'HELD',
) => {
  await user.click(overallButton(drawer, code));
};

/** 피킹 LOT 매칭을 모두 푼다 — 표 머리 체크칸은 일부만 고른 때 「전부 선택」이라 한 번 더 누른다. */
const clearMatch = async (
  user: ReturnType<typeof userEvent.setup>,
  drawer: ReturnType<typeof within>,
): Promise<void> => {
  const partial = drawer.queryByRole('checkbox', { name: s.drawer.selectAll });
  if (partial !== null) await user.click(partial);
  await user.click(drawer.getByRole('checkbox', { name: s.drawer.selectNone }));
};

describe('W-04-03 출하 OQC 새 흐름 — 상세', () => {
  it('US3-2 Q4 피킹 LOT 마다 판정 · 적용 회차가 보이고 미검사가 남는다', async () => {
    renderShipmentOqc();
    const lots = await lotsTable();

    const row4 = within(lots.getByText('P2611-0004').closest('tr') as HTMLElement);
    expect(row4.getByText(s.judgments.NOT_INSPECTED)).toBeInTheDocument();
    const row3 = within(lots.getByText('P2611-0003').closest('tr') as HTMLElement);
    expect(row3.getByText(s.judgments.REJECTED)).toBeInTheDocument();
    expect(row3.getByText(s.lots.applied(2))).toBeInTheDocument();
    expect(row3.getByText(s.lots.replaceHint)).toBeInTheDocument();
    const row1 = within(lots.getByText('P2611-0001').closest('tr') as HTMLElement);
    expect(
      row1.getByText(
        `${s.lots.portion('창고A', 'A-01-01', '30')} · ${s.lots.portion('창고A', 'K7QX-SYS-STAGING', '10')}`,
      ),
    ).toBeInTheDocument();
    expect(await screen.findByText(partnerNames[501] as string)).toBeInTheDocument();
    expect(screen.getAllByText('SR-261118-001').length).toBeGreaterThan(0);
  });

  it('생산 창고 OQC 로 미리 합격한 LOT 은 합격 · 「생산 창고 OQC」로 보인다', async () => {
    const base = shipmentOqcRequest();
    renderShipmentOqc({
      request: shipmentOqcRequest({
        lotJudgments: (base.lotJudgments ?? []).map((each) =>
          each.lotId === 7004
            ? {
                ...each,
                judgmentCode: 'ACCEPTED',
                resultId: 9901,
                resultSeqNo: null,
                sourceCode: 'LOT' as const,
              }
            : each,
        ),
      }),
    });
    const lots = await lotsTable();

    const row4 = within(lots.getByText('P2611-0004').closest('tr') as HTMLElement);
    expect(row4.getByText(s.judgments.ACCEPTED)).toBeInTheDocument();
    expect(row4.getByText(s.lots.appliedLotOqc)).toBeInTheDocument();
    expect(row4.queryByText(s.judgments.NOT_INSPECTED)).not.toBeInTheDocument();
  });

  it('US3-4 결과 표에 검사 수량 · 불량 칸이 없고 확정 · 임시 저장 단추가 없다', async () => {
    renderShipmentOqc();
    const results = within(await screen.findByRole('table', { name: s.results.heading(2) }));

    expect(
      results.queryByRole('columnheader', {
        name: messages.iqcInboundLot.results.columns.inspectedQty,
      }),
    ).toBeNull();
    expect(
      results.getByRole('columnheader', { name: s.results.columns.inspectedAt }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.result.save })).toBeNull();
    expect(screen.queryByLabelText(t.result.fields.accepted)).toBeNull();
    expect(
      results.queryByRole('button', { name: `${s.results.seq(1)} ${s.results.remove}` }),
    ).toBeNull();
    // 「작업」(연필) 열은 없다 — [검사 결과 추가]가 마지막 결과를 이어 고친다(#493).
    expect(
      results.queryByRole('button', { name: `${s.results.seq(1)} ${s.results.edit}` }),
    ).toBeNull();
    expect(results.queryByRole('columnheader', { name: s.results.columns.actions })).toBeNull();
    expect(screen.getByRole('button', { name: s.note })).toBeInTheDocument();
    expect(screen.queryByText(s.note)).toBeNull();
  });

  it('US3-5 교체된 LOT 은 회색 이력 줄(교체됨 · 부적합 번호)로만 남고 매칭 후보에서 빠진다', async () => {
    const user = userEvent.setup();
    const lots = [
      shipmentLot(7001, 'P2611-0001', 40),
      shipmentLot(7002, 'P2611-0002', 40),
      shipmentLot(7003, 'P2611-0003', 30, 'REPLACED'),
      shipmentLot(7004, 'P2611-0004', 30),
    ];
    renderShipmentOqc({ request: shipmentOqcRequest({ lots }) });

    const table = await lotsTable(3);
    const replacedRow = within(table.getByText('P2611-0003').closest('tr') as HTMLElement);
    expect(replacedRow.getByText(s.lots.replaced)).toBeInTheDocument();
    expect(replacedRow.getByText(/NC-261118-0003/)).toBeInTheDocument();

    const drawer = await openAddDrawer(user);
    expect(drawer.queryByRole('checkbox', { name: 'P2611-0003' })).toBeNull();
    expect(drawer.getByRole('checkbox', { name: 'P2611-0004' })).toBeChecked();
    expect(drawer.getByRole('checkbox', { name: 'P2611-0001' })).not.toBeChecked();
  });

  it('교체된 LOT 의 부적합은 검사 상세와 따로 「부적합 처분」 상자로 선다(omf-all-around#354)', async () => {
    const lots = [
      shipmentLot(7001, 'P2611-0001', 40),
      shipmentLot(7003, 'P2611-0003', 30, 'REPLACED'),
    ];
    renderShipmentOqc({ request: shipmentOqcRequest({ lots }) });

    expect(
      await screen.findByRole('region', { name: messages.dispositionDecision.box.title }),
    ).toBeInTheDocument();
  });

  it('교체된 LOT 이 없으면 처분 상자를 두지 않는다', async () => {
    renderShipmentOqc();

    await lotsTable();
    expect(
      screen.queryByRole('region', { name: messages.dispositionDecision.box.title }),
    ).toBeNull();
  });

  it('US3-1 Q4 필수 칸(필수 항목 · 매칭 · 판정)이 비면 [저장]이 잠긴다(omf-all-around#356)', async () => {
    const user = userEvent.setup();
    const { writes } = renderShipmentOqc({ withItems: true });

    const drawer = await openAddDrawer(user);
    expect(drawer.getByRole('button', { name: s.drawer.save })).toBeDisabled();
    for (const code of ['ACCEPTED', 'REJECTED', 'HELD'] as const) {
      expect(overallButton(drawer, code)).toBeDisabled();
    }
    await user.type(
      await drawer.findByRole('textbox', { name: iq.visual.checkValueLabel('외관') }),
      '긁힘 없음',
    );
    await user.click(
      within(drawer.getByRole('group', { name: '외관' })).getByRole('button', { name: iq.ok }),
    );
    expect(drawer.getByRole('button', { name: s.drawer.save })).toBeEnabled();
    await clearMatch(user, drawer);
    expect(drawer.getByRole('button', { name: s.drawer.save })).toBeDisabled();
    await user.click(drawer.getByRole('button', { name: s.drawer.save }));

    expect(writes).toHaveLength(0);
  });

  it('#493 항목을 비워도 파일이 있는 피킹 LOT 을 매칭하면 판정 · 저장이 열리고, 파일 없는 LOT 만이면 막힌다', async () => {
    const user = userEvent.setup();
    const { writes } = renderShipmentOqc({ withItems: true, lotFiles: [7002] });

    const drawer = await openAddDrawer(user);
    await clearMatch(user, drawer);
    expect(drawer.getByText(s.drawer.fileRequired)).toBeInTheDocument();
    await user.click(drawer.getByRole('checkbox', { name: 'P2611-0004' }));
    expect(overallButton(drawer, 'ACCEPTED')).toBeDisabled();
    expect(drawer.getByText(s.drawer.fileRequired)).toBeInTheDocument();

    await user.click(drawer.getByRole('checkbox', { name: 'P2611-0002' }));
    expect(await drawer.findByText(s.drawer.fileUnlocked)).toBeInTheDocument();
    await pickOverall(user, drawer, 'ACCEPTED');
    await user.click(drawer.getByRole('button', { name: s.drawer.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await writes[0]?.json()) as {
      matchedLotIds?: number[];
      measurements?: unknown[];
    };
    expect(body.matchedLotIds).toEqual(expect.arrayContaining([7002, 7004]));
    expect(body.measurements ?? []).toEqual([]);
  });

  it('#493 고른 파일은 바로 올리지 않고 [제출] 때 매칭한 피킹 LOT 에 올린 뒤 결과를 저장한다', async () => {
    const user = userEvent.setup();
    const { writes, uploads } = renderShipmentOqc({ withItems: true });

    const drawer = await openAddDrawer(user);
    await clearMatch(user, drawer);
    await user.click(drawer.getByRole('checkbox', { name: 'P2611-0004' }));
    await user.upload(
      drawer.getByTestId('direct-attach-input'),
      new File(['x'], 'picked.pdf', { type: 'application/pdf' }),
    );
    expect(await drawer.findByText(s.drawer.fileUnlocked)).toBeInTheDocument();
    expect(uploads).toEqual([]);

    await pickOverall(user, drawer, 'ACCEPTED');
    await user.click(drawer.getByRole('button', { name: s.drawer.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(uploads).toEqual(['7004']);
  });

  it('[되돌리기]는 LOT 매칭 바꿈부터 한 칸씩 되돌리고 적은 값은 남긴다 — [다시 실행]이 다시 건다(omf-all-around#356)', async () => {
    const user = userEvent.setup();
    renderShipmentOqc({ withItems: true });

    const drawer = await openAddDrawer(user);
    const text = await drawer.findByRole('textbox', { name: iq.visual.checkValueLabel('외관') });
    const lot = drawer.getByRole('checkbox', { name: 'P2611-0004' });
    const undo = drawer.getByRole('button', { name: iq.footer.undo });
    expect(lot).toBeChecked();

    await user.type(text, 'A');
    await user.click(lot);
    expect(lot).not.toBeChecked();

    await user.click(undo);
    expect(lot).toBeChecked();
    expect(text).toHaveValue('A');
    await user.click(undo);
    expect(text).toHaveValue('');
    expect(lot).toBeChecked();

    await user.click(drawer.getByRole('button', { name: iq.footer.redo }));
    await user.click(drawer.getByRole('button', { name: iq.footer.redo }));
    expect(text).toHaveValue('A');
    expect(lot).not.toBeChecked();
  });

  it('US3-4 판정만 골라 제출하면 매칭 · 판정을 작성중으로 보낸다(수량은 서버가 채운다)', async () => {
    const user = userEvent.setup();
    const { writes } = renderShipmentOqc();

    const drawer = await openAddDrawer(user);
    await pickOverall(user, drawer, 'ACCEPTED');
    await user.click(drawer.getByRole('button', { name: s.drawer.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await writes[0]?.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      inspectionRequestId: 4201,
      overallJudgmentCode: 'ACCEPTED',
      matchedLotIds: [7004],
      statusCode: 'DRAFT',
    });
    expect(body).not.toHaveProperty('reinspectionReasonCode');
  });

  it('US3-3 Q5 불합격 LOT 을 합격으로 덮으면 재검 사유가 필수다', async () => {
    const user = userEvent.setup();
    const { writes } = renderShipmentOqc();

    const drawer = await openAddDrawer(user);
    await user.click(drawer.getByRole('checkbox', { name: 'P2611-0004' }));
    await user.click(drawer.getByRole('checkbox', { name: 'P2611-0003' }));
    await pickOverall(user, drawer, 'ACCEPTED');
    expect(drawer.getByText(s.drawer.reasonHelp)).toBeInTheDocument();
    expect(
      drawer.getByText(s.drawer.reasonLine('P2611-0003', 2, '불합격', '합격')),
    ).toBeInTheDocument();

    expect(drawer.getByRole('button', { name: s.drawer.save })).toBeDisabled();
    expect(writes).toHaveLength(0);

    await user.click(drawer.getByRole('combobox', { name: s.drawer.reasonHeading }));
    await user.click(await screen.findByRole('option', { name: '재측정' }));
    await user.click(drawer.getByRole('button', { name: s.drawer.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(await writes[0]?.json()).toMatchObject({
      matchedLotIds: [7003],
      reinspectionReasonCode: 'RECHECK',
    });
  });

  it('US3-3 서버가 재검 사유를 요구하면(400) 드로어에 문구가 선다', async () => {
    const user = userEvent.setup();
    renderShipmentOqc({
      save: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'reinspectionReasonCode',
                code: 'REINSPECTION_REASON_REQUIRED',
                message: 'server',
              },
            ],
          },
          { status: 400 },
        ),
    });

    const drawer = await openAddDrawer(user);
    await pickOverall(user, drawer, 'HELD');
    await user.click(drawer.getByRole('button', { name: s.drawer.save }));

    expect(
      await drawer.findByText(s.drawer.ruleErrors.REINSPECTION_REASON_REQUIRED),
    ).toBeInTheDocument();
  });

  it('FR-009·T052 검사 기준 항목이 있으면 결과 서랍에 측정 칸이 서고, 판정한 항목만 측정치로 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderShipmentOqc({ withItems: true });

    const drawer = await openAddDrawer(user);
    await user.type(
      await drawer.findByRole('textbox', { name: iq.visual.checkValueLabel('외관') }),
      '긁힘 없음',
    );
    await user.click(
      within(drawer.getByRole('group', { name: '외관' })).getByRole('button', { name: iq.ok }),
    );
    expect(overallButton(drawer, 'ACCEPTED')).toHaveAttribute('aria-pressed', 'true');
    await user.click(drawer.getByRole('button', { name: s.drawer.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await writes[0]?.json()) as { measurements?: Record<string, unknown>[] };
    expect(body.measurements).toEqual([
      expect.objectContaining({
        inspectionItemSpecId: 7902,
        sampleNo: 1,
        textValue: '긁힘 없음',
        judgmentCode: 'ACCEPTED',
      }),
    ]);
  });

  it('XRF 항목이 있으면 XRF 구역이 서고, 원소 함량 · ND 를 부위 측정값 한 줄로 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderShipmentOqc({ withXrf: true });
    const part = xrfSpec.inspectionItemName;

    const drawer = await openAddDrawer(user);
    await user.type(await drawer.findByRole('textbox', { name: iq.xrf.cell(part, 'Cr') }), '42.85');
    await user.click(drawer.getByRole('button', { name: iq.xrf.ndLabel(part, 'Cd') }));
    expect(drawer.getByText(iq.xrf.summary(0, 0))).toBeInTheDocument();
    expect(overallButton(drawer, 'ACCEPTED')).toHaveAttribute('aria-pressed', 'true');
    await user.click(drawer.getByRole('button', { name: s.drawer.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await writes[0]?.json()) as { measurements?: Record<string, unknown>[] };
    expect(body.measurements).toEqual([
      expect.objectContaining({
        inspectionItemSpecId: 7903,
        sampleNo: 1,
        judgmentCode: 'ACCEPTED',
        xrf: {
          elements: [
            { elementCode: 'Cr', contentPpm: 42.85 },
            { elementCode: 'Cd', notDetected: true },
          ],
        },
      }),
    ]);
  });

  it('XRF 함량이 한도를 넘으면 자동 판정이 불합격이다', async () => {
    const user = userEvent.setup();
    renderShipmentOqc({ withXrf: true });
    const part = xrfSpec.inspectionItemName;

    const drawer = await openAddDrawer(user);
    await user.type(await drawer.findByRole('textbox', { name: iq.xrf.cell(part, 'Cr') }), '10');
    await user.type(drawer.getByRole('textbox', { name: iq.xrf.cell(part, 'Cd') }), '70.5');

    expect(drawer.getByText(iq.xrf.summary(1, 0))).toBeInTheDocument();
    expect(overallButton(drawer, 'REJECTED')).toHaveAttribute('aria-pressed', 'true');
  });

  it('FR-009·T052 판정 안 고른 마지막 결과를 [검사 결과 추가]로 고치면 저장된 측정치가 칸에 되살아나고 PUT 에 그대로 실린다', async () => {
    const user = userEvent.setup();
    const { writes } = renderShipmentOqc({
      withItems: true,
      request: shipmentOqcRequest({ results: [shipmentResult(1, '', [7001, 7002])] }),
      savedMeasurements: {
        9201: [
          {
            inspectionMeasurementId: 1,
            inspectionResultId: 9201,
            inspectionItemSpecId: 7902,
            sampleNo: 1,
            textValue: '찍힘',
            judgmentCode: 'REJECTED',
            measuredAt: '2026-11-18T03:00:00.000Z',
          },
        ],
      },
    });

    await user.click(await screen.findByRole('button', { name: s.results.add }));
    const drawer = within(await screen.findByRole('dialog', { name: s.drawer.editTitle(1) }));
    expect(await drawer.findByDisplayValue('찍힘')).toBeInTheDocument();
    await pickOverall(user, drawer, 'REJECTED');
    await user.click(drawer.getByRole('button', { name: s.drawer.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await writes[0]?.json()) as { measurements?: Record<string, unknown>[] };
    expect(body.measurements).toEqual([
      expect.objectContaining({
        inspectionItemSpecId: 7902,
        textValue: '찍힘',
        judgmentCode: 'REJECTED',
      }),
    ]);
  });

  it('#356 결과 서랍이 IQC 와 같은 짜임 — 검사일시 · 검사 수량(매칭 합) · 자동 판정 · 아래 줄 단추, 되돌리기 · 비우기 · 닫기 확인', async () => {
    const user = userEvent.setup();
    const { writes } = renderShipmentOqc({ withItems: true });

    const drawer = await openAddDrawer(user);
    expect(await drawer.findByText('IP-OQC-01')).toBeInTheDocument();
    expect(drawer.getByRole('heading', { name: iq.target.heading })).toBeInTheDocument();
    expect(drawer.queryByText('출하 기준A')).toBeNull();
    const qty = drawer.getByRole('textbox', { name: iq.lot.inspectedQty });
    expect(qty).toHaveValue('30');
    expect(qty).toHaveAttribute('readonly');
    await user.click(drawer.getByRole('checkbox', { name: 'P2611-0001' }));
    expect(qty).toHaveValue('70');
    expect(drawer.queryByText(iq.verdict.pending)).toBeNull();
    expect(overallButton(drawer, 'ACCEPTED')).toBeDisabled();
    expect(drawer.queryByLabelText(iq.verdict.reason)).toBeNull();

    await user.click(
      within(drawer.getByRole('group', { name: '외관' })).getByRole('button', { name: iq.ng }),
    );
    expect(overallButton(drawer, 'REJECTED')).toHaveAttribute('aria-pressed', 'true');
    // #504 자동 판정 옆 문구는 「불량 항목」(IQC·PQC·OQC 공용 문구)
    expect(drawer.getByText('(불량 항목 1)')).toBeInTheDocument();
    await user.click(drawer.getByRole('button', { name: iq.footer.undo }));
    expect(drawer.queryByText(iq.verdict.pending)).toBeNull();
    expect(overallButton(drawer, 'ACCEPTED')).toBeDisabled();
    await user.click(drawer.getByRole('button', { name: iq.footer.redo }));
    expect(overallButton(drawer, 'REJECTED')).toHaveAttribute('aria-pressed', 'true');
    await user.click(drawer.getByRole('button', { name: iq.footer.clear }));
    expect(drawer.queryByText(iq.verdict.pending)).toBeNull();
    expect(overallButton(drawer, 'ACCEPTED')).toBeDisabled();
    expect(drawer.getByRole('checkbox', { name: 'P2611-0001' })).toBeChecked();

    await user.click(drawer.getByRole('button', { name: s.drawer.cancel }));
    expect(await screen.findByText(messages.common.unsavedLeave.body)).toBeInTheDocument();
    const ask = screen
      .getByText(messages.common.unsavedLeave.body)
      .closest('dialog') as HTMLElement;
    await user.click(within(ask).getByRole('button', { name: messages.common.unsavedLeave.keep }));
    expect(screen.queryByText(messages.common.unsavedLeave.body)).toBeNull();
    expect(writes).toHaveLength(0);
  });

  it('판정을 고르지 않은 마지막 결과는 [검사 결과 추가]가 이어 고쳐 PUT 으로 매칭 · 판정 · 검사일시만 보낸다(#493)', async () => {
    const user = userEvent.setup();
    const { writes } = renderShipmentOqc({
      request: shipmentOqcRequest({ results: [shipmentResult(1, '', [7001, 7002])] }),
    });

    await user.click(await screen.findByRole('button', { name: s.results.add }));
    const drawer = within(await screen.findByRole('dialog', { name: s.drawer.editTitle(1) }));
    expect(await drawer.findByRole('checkbox', { name: 'P2611-0001' })).toBeChecked();
    await user.click(drawer.getByRole('checkbox', { name: 'P2611-0002' }));
    await pickOverall(user, drawer, 'REJECTED');
    await user.click(drawer.getByRole('button', { name: s.drawer.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.method).toBe('PUT');
    expect(writes[0]?.headers.get('If-Match')).toBe('1');
    expect(await writes[0]?.json()).toEqual({
      overallJudgmentCode: 'REJECTED',
      matchedLotIds: [7001],
      inspectedAt: '2026-11-18T08:12:00+07:00',
    });
  });

  it('Q16 생략으로 닫힌 의뢰는 IQC 와 같은 요약만 — 피킹 LOT 표 · 결과 추가가 없다(#353)', async () => {
    renderShipmentOqc({
      request: shipmentOqcRequest({ statusCode: 'SKIPPED', results: [], lotJudgments: [] }),
    });

    expect(await screen.findByText(messages.partsIqcInspection.skipped.notice)).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: messages.partsIqcInspection.skipped.band }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByText(messages.partsIqcInspection.lot.lotNo)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: s.results.add })).toBeNull();
    expect(screen.queryByRole('table', { name: s.lots.heading(4) })).toBeNull();
  });

  it('US3-6 피킹 LOT 이 없으면 빈 상태와 「결과를 추가할 수 없습니다」', async () => {
    renderShipmentOqc({
      request: shipmentOqcRequest({
        statusCode: 'REQUESTED',
        lots: [],
        results: [],
        lotJudgments: [],
        pickedLotCount: 0,
      }),
    });

    expect(await screen.findByText(s.lots.emptyTitle)).toBeInTheDocument();
    expect(screen.getByText(s.results.addBlocked)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: s.results.add })).toBeDisabled();
  });
});

describe('W-04-03 출하 OQC 새 흐름 — 목록', () => {
  it('Q4 의뢰번호 아래 지시서 번호, 피킹 LOT 수, LOT 판정 요약 칩이 보인다', async () => {
    renderShipmentOqc();

    const open = await screen.findByRole('button', { name: t.queue.openRow('IR-OQC-0201') });
    const row = within(open.closest('tr') as HTMLElement);
    expect(row.getByText('SR-261118-001')).toBeInTheDocument();
    expect(row.getByText(s.queue.pickedLots(4))).toBeInTheDocument();
    expect(row.getByText(s.overview.rejected(1))).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '생략' })).toBeNull();
  });
});
