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
import { toShipmentRequestRef } from '../oqc-inspection/shipment-oqc-queries';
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

const judgmentSteps = (
  user: ReturnType<typeof userEvent.setup>,
  panel: ReturnType<typeof within>,
) => {
  const toTab = async (name: RegExp) => {
    await user.click(await panel.findByRole('tab', { name }));
  };
  return {
    typeValue: async (value: string) => {
      await toTab(new RegExp(pr.heading, 'u'));
      const box = await screen.findByRole('textbox', { name: pr.valueLabel('길이', 1) });
      await user.clear(box);
      if (value !== '') await user.type(box, value);
    },
    checked: async (): Promise<string | null> => {
      await panel.findByRole('radio', { name: s.judgments.ACCEPTED });
      const names = [s.judgments.ACCEPTED, s.judgments.REJECTED, s.judgments.HELD];
      return (
        names.find((name) => panel.queryByRole('radio', { name, checked: true }) !== null) ?? null
      );
    },
  };
};

const openRequest = async (user: ReturnType<typeof userEvent.setup>, no = 'IR-OQC-0201') => {
  await user.click(await screen.findByRole('button', { name: pop.queue.selectRow(no) }));
  return within(await screen.findByRole('region', { name: /차 검사 결과 등록/u }));
};

describe('P-04-06 출하 OQC 새 흐름', () => {
  it('Q4 목록 카드에 지시서 번호와 LOT 판정 요약이 보이고, 판정을 마친 열린 의뢰는 「판정 완료」 탭에 선다', async () => {
    const user = userEvent.setup();
    renderPop();

    const card = await screen.findByRole('button', { name: pop.queue.selectRow('IR-OQC-0201') });
    expect(within(card).getByText('SR-261118-001')).toBeInTheDocument();
    expect(within(card).getByText(s.overview.rejected(1))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: pop.queue.selectRow('IR-OQC-0202') })).toBeNull();

    await user.click(screen.getByRole('tab', { name: new RegExp(pop.queue.doneHeading, 'u') }));
    expect(
      await screen.findByRole('button', { name: pop.queue.selectRow('IR-OQC-0202') }),
    ).toBeInTheDocument();
  });

  it('#334 판정 불가(피킹 LOT 없음) 의뢰는 판정 대기 목록 맨 아래로, 고른 의뢰는 그대로', async () => {
    const user = userEvent.setup();
    const noLot = shipmentOqcRequest({
      inspectionRequestId: 4209,
      inspectionRequestNo: 'IR-OQC-0209',
      shipmentRequestNo: 'SR-261118-009',
      statusCode: 'REQUESTED',
      lots: [],
      results: [],
      pickedLotCount: 0,
      lotJudgmentSummary: { notInspected: 0, accepted: 0, rejected: 0, held: 0 },
    });
    renderPop('900028', shipmentOqcRequest(), { before: [noLot] });

    const judgeable = await screen.findByRole('button', {
      name: pop.queue.selectRow('IR-OQC-0201'),
    });
    const blocked = screen.getByRole('button', { name: pop.queue.selectRow('IR-OQC-0209') });
    expect(within(blocked).getByText(ps.cannotJudge)).toBeInTheDocument();
    expect(
      judgeable.compareDocumentPosition(blocked) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(blocked);
    expect(blocked).toHaveAttribute('aria-pressed', 'true');
    expect((await screen.findAllByText(ps.form.noLots)).length).toBeGreaterThan(0);
  });

  it('US3-1·Q4 목록 카드는 품목 코드와 「피킹 LOT n개 · 합 단위」를 보인다(품목 번호 #id 가 아니다)', async () => {
    renderPop(
      '900028',
      shipmentOqcRequest({
        itemCode: 'FG-A100',
        itemName: '센서 모듈 A',
        uomCode: 'EA',
        pickedQty: 110,
      }),
    );

    const card = await screen.findByRole('button', { name: pop.queue.selectRow('IR-OQC-0201') });
    expect(within(card).getByText('FG-A100')).toBeInTheDocument();
    expect(within(card).getByText(ps.cardLots(4, '110 EA'))).toBeInTheDocument();
    expect(within(card).queryByText(/#2101/u)).toBeNull();
  });

  it('US3-1·Q4 머리에 품목 코드·이름, 목표·피킹·초과, 고객·납품처가 서고 피킹 LOT 줄에 창고·위치 몫(적치 대기)이 보인다', async () => {
    const user = userEvent.setup();
    renderPop(
      '900028',
      shipmentOqcRequest({ itemCode: 'FG-A100', itemName: '센서 모듈 A', uomCode: 'EA' }),
    );

    await openRequest(user);

    expect(await screen.findByText(partnerNames[501] as string)).toBeInTheDocument();
    expect(screen.getByText(partnerNames[502] as string)).toBeInTheDocument();
    expect(screen.getByText('100 EA')).toBeInTheDocument();
    expect(screen.getByText('140 EA')).toBeInTheDocument();
    const band = screen.getByRole('group', { name: ps.bandLabel });
    expect(within(band).getByText('센서 모듈 A')).toBeInTheDocument();
    expect(within(band).getByText('FG-A100')).toBeInTheDocument();
    expect(within(band).getByText(ps.target)).toBeInTheDocument();
    expect(within(band).getByText(ps.picked)).toBeInTheDocument();
    expect(within(band).getByText(ps.over)).toBeInTheDocument();
    expect(within(band).getByText('40 EA')).toBeInTheDocument();
    expect(
      screen.getByText(
        `${s.lots.portion('창고A', 'A-01-01', '30 EA')} · ${s.lots.portion('창고A', ps.staging, '10 EA')}`,
      ),
    ).toBeInTheDocument();
  });

  it('US3-4 수량 칸이 없고, 새 결과는 미검사 LOT 만 미리 체크한다', async () => {
    const user = userEvent.setup();
    renderPop();

    const match = await openRequest(user);
    expect(match.getByRole('checkbox', { name: 'P2611-0004' })).toBeChecked();
    expect(match.getByRole('checkbox', { name: 'P2611-0001' })).not.toBeChecked();
    expect(screen.queryByLabelText(pop.result.fields.accepted)).toBeNull();
    expect(screen.queryByText(s.note)).toBeNull();
    expect(screen.getByText(ps.bar.blocked.judgment)).toBeInTheDocument();
  });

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

  it('전체 선택은 피킹 LOT 을 모두 체크하고 한 번 더 누르면 모두 푼다', async () => {
    const user = userEvent.setup();
    renderPop();

    const match = await openRequest(user);
    const all = match.getByRole('checkbox', { name: ps.form.match.selectAll });
    const lots = () => match.getAllByRole('checkbox', { name: /^P2611-/u });
    expect(all).not.toBeChecked();

    await user.click(all);
    expect(all).toBeChecked();
    for (const lot of lots()) expect(lot).toBeChecked();

    await user.click(all);
    for (const lot of lots()) expect(lot).not.toBeChecked();
  });

  it('측정값을 넣고 Enter 를 누르면 다음 시료 칸으로 옮긴다', async () => {
    const user = userEvent.setup();
    renderPop('900028', shipmentOqcRequest(), { withItems: true, twoSamples: true });

    await openRequest(user);
    await user.click(await screen.findByRole('tab', { name: new RegExp(pr.heading, 'u') }));
    const first = await screen.findByRole('textbox', { name: pr.valueLabel('길이', 1) });
    const second = screen.getByRole('textbox', { name: pr.valueLabel('길이', 2) });
    await user.type(first, '10.02{Enter}');

    await waitFor(() => {
      expect(second).toHaveFocus();
    });
    expect(first).toHaveValue('10.02');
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

  it('FR-009·T052 수치 항목에 숫자가 아닌 값을 넣으면 저장이 잠기고 바닥 띠가 이유를 말한다', async () => {
    const user = userEvent.setup();
    renderPop('900028', shipmentOqcRequest(), { withItems: true });

    await openRequest(user);
    await user.click(screen.getByRole('radio', { name: s.judgments.ACCEPTED }));
    await user.click(await screen.findByRole('tab', { name: new RegExp(pr.heading, 'u') }));
    await user.type(await screen.findByRole('textbox', { name: pr.valueLabel('길이', 1) }), 'abc');

    expect(screen.getByText(ps.bar.blocked.measurement)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ps.bar.save })).toBeDisabled();
  });

  it('#508 검사 항목이 모두 OK 면 최종 판정이 합격, NG 가 있으면 불합격으로 들어가고 값을 지우면 비워진다', async () => {
    const user = userEvent.setup();
    renderPop('900028', shipmentOqcRequest(), { withItems: true });
    const panel = await openRequest(user);
    const steps = judgmentSteps(user, panel);

    expect(await steps.checked()).toBeNull();
    await steps.typeValue('10.02');
    expect(await steps.checked()).toBe(s.judgments.ACCEPTED);
    await steps.typeValue('10.5');
    expect(await steps.checked()).toBe(s.judgments.REJECTED);
    await steps.typeValue('');
    expect(await steps.checked()).toBeNull();
  });

  it('#508 작업자가 직접 고른 판정은 항목을 다시 고칠 때까지 그대로 둔다', async () => {
    const user = userEvent.setup();
    renderPop('900028', shipmentOqcRequest(), { withItems: true });
    const panel = await openRequest(user);
    const steps = judgmentSteps(user, panel);

    await steps.typeValue('10.5');
    expect(await steps.checked()).toBe(s.judgments.REJECTED);
    await user.click(screen.getByRole('radio', { name: s.judgments.HELD }));
    expect(await steps.checked()).toBe(s.judgments.HELD);
    await steps.typeValue('10.02');
    expect(await steps.checked()).toBe(s.judgments.ACCEPTED);
  });

  it('US3-1 매칭을 모두 풀면 저장이 잠기고 바닥 띠가 이유를 말한다', async () => {
    const user = userEvent.setup();
    renderPop();

    const match = await openRequest(user);
    await user.click(match.getByRole('checkbox', { name: 'P2611-0004' }));
    await user.click(screen.getByRole('radio', { name: s.judgments.ACCEPTED }));

    expect(screen.getByText(ps.bar.blocked.match)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ps.bar.save })).toBeDisabled();
  });

  it('US3-3 Q5 불합격 LOT 을 합격으로 덮으면 재검 사유를 받아야 저장된다', async () => {
    const user = userEvent.setup();
    const { saves } = renderPop();

    const match = await openRequest(user);
    await user.click(match.getByRole('checkbox', { name: 'P2611-0004' }));
    await user.click(match.getByRole('checkbox', { name: 'P2611-0003' }));
    await user.click(screen.getByRole('radio', { name: s.judgments.ACCEPTED }));

    expect(screen.getByText(ps.bar.blocked.reason)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ps.bar.save })).toBeDisabled();

    await user.click(screen.getByRole('combobox', { name: s.drawer.reasonHeading }));
    await user.click(await screen.findByRole('option', { name: '재측정' }));
    await user.click(screen.getByRole('button', { name: ps.bar.save }));

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(await saves[0]?.json()).toMatchObject({
      matchedLotIds: [7003],
      reinspectionReasonCode: 'RECHECK',
    });
  });

  it('US3-5 교체된 LOT 은 「교체로 빠진 LOT」 아래로 가고 매칭 후보에서 빠진다', async () => {
    const user = userEvent.setup();
    renderPop(
      '900028',
      shipmentOqcRequest({
        lots: [
          shipmentLot(7001, 'P2611-0001', 40),
          shipmentLot(7002, 'P2611-0002', 40),
          shipmentLot(7003, 'P2611-0003', 30, 'REPLACED'),
          shipmentLot(7004, 'P2611-0004', 30),
        ],
      }),
    );

    const match = await openRequest(user);
    expect(match.queryByRole('checkbox', { name: 'P2611-0003' })).toBeNull();
    expect(screen.getByText(ps.lotsReplacedHeading)).toBeInTheDocument();
    expect(await screen.findByText(/NC-261118-0003/)).toBeInTheDocument();
    expect(
      screen.getByText(/^2차 불합격, PDA 교체 .* 작업자A, 부적합 NC-261118-0003$/u),
    ).toBeInTheDocument();
  });

  it('사번이 없으면 저장이 잠긴다', async () => {
    const user = userEvent.setup();
    const { saves } = renderPop(null);

    await openRequest(user);
    await user.click(screen.getByRole('radio', { name: s.judgments.ACCEPTED }));

    expect(screen.getByRole('button', { name: ps.bar.save })).toBeDisabled();
    expect(screen.getByText(pop.bar.blocked.worker)).toBeInTheDocument();
    expect(saves).toHaveLength(0);
  });

  it('#334 검사 항목이 0개면 결과 등록에 「검사 항목」 칸째 없다(제목 · 안내 없음)', async () => {
    const user = userEvent.setup();
    renderPop('900028', shipmentOqcRequest(), { noItems: true });

    const region = await openRequest(user);
    expect(region.getByText(ps.form.match.matchHeading)).toBeInTheDocument();
    await waitFor(() => {
      expect(region.queryByText(pr.heading)).toBeNull();
    });
    expect(region.queryByText(messages.pqcInspection.measurements.noItems)).toBeNull();
  });

  it('#334 [시리얼 검사 기록]은 바닥 띠 [결과 저장] 왼쪽에 서고 창을 연다', async () => {
    const user = userEvent.setup();
    renderPop();

    const region = await openRequest(user);
    expect(region.queryByRole('button', { name: pop.serial.open })).toBeNull();
    const serialButton = screen.getByRole('button', { name: pop.serial.open });
    const saveButton = screen.getByRole('button', { name: ps.bar.save });
    expect(
      serialButton.compareDocumentPosition(saveButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await user.click(serialButton);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('#334 검사 결과 탭은 회차마다 저장된 시리얼(번호 · OK/NG)을 보인다', async () => {
    const user = userEvent.setup();
    renderPop('900028', shipmentOqcRequest(), {
      serials: [
        {
          serialNumberId: 1,
          serialNo: 'SN-RESULT-1',
          lotId: 7001,
          lotNo: 'P2611-0001',
          firstJudgmentCode: 'NG',
          finalJudgmentCode: 'NG',
          inspectedAt: '2026-11-18T01:00:00Z',
          inspectionResultId: 9201,
          inspectionRound: 1,
        },
      ],
    });

    await openRequest(user);
    await user.click(screen.getByRole('tab', { name: new RegExp(s.results.title, 'u') }));
    const serials = await screen.findByLabelText(ps.results.serials(1));
    expect(within(serials).getByText('SN-RESULT-1')).toBeInTheDocument();
    expect(within(serials).getByText(messages.oqcInspection.serials.ng)).toBeInTheDocument();
  });

  it('합격으로 판정된 의뢰는 [출하로 가기]가 주 단추이고, 누르면 그 요청서 번호로 출하 완료 화면에 간다', async () => {
    const user = userEvent.setup();
    renderPop();

    await user.click(
      await screen.findByRole('tab', { name: new RegExp(pop.queue.doneHeading, 'u') }),
    );
    await user.click(
      await screen.findByRole('button', { name: pop.queue.selectRow('IR-OQC-0202') }),
    );
    const goShip = await screen.findByRole('button', { name: ps.bar.goShip });
    expect(goShip).toHaveClass('pu-btn', 'primary');
    expect(screen.getByRole('button', { name: ps.bar.reinspect })).not.toHaveClass('primary');

    await user.click(goShip);

    expect(screen.getByTestId('location')).toHaveTextContent(
      '/pop/shipment-complete?no=SR-261118-002',
    );
  });

  it('#334 판정 완료 의뢰는 결과 등록 없이 [재검사]만 서고, 누르면 재검사 회차로 열리고 [취소]로 닫힌다', async () => {
    const user = userEvent.setup();
    const { saves } = renderPop();

    await user.click(
      await screen.findByRole('tab', { name: new RegExp(pop.queue.doneHeading, 'u') }),
    );
    await user.click(
      await screen.findByRole('button', { name: pop.queue.selectRow('IR-OQC-0202') }),
    );
    const reinspect = await screen.findByRole('button', { name: ps.bar.reinspect });
    expect(screen.queryByRole('region', { name: /차 (재)?검사 결과 등록/u })).toBeNull();
    expect(screen.getByRole('region', { name: ps.lotsTitle })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: s.results.title })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: new RegExp(s.results.title, 'u') })).toBeNull();
    expect(reinspect).toHaveClass('pu-btn');
    expect(screen.queryByRole('button', { name: ps.bar.save })).toBeNull();
    expect(screen.queryByRole('button', { name: pop.serial.open })).toBeNull();

    await user.click(reinspect);
    expect(
      await screen.findByRole('region', { name: ps.form.reinspectHeading(2) }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ps.bar.save })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: pop.serial.open })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.cancel }));
    expect(screen.queryByRole('region', { name: ps.form.reinspectHeading(2) })).toBeNull();
    expect(screen.getByRole('button', { name: ps.bar.reinspect })).toBeInTheDocument();
    expect(saves).toHaveLength(0);
  });

  it('#334 판정 대기 의뢰는 [재검사] 없이 결과 등록이 바로 선다', async () => {
    const user = userEvent.setup();
    renderPop();

    await openRequest(user);
    expect(screen.getByRole('region', { name: ps.form.heading(3) })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ps.bar.reinspect })).toBeNull();
    expect(screen.queryByRole('button', { name: messages.common.cancel })).toBeNull();
  });

  it('#334 판정 대기인데 저장된 결과가 없으면 「검사 결과」 탭 없이 피킹 LOT 현황 제목만 선다', async () => {
    const user = userEvent.setup();
    renderPop('900028', shipmentOqcRequest({ results: [] }));

    await openRequest(user);
    expect(screen.getByRole('region', { name: ps.lotsTitle })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: new RegExp(s.results.title, 'u') })).toBeNull();
  });
});

