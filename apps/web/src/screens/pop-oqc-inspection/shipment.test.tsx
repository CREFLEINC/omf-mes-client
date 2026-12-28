import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from '../../patterns/pop-identity';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { codeValuesResponse, overallJudgmentCodeValues, pageOf } from '../oqc-inspection/fixtures';
import {
  partnerNames,
  shipmentLot,
  shipmentOqcRequest,
  shipmentRequestForOqc,
  shipmentResult,
} from '../oqc-inspection/shipment-oqc-fixtures';
import type { InspectionRequestResponse } from '../oqc-inspection/types';
import { PopOqcInspectionScreen } from './screen';

const pop = messages.popOqcInspection;
const ps = messages.popOqcInspection.shipment;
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

const judgedRequest = shipmentOqcRequest({
  inspectionRequestId: 4202,
  inspectionRequestNo: 'IR-OQC-0202',
  shipmentRequestNo: 'SR-261118-002',
  lots: [shipmentLot(7101, 'P2611-0101', 40)],
  results: [shipmentResult(1, 'ACCEPTED', [7101])],
  lotJudgmentSummary: { notInspected: 0, accepted: 1, rejected: 0, held: 0 },
});

const lengthSpec = {
  inspectionItemSpecId: 7911,
  inspectionPlanVersionId: 3101,
  sequenceNo: 10,
  inspectionItemCode: 'LEN',
  inspectionItemName: '길이',
  dataTypeCode: 'NUMERIC',
  targetValue: 10,
  lowerLimit: 9.9,
  upperLimit: 10.1,
  measurementCount: 1,
  requiredFlag: true,
  automaticJudgment: true,
};
const pr = messages.pqcInspectionRegister.web.items;

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const renderPop = (
  workerNo: string | null = '900028',
  request = shipmentOqcRequest(),
  options: {
    withItems?: boolean;
    twoSamples?: boolean;
    noItems?: boolean;
    xrfOnly?: boolean;
    before?: InspectionRequestResponse[];
    serials?: unknown[];
  } = {},
) => {
  const saves: Request[] = [];
  const all: InspectionRequestResponse[] = [...(options.before ?? []), request, judgedRequest];

  const stubFetch: StubFetch = async (req) => {
    const url = new URL(req.url);
    const path = url.pathname;

    if (path === '/quality/inspection-requests') {
      return url.searchParams.get('pendingOnly') === 'true'
        ? jsonResponse({ items: all, page: pageOf(all.length) })
        : jsonResponse({ items: [], page: pageOf(0) });
    }
    const found = all.find(
      (each) => path === `/quality/inspection-requests/${String(each.inspectionRequestId)}`,
    );
    if (found !== undefined) return jsonResponse(found);
    if (path === '/quality/inspection-results' && req.method === 'GET') {
      return jsonResponse({ items: [], page: pageOf(0) });
    }
    if (path === '/quality/inspection-results' && req.method === 'POST') {
      saves.push(req.clone());
      return jsonResponse(
        { ...shipmentResult(3, 'ACCEPTED', [7004]), inspectionRound: 3 },
        {
          status: 201,
        },
      );
    }
    if (options.withItems === true && path === '/quality/inspection-plan-versions/3101/items') {
      return jsonResponse({
        items: [{ ...lengthSpec, measurementCount: options.twoSamples === true ? 2 : 1 }],
        page: pageOf(1),
      });
    }
    if (options.xrfOnly === true && path === '/quality/inspection-plan-versions/3101/items') {
      const xrf = {
        inspectionItemSpecId: 7912,
        inspectionPlanVersionId: 3101,
        sequenceNo: 20,
        inspectionItemCode: 'XRF1',
        inspectionItemName: 'RoHS XRF ① 몸체',
        dataTypeCode: 'XRF',
        measurementCount: 1,
        requiredFlag: true,
        automaticJudgment: true,
        xrfMaterialId: 1,
        xrfMaterialName: '수지 · PE',
        xrfLimits: [{ elementCode: 'Cd', upperLimitPpm: 70 }],
      };
      return jsonResponse({ items: [xrf], page: pageOf(1) });
    }
    if (options.noItems === true && path === '/quality/inspection-plan-versions/3101/items') {
      return jsonResponse({ items: [], page: pageOf(0) });
    }
    if (path === '/quality/inspection-requests/4201/oqc-serials') {
      return jsonResponse({ items: options.serials ?? [] });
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
    if (req.method === 'GET') return jsonResponse({ message: '없음' }, { status: 404 });
    throw new Error(`스텁에 없는 요청입니다: ${req.method} ${req.url}`);
  };

  renderWithProviders(
    <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo }}>
      <PopOqcInspectionScreen />
      <LocationProbe />
    </PopIdentityProvider>,
    { route: '/pop/oqc-inspection', fetch: stubFetch },
  );

  return { saves };
};

