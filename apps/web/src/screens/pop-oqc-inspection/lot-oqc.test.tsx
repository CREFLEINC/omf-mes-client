import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import {
  codeValuesResponse,
  confirmedRound,
  overallJudgmentCodeValues,
  pageOf,
  queueItems,
  queueResponse,
  roundsResponse,
  waitingRequest,
} from '../oqc-inspection/fixtures';
import type { LotOqcLookup } from './lot-model';
import { PopOqcInspectionScreen } from './screen';

const t = messages.popLotOqc;
const items = messages.pqcInspectionRegister.web.items;

const LOOKUP: LotOqcLookup = {
  lotId: 9101,
  lotNo: 'P00000120261216000012',
  lotStatusCode: 'NORMAL',
  itemId: 2101,
  itemCode: 'SMHAADTTA25001',
  itemName: 'CASE LOWER ASSY',
  uomCode: 'EA',
  stocks: [{ warehouseId: 20, warehouseCode: 'WH20', warehouseName: 'MFG WH', qty: 100 }],
  receivableQty: 0,
  inspectionPlanVersionId: 3101,
  lastJudgment: null,
  blockedCode: null,
  workOrderNo: null,
  removalLocations: [],
  openDefectLots: [],
  removalBlockedCode: null,
};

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

const lengthSpec = {
  inspectionItemSpecId: 7904,
  inspectionPlanVersionId: 3101,
  sequenceNo: 30,
  inspectionItemCode: 'LEN',
  inspectionItemName: '길이',
  dataTypeCode: 'NUMERIC',
  measurementCount: 1,
  requiredFlag: true,
  automaticJudgment: false,
};