describe('P-04-06 — 피처 012 LOT 의 출고 창고', () => {
  it('US3-5 같은 품목이 창고별 라인으로 나뉘어도 LOT 마다 라인 · 창고 · 공장을 안다', () => {
    const base = shipmentRequestForOqc();
    const [line] = base.lines ?? [];
    const request = {
      ...base,
      lines: [
        {
          ...line,
          warehouse: {
            warehouseId: 11,
            warehouseCode: 'WH-A',
            warehouseName: '창고A',
            plantId: 1,
            plantName: '1공장',
          },
        },
      ],
    } as typeof base;
    const firstLot = line?.lots[0];
    const ref = toShipmentRequestRef(request, line?.itemId ?? 0, { customer: null, shipTo: null });

    expect(ref.lotPlaceOf(firstLot?.lotId ?? 0)).toEqual({
      lineNo: 1,
      warehouseName: '창고A',
      plantName: '1공장',
    });
    expect(pop.bu012.lotPlace(1, '창고A', '1공장')).toBe('라인 1, 창고A (1공장)');
  });

  it('US3-5·US6-1 화면의 피킹 LOT 줄에 라인과 출고 창고(옛 라인은 「창고 미지정」)가 보인다', async () => {
    const user = userEvent.setup();
    renderPop();

    await openRequest(user);

    expect((await screen.findAllByText(pop.bu012.lotLineOnly(1))).length).toBeGreaterThan(0);
  });
});