const openRequest = async (user: ReturnType<typeof userEvent.setup>, no = 'IR-OQC-0201') => {
  await user.click(await screen.findByRole('button', { name: pop.queue.selectRow(no) }));
  return within(await screen.findByRole('region', { name: /차 검사 결과 등록/u }));
};

describe('P-04-06 출하 OQC 새 흐름', () => {
  it('US3-4 판정을 고르고 [결과 저장]을 누르면 확인 창 없이 작성중으로 사번 헤더와 함께 보낸다', async () => {
    const user = userEvent.setup();
    const { saves } = renderPop();

    await openRequest(user);
    await user.click(screen.getByRole('radio', { name: s.judgments.ACCEPTED }));
    expect(screen.getByText(ps.bar.ready)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: ps.bar.save }));

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(saves[0]?.headers.get('X-Worker-No')).toBe('900028');
    expect(await saves[0]?.json()).toMatchObject({
      matchedLotIds: [7004],
      overallJudgmentCode: 'ACCEPTED',
      statusCode: 'DRAFT',
    });
    expect(await screen.findByText(ps.bar.saved(3))).toBeInTheDocument();
  });

  it('FR-009·T052 검사 기준 항목이 있으면 측정 칸이 서고, 잰 값(자동 판정)을 측정치로 함께 보낸다', async () => {
    const user = userEvent.setup();
    const { saves } = renderPop('900028', shipmentOqcRequest(), { withItems: true });

    await openRequest(user);
    await user.click(screen.getByRole('radio', { name: s.judgments.ACCEPTED }));
    await user.click(await screen.findByRole('tab', { name: new RegExp(pr.heading, 'u') }));
    await user.type(
      await screen.findByRole('textbox', { name: pr.valueLabel('길이', 1) }),
      '10.02',
    );
    await user.click(screen.getByRole('button', { name: ps.bar.save }));

    await waitFor(() => expect(saves).toHaveLength(1));
    const body = (await saves[0]?.json()) as { measurements?: Record<string, unknown>[] };
    expect(body.measurements).toEqual([
      expect.objectContaining({
        inspectionItemSpecId: 7911,
        sampleNo: 1,
        numericValue: 10.02,
        judgmentCode: 'ACCEPTED',
      }),
    ]);
  });

  it('#533 불합격 항목이 있는데 합격을 고르면 판정 변경 사유를 넣어야 저장되고 사유를 함께 보낸다', async () => {
    const user = userEvent.setup();
    const { saves } = renderPop('900028', shipmentOqcRequest(), { withItems: true });
    const change = messages.oqcInspection.result.judgmentChange;

    await openRequest(user);
    await user.click(await screen.findByRole('tab', { name: new RegExp(pr.heading, 'u') }));
    await user.type(await screen.findByRole('textbox', { name: pr.valueLabel('길이', 1) }), '12');
    expect(screen.queryByRole('textbox', { name: change.reason })).toBeNull();
    await user.click(screen.getByRole('radio', { name: s.judgments.ACCEPTED }));

    expect(screen.getByRole('button', { name: ps.bar.save })).toBeDisabled();
    expect(screen.getByText(ps.bar.blocked.changeReason)).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: change.reason }), '고객 승인');
    await user.click(screen.getByRole('button', { name: ps.bar.save }));

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(await saves[0]?.json()).toMatchObject({
      overallJudgmentCode: 'ACCEPTED',
      judgmentChangeReason: '고객 승인',
    });
  });

  it('XRF 항목은 POP 에서 받지 않고 관리웹에서 입력하라고 알린다 — 판정만 작성중으로 저장된다', async () => {
    const user = userEvent.setup();
    const { saves } = renderPop('900028', shipmentOqcRequest(), { xrfOnly: true });

    await openRequest(user);
    expect(await screen.findByText(messages.partsIqcInspection.xrf.onWeb(1))).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: s.judgments.ACCEPTED }));
    await user.click(screen.getByRole('button', { name: ps.bar.save }));

    await waitFor(() => expect(saves).toHaveLength(1));
    const body = (await saves[0]?.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ overallJudgmentCode: 'ACCEPTED', statusCode: 'DRAFT' });
    expect(body).not.toHaveProperty('measurements');
  });
});