const xrfSpec = {
  inspectionItemSpecId: 7903,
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

const reasonValues = [
  {
    codeValueId: 9901,
    codeGroupId: 990,
    code: 'REMEASURE',
    codeName: '재측정',
    displayOrder: 1,
    isActive: true,
  },
];

const lotRequest: typeof waitingRequest = {
  ...waitingRequest,
  inspectionRequestId: 5101,
  inspectionRequestNo: 'IRQ-20261222-0004',
  targetTypeCode: 'LOT',
  targetId: LOOKUP.lotId,
  lotId: LOOKUP.lotId,
  lotNo: LOOKUP.lotNo,
  itemCode: LOOKUP.itemCode,
};

const savedResult = (judgment: string, nonconformanceNo: string | null = null) => ({
  inspectionRequestId: 5101,
  inspectionResultId: 6101,
  resultNo: 'IRS-20261217-0001',
  round: 1,
  overallJudgmentCode: judgment,
  lotStatusCode: judgment === 'ACCEPTED' ? 'NORMAL' : 'DEFECTIVE',
  nonconformanceNo,
});

const cancelledResult = (cancelledNonconformanceNo: string | null = null) => ({
  inspectionResultId: 6101,
  lotId: LOOKUP.lotId,
  lotNo: LOOKUP.lotNo,
  lotStatusCode: 'NORMAL',
  cancelledNonconformanceNo,
  cancelledAt: '2026-12-25T03:00:00Z',
});

const judgedLookup = (
  judgment: Partial<NonNullable<LotOqcLookup['lastJudgment']>> = {},
  lookup: Partial<LotOqcLookup> = {},
): LotOqcLookup => ({
  ...LOOKUP,
  ...lookup,
  lastJudgment: {
    judgmentCode: 'ACCEPTED',
    inspectionResultId: 6101,
    resultNo: 'IRS-20261225-0001',
    round: 1,
    inspectedAt: '2026-12-25T02:00:00Z',
    lotNo: LOOKUP.lotNo,
    cancelBlockedCode: null,
    removedQty: 0,
    defectLot: null,
    refills: [],
    givenTo: [],
    ...judgment,
  },
});

interface Options {
  lookups?: (LotOqcLookup | null)[];
  lotRequestStatus?: 'REQUESTED' | 'COMPLETED';
  lotOqcBlockedCode?: 'LOT_DEFECTIVE';
  withItems?: boolean;
  withXrf?: boolean;
  withNumeric?: boolean;
  saves?: (() => Response)[];
  cancels?: (() => Response)[];
  pickedRequests?: {
    inspectionRequestId: number;
    inspectionRequestNo: string;
    statusCode: string;
  }[];
}

const renderScreen = (options: Options = {}) => {
  const writes: Request[] = [];
  const cancels: Request[] = [];
  const openedRequests: number[] = [];
  const lookups = [...(options.lookups ?? [LOOKUP])];
  let lastLookup: LotOqcLookup | null = lookups[0] ?? null;

  const stubFetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/quality/lot-oqc-inspections:lookup') {
      if (lookups.length > 0) lastLookup = lookups.shift() ?? null;
      return lastLookup === null
        ? jsonResponse(
            {
              errors: [
                { scope: 'screen', code: 'NOT_FOUND', message: '이 공장의 LOT 이 아닙니다.' },
              ],
            },
            { status: 404 },
          )
        : jsonResponse(lastLookup);
    }
    if (request.method === 'POST' && path === '/quality/lot-oqc-inspections') {
      writes.push(request.clone());
      const next = options.saves?.shift();
      return next?.() ?? jsonResponse(savedResult('ACCEPTED'), { status: 201 });
    }
    if (request.method === 'POST' && /^\/quality\/lot-oqc-inspections\/\d+:cancel$/.test(path)) {
      cancels.push(request.clone());
      return options.cancels?.shift()?.() ?? jsonResponse(cancelledResult());
    }
    if (path.startsWith('/quality/oqc-lots/')) {
      return jsonResponse({
        lotNo: decodeURIComponent(path.split('/').at(-1) ?? ''),
        pickedRequests: (options.pickedRequests ?? []).map((request) => ({
          ...request,
          shipmentRequestId: 801,
        })),
      });
    }
    if (options.lotRequestStatus !== undefined) {
      const request5101 = {
        ...lotRequest,
        statusCode: options.lotRequestStatus,
        ...(options.lotOqcBlockedCode === undefined
          ? {}
          : { lotOqcBlockedCode: options.lotOqcBlockedCode }),
      };
      const done = options.lotRequestStatus === 'COMPLETED';
      if (path === '/quality/inspection-requests') {
        const asksPending = url.searchParams.get('pendingOnly') === 'true';
        return jsonResponse(queueResponse(asksPending === done ? [] : [request5101]));
      }
      if (path === '/quality/inspection-requests/5101') return jsonResponse(request5101);
      if (path === '/quality/inspection-results' && request.method === 'GET') {
        return jsonResponse(roundsResponse(done ? [confirmedRound] : []));
      }
    }
    if (/^\/quality\/inspection-requests\/\d+$/.test(path)) {
      const id = Number(path.split('/').at(-1));
      openedRequests.push(id);
      return jsonResponse(queueItems[0]);
    }
    if (path === '/quality/inspection-plan-versions/3101/items') {
      const list = [
        ...(options.withItems === true ? [appearanceSpec] : []),
        ...(options.withXrf === true ? [xrfSpec] : []),
        ...(options.withNumeric === true ? [lengthSpec] : []),
      ];
      return jsonResponse({ items: list, page: pageOf(list.length) });
    }
    if (path === '/quality/inspection-plan-versions/3101') {
      return jsonResponse({
        inspectionPlanVersion: { inspectionPlanVersionId: 3101, inspectionPlanId: 3001 },
        defectCodes: [],
      });
    }
    if (path === '/quality/defect-codes') {
      return jsonResponse({
        items: [
          {
            defectCodeId: 1,
            defectCode: 'APP',
            defectName: '외관',
            parentDefectCodeId: null,
            isActive: true,
          },
          {
            defectCodeId: 11,
            defectCode: 'SCR',
            defectName: '긁힘',
            parentDefectCodeId: 1,
            isActive: true,
          },
        ],
        page: pageOf(2),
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
    if (request.method === 'GET') return jsonResponse({ items: [], page: pageOf(0) });

    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
  };

  renderWithProviders(
    <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo: '900028' }}>
      <PopOqcInspectionScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { route: '/pop/oqc-inspection', fetch: stubFetch },
  );

  return { writes, cancels, openedRequests };
};

const scan = async (user: ReturnType<typeof userEvent.setup>, lotNo = LOOKUP.lotNo) => {
  await user.type(screen.getByRole('textbox', { name: t.scan.label }), `${lotNo}{Enter}`);
};

const submitButton = () => screen.getByRole('button', { name: t.bar.submit });

const judgmentTile = (name: string) =>
  within(screen.getByRole('radiogroup', { name: t.entry.judgment })).getByRole('radio', { name });

describe('OQC 검사 LOT 스캔 판정', () => {
  it('스캔한 LOT 을 항목 OK 로 합격 판정해 사번 · 멱등 키와 함께 저장하고 스캔 칸을 비운다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({ withItems: true });

    await scan(user);
    const head = await screen.findByRole('group', { name: t.lot.section });
    expect(within(head).getByText(LOOKUP.itemName)).toBeInTheDocument();
    expect(within(head).getByText(LOOKUP.itemCode)).toBeInTheDocument();
    expect(screen.getByText(t.lot.stockLine('MFG WH', '100', 'EA'))).toBeInTheDocument();
    expect(screen.queryByText(t.lot.receivable)).not.toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(screen.getByText(t.bar.judgment)).toBeInTheDocument();

    await user.type(
      await screen.findByRole('textbox', { name: items.valueLabel('외관', 1) }),
      '이상 없음',
    );
    await user.click(
      within(screen.getByRole('group', { name: items.judgmentLabel('외관', 1) })).getByRole(
        'button',
        { name: 'OK' },
      ),
    );
    await waitFor(() => {
      expect(judgmentTile(messages.oqcInspection.shipment.judgments.ACCEPTED)).toHaveAttribute(
        'aria-checked',
        'true',
      );
    });
    expect(screen.getByText(t.bar.ready)).toBeInTheDocument();

    await user.click(submitButton());

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    const [write] = writes;
    expect(write?.headers.get('X-Worker-No')).toBe('900028');
    expect(write?.headers.get('Idempotency-Key')).toBeTruthy();
    const body = (await write?.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ lotId: 9101, overallJudgmentCode: 'ACCEPTED' });
    expect(body.measurements).toEqual([
      expect.objectContaining({ inspectionItemSpecId: 7902, judgmentCode: 'ACCEPTED' }),
    ]);
    expect(body).not.toHaveProperty('reinspectionReasonCode');
    expect(body).not.toHaveProperty('defects');

    expect(
      await screen.findByText(t.saved.ACCEPTED(LOOKUP.itemName), { selector: 'b' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: t.scan.label })).toHaveValue('');
    expect(screen.queryByRole('button', { name: t.bar.submit })).not.toBeInTheDocument();
  });

  it('#533 NG 항목이 있는데 합격을 고르면 판정 변경 사유를 넣어야 저장되고 사유를 함께 보낸다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({ withItems: true });
    const change = messages.oqcInspection.result.judgmentChange;

    await scan(user);
    await user.click(
      within(await screen.findByRole('group', { name: items.judgmentLabel('외관', 1) })).getByRole(
        'button',
        { name: 'NG' },
      ),
    );
    expect(screen.queryByRole('textbox', { name: change.reason })).toBeNull();
    await user.click(judgmentTile(messages.oqcInspection.shipment.judgments.ACCEPTED));

    expect(submitButton()).toBeDisabled();
    expect(screen.getByText(t.bar.changeReason)).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: change.reason }), '한도 견본 확인');
    await user.click(submitButton());

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(await writes[0]?.json()).toMatchObject({
      overallJudgmentCode: 'ACCEPTED',
      judgmentChangeReason: '한도 견본 확인',
    });
  });

  it('필수 항목이 비어 있어도 고른 판정을 저장하고 빈 항목은 측정치에 싣지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({ withItems: true, withNumeric: true });

    await scan(user);
    await user.click(
      within(await screen.findByRole('group', { name: items.judgmentLabel('외관', 1) })).getByRole(
        'button',
        { name: 'OK' },
      ),
    );
    expect(submitButton()).toBeDisabled();

    await user.click(judgmentTile(messages.oqcInspection.shipment.judgments.ACCEPTED));
    expect(screen.getByText(t.bar.readyWithMissing(1))).toBeInTheDocument();
    await user.click(submitButton());

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    const body = (await writes[0]?.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ lotId: 9101, overallJudgmentCode: 'ACCEPTED' });
    expect(body.measurements).toEqual([expect.objectContaining({ inspectionItemSpecId: 7902 })]);
  });

  it('필수 항목이 비어 있어도 잘못 넣은 측정값이 있으면 저장을 막는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({ withItems: true, withNumeric: true });

    await scan(user);
    await user.type(
      await screen.findByRole('textbox', { name: items.valueLabel('길이', 1) }),
      '1..2',
    );
    await user.click(judgmentTile(messages.oqcInspection.shipment.judgments.ACCEPTED));

    expect(screen.getByText(t.bar.measurement)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(writes).toHaveLength(0);
  });

  it('XRF 항목이 있는 기준도 값 없이 판정을 저장하고, 기록되지 않는다고 알린다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({ withItems: true, withXrf: true });

    await scan(user);
    expect(await screen.findByText(t.entry.xrfNotRecorded(1))).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /RoHS XRF/u })).toBeNull();
    await user.click(judgmentTile(messages.oqcInspection.shipment.judgments.ACCEPTED));
    await user.click(submitButton());

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await writes[0]?.json()) as { overallJudgmentCode: string; measurements?: [] };
    expect(body.overallJudgmentCode).toBe('ACCEPTED');
    expect(body.measurements ?? []).toEqual([]);
  });

  it('판정할 수 없는 LOT 은 까닭을 보이고 판정 칸을 열지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({
      lookups: [{ ...LOOKUP, blockedCode: 'PQC_PENDING' }],
    });

    await scan(user);

    expect(await screen.findByText(t.blocked.PQC_PENDING.title)).toBeInTheDocument();
    expect(screen.getByText(t.bar.blocked)).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: t.entry.judgment })).not.toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(writes).toHaveLength(0);
  });

  it('출하 피킹된 LOT 은 그 LOT 의 출하 OQC 의뢰를 연다', async () => {
    const user = userEvent.setup();
    const { openedRequests } = renderScreen({
      lookups: [{ ...LOOKUP, blockedCode: 'LOT_ALREADY_PICKED' }],
      pickedRequests: [
        { inspectionRequestId: 7001, inspectionRequestNo: 'IR-OQC-DONE', statusCode: 'COMPLETED' },
        { inspectionRequestId: 7002, inspectionRequestNo: 'IR-OQC-OPEN', statusCode: 'REQUESTED' },
      ],
    });

    await scan(user);

    await waitFor(() => {
      expect(openedRequests).toContain(7002);
    });
    expect(await screen.findByText(t.scan.openedRequest('IR-OQC-OPEN'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.bar.submit })).not.toBeInTheDocument();
  });

  it('직전 판정이 보류면 재검사 사유를 골라야 저장되고 사유를 함께 보낸다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({
      lookups: [
        {
          ...LOOKUP,
          lastJudgment: {
            judgmentCode: 'HELD',
            resultNo: 'IRS-20261216-0001',
            round: 1,
            inspectedAt: '2026-12-16T03:22:00Z',
            lotNo: LOOKUP.lotNo,
            inspectionResultId: 6100,
            cancelBlockedCode: null,
            removedQty: 0,
            defectLot: null,
            refills: [],
            givenTo: [],
          },
        },
      ],
    });

    await scan(user);
    expect(
      await screen.findByText(
        t.lot.lastJudgment(1, messages.oqcInspection.shipment.judgments.HELD),
      ),
    ).toBeInTheDocument();
    await user.click(judgmentTile(messages.oqcInspection.shipment.judgments.ACCEPTED));
    expect(screen.getByText(t.bar.reason)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();

    await user.click(screen.getByRole('combobox', { name: t.entry.reason }));
    await user.click(await screen.findByRole('option', { name: '재측정' }));
    await user.click(submitButton());

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(await writes[0]?.json()).toMatchObject({
      overallJudgmentCode: 'ACCEPTED',
      reinspectionReasonCode: 'REMEASURE',
    });
  });

  it('불합격은 확인 창을 거쳐 저장하고 부적합 번호를 알린다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({
      saves: [() => jsonResponse(savedResult('REJECTED', 'NC-20261217-0001'), { status: 201 })],
    });

    await scan(user);
    await user.click(
      await screen.findByRole('radio', {
        name: messages.oqcInspection.shipment.judgments.REJECTED,
      }),
    );
    await user.click(screen.getByRole('button', { name: t.entry.defectAdd }));
    await user.click(screen.getByRole('combobox', { name: t.entry.defectCode }));
    await user.click(await screen.findByRole('option', { name: '외관 > 긁힘' }));
    expect(screen.getByText(t.bar.defects)).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: t.entry.defectQty }), '3');

    await user.click(submitButton());
    const dialog = await screen.findByRole('dialog', { name: t.confirm.REJECTED.title });
    await user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.dialog.cancel }),
    );
    expect(writes).toHaveLength(0);

    await user.click(submitButton());
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: t.confirm.submit }),
    );

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(await writes[0]?.json()).toMatchObject({
      overallJudgmentCode: 'REJECTED',
      defects: [{ defectCodeId: 11, defectQty: 3 }],
    });
    expect(await screen.findByText(t.saved.nonconformance('NC-20261217-0001'))).toBeInTheDocument();
  });

  it('응답을 못 받아 다시 저장하면 같은 멱등 키 · 같은 본문으로 보낸다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({
      saves: [() => jsonResponse({ message: '서버 오류' }, { status: 500 })],
    });

    await scan(user);
    await user.click(
      await screen.findByRole('radio', {
        name: messages.oqcInspection.shipment.judgments.ACCEPTED,
      }),
    );
    await user.click(submitButton());
    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    await user.click(submitButton());
    await waitFor(() => {
      expect(writes).toHaveLength(2);
    });

    const [first, second] = writes;
    expect(second?.headers.get('Idempotency-Key')).toBe(first?.headers.get('Idempotency-Key'));
    expect(await second?.json()).toEqual(await first?.json());
  });

  it('대기 목록에서 LOT 의뢰를 고르면 스캔한 것과 같은 LOT 판정으로 저장한다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({ lotRequestStatus: 'REQUESTED' });
    const row = await screen.findByRole('button', {
      name: messages.popOqcInspection.queue.selectRow(lotRequest.inspectionRequestNo),
    });
    expect(row).toHaveTextContent(LOOKUP.itemCode);
    expect(row).toHaveTextContent(LOOKUP.lotNo);
    expect(row).not.toHaveTextContent('#');

    await user.click(row);
    await user.click(
      await screen.findByRole('radio', {
        name: messages.oqcInspection.shipment.judgments.ACCEPTED,
      }),
    );
    expect(row).toHaveAttribute('aria-pressed', 'true');
    await user.click(submitButton());

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(await writes[0]?.json()).toMatchObject({
      lotId: LOOKUP.lotId,
      overallJudgmentCode: 'ACCEPTED',
    });
  });

  it('완료 목록의 LOT 의뢰는 결과를 보이고, 재검사를 누르면 LOT 판정을 연다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({ lotRequestStatus: 'COMPLETED' });
    await user.click(
      await screen.findByRole('tab', {
        name: new RegExp(messages.popOqcInspection.queue.doneHeading, 'u'),
      }),
    );
    await user.click(
      await screen.findByRole('button', {
        name: messages.popOqcInspection.queue.selectRow(lotRequest.inspectionRequestNo),
      }),
    );
    expect(
      await screen.findByText(messages.popOqcInspection.result.columns.confirmedAt),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.popOqcInspection.bar.reinspect }));
    await user.click(
      await screen.findByRole('radio', {
        name: messages.oqcInspection.shipment.judgments.ACCEPTED,
      }),
    );
    await user.click(submitButton());
    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(await writes[0]?.json()).toMatchObject({ lotId: LOOKUP.lotId });
  });

  const cancelButton = () => screen.findByRole('button', { name: t.cancel.button });
  const confirmCancel = async (user: ReturnType<typeof userEvent.setup>) => {
    const dialog = await screen.findByRole('dialog', { name: t.cancel.title });
    await user.click(within(dialog).getByRole('button', { name: t.cancel.button }));
  };
  const openDoneRequest = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      await screen.findByRole('tab', {
        name: new RegExp(messages.popOqcInspection.queue.doneHeading, 'u'),
      }),
    );
    await user.click(
      await screen.findByRole('button', {
        name: messages.popOqcInspection.queue.selectRow(lotRequest.inspectionRequestNo),
      }),
    );
  };

  it('저장 직후 안내에서 판정을 취소하면 사번 · 멱등 키를 보내고 그 LOT 을 다시 연다', async () => {
    const user = userEvent.setup();
    const { cancels } = renderScreen();
    await scan(user);
    await user.click(
      await screen.findByRole('radio', {
        name: messages.oqcInspection.shipment.judgments.ACCEPTED,
      }),
    );
    await user.click(submitButton());

    await user.click(await cancelButton());
    expect(cancels).toHaveLength(0);
    await confirmCancel(user);

    await waitFor(() => {
      expect(cancels).toHaveLength(1);
    });
    expect(new URL(cancels[0]?.url ?? '').pathname).toBe(
      '/quality/lot-oqc-inspections/6101:cancel',
    );
    expect(cancels[0]?.headers.get('X-Worker-No')).toBe('900028');
    expect(cancels[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(await screen.findByText(t.cancel.done(LOOKUP.itemName))).toBeInTheDocument();
    expect(await screen.findByRole('radiogroup', { name: t.entry.judgment })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('불합격으로 막힌 LOT 을 다시 스캔해 취소하면 바로 판정할 수 있다', async () => {
    const user = userEvent.setup();
    renderScreen({
      lookups: [
        judgedLookup({ judgmentCode: 'REJECTED' }, { blockedCode: 'LOT_DEFECTIVE' }),
        LOOKUP,
      ],
      cancels: [() => jsonResponse(cancelledResult('NC-20261225-0001'))],
    });
    await scan(user);
    expect(await screen.findByText(t.blocked.LOT_DEFECTIVE.title)).toBeInTheDocument();
    await user.click(await cancelButton());
    expect(await screen.findByText(t.cancel.bodyRejected)).toBeInTheDocument();
    await confirmCancel(user);

    expect(
      await screen.findByText(t.cancel.doneWithNonconformance(LOOKUP.itemName, 'NC-20261225-0001')),
    ).toBeInTheDocument();
    expect(await screen.findByRole('radiogroup', { name: t.entry.judgment })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.cancel.button })).not.toBeInTheDocument();
  });

  it('취소할 수 없는 판정은 버튼 대신 이유를 보인다', async () => {
    const user = userEvent.setup();
    renderScreen({ lookups: [judgedLookup({ cancelBlockedCode: 'STOCK_MOVED' })] });
    await scan(user);
    expect(await screen.findByText(t.cancel.blocked.STOCK_MOVED)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.cancel.button })).not.toBeInTheDocument();
  });

  it('응답을 못 받으면 같은 멱등 키로 다시 보내고, 거절되면 이유를 보이고 막는다', async () => {
    const user = userEvent.setup();
    const { cancels } = renderScreen({
      lookups: [judgedLookup()],
      cancels: [
        () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
        () =>
          jsonResponse(
            { conflictCause: 'user', code: 'LOT_ALREADY_PICKED', message: '피킹된 LOT' },
            { status: 409 },
          ),
      ],
    });
    await scan(user);
    await user.click(await cancelButton());
    await confirmCancel(user);
    await waitFor(() => {
      expect(cancels).toHaveLength(1);
    });
    const dialog = screen.getByRole('dialog', { name: t.cancel.title });
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: t.cancel.button })).toBeEnabled();
    });
    await confirmCancel(user);

    expect(
      await within(dialog).findByText(t.cancel.blocked.LOT_ALREADY_PICKED),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: t.cancel.button })).toBeDisabled();
    expect(cancels[1]?.headers.get('Idempotency-Key')).toBe(
      cancels[0]?.headers.get('Idempotency-Key'),
    );
  });

  it('판정 완료 목록에서 마지막 판정을 취소한다', async () => {
    const user = userEvent.setup();
    const { cancels } = renderScreen({
      lotRequestStatus: 'COMPLETED',
      lookups: [judgedLookup({ inspectionResultId: confirmedRound.inspectionResultId }), LOOKUP],
    });
    await openDoneRequest(user);
    const button = await cancelButton();
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.click(button);
    await confirmCancel(user);
    await waitFor(() => {
      expect(cancels).toHaveLength(1);
    });
    expect(new URL(cancels[0]?.url ?? '').pathname).toBe(
      `/quality/lot-oqc-inspections/${String(confirmedRound.inspectionResultId)}:cancel`,
    );
    expect(await screen.findByRole('radiogroup', { name: t.entry.judgment })).toBeInTheDocument();
  });

  it('판정 완료 목록에서 취소할 수 없는 판정은 이유를 보이고 버튼을 막는다', async () => {
    const user = userEvent.setup();
    renderScreen({
      lotRequestStatus: 'COMPLETED',
      lookups: [
        judgedLookup({
          inspectionResultId: confirmedRound.inspectionResultId,
          cancelBlockedCode: 'NOT_POP_RESULT',
        }),
      ],
    });
    await openDoneRequest(user);
    expect(await screen.findByText(t.cancel.blocked.NOT_POP_RESULT)).toBeInTheDocument();
    expect(await cancelButton()).toBeDisabled();
  });
});
