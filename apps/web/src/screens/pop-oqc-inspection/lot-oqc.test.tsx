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

interface Options {
  lookups?: (LotOqcLookup | null)[];
  lotRequestStatus?: 'REQUESTED' | 'COMPLETED';
  lotOqcBlockedCode?: 'LOT_DEFECTIVE';
  withItems?: boolean;
  withXrf?: boolean;
  withNumeric?: boolean;
  saves?: (() => Response)[];
  pickedRequests?: {
    inspectionRequestId: number;
    inspectionRequestNo: string;
    statusCode: string;
  }[];
}

const renderScreen = (options: Options = {}) => {
  const writes: Request[] = [];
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

  return { writes, openedRequests };
};

const scan = async (user: ReturnType<typeof userEvent.setup>, lotNo = LOOKUP.lotNo) => {
  await user.type(screen.getByRole('textbox', { name: t.scan.label }), `${lotNo}{Enter}`);
};

const submitButton = () => screen.getByRole('button', { name: t.bar.submit });

const judgmentTile = (name: string) =>
  within(screen.getByRole('radiogroup', { name: t.entry.judgment })).getByRole('radio', { name });

describe('OQC 검사 LOT 스캔 판정', () => {
  it('제품 창고 재고가 없어도 입고 전 수량이 있으면 함께 보이고 판정할 수 있다', async () => {
    const user = userEvent.setup();
    renderScreen({ lookups: [{ ...LOOKUP, stocks: [], receivableQty: 40 }] });

    await scan(user);
    expect(await screen.findByText(t.lot.receivable)).toBeInTheDocument();
    expect(screen.getByText(t.lot.qtyLine('40', 'EA'))).toBeInTheDocument();
    expect(screen.getByText(t.lot.noStock)).toBeInTheDocument();
    expect(screen.queryByText(t.blocked.NO_STOCK.title)).not.toBeInTheDocument();
  });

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
    expect(screen.getByText(t.bar.items(1))).toBeInTheDocument();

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

  it('측정값 칸을 누르면 오른쪽 입력 패드로 숫자를 넣고, 글자 항목은 글자판으로 바뀐다', async () => {
    const user = userEvent.setup();
    renderScreen({ withItems: true, withNumeric: true });

    await scan(user);
    const pad = () => screen.getByRole('group', { name: messages.popUniform.keypad.region });
    expect(await screen.findByText(messages.popUniform.keypad.noTarget)).toBeInTheDocument();
    expect(within(pad()).getByRole('button', { name: '1' })).toBeDisabled();

    const length = await screen.findByRole('textbox', { name: items.valueLabel('길이', 1) });
    await user.click(length);
    expect(within(pad()).getByText('길이')).toBeInTheDocument();
    for (const key of ['1', '2', '.', '5']) {
      await user.click(within(pad()).getByRole('button', { name: key }));
    }
    expect(length).toHaveValue('12.5');
    await user.click(
      within(pad()).getByRole('button', { name: messages.popUniform.keypad.backspace }),
    );
    expect(length).toHaveValue('12.');

    await user.click(screen.getByRole('textbox', { name: items.valueLabel('외관', 1) }));
    expect(
      screen.queryByRole('group', { name: messages.popUniform.keypad.region }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: '외관' })).toBeInTheDocument();
  });

  it('패드의 Enter 를 누르면 다음 항목으로 포커스가 옮겨 가고, 마지막 항목에서는 대상을 푼다', async () => {
    const user = userEvent.setup();
    renderScreen({ withItems: true, withNumeric: true });

    await scan(user);
    const appearance = await screen.findByRole('textbox', { name: items.valueLabel('외관', 1) });
    const length = screen.getByRole('textbox', { name: items.valueLabel('길이', 1) });
    const enter = () => screen.getByRole('button', { name: messages.popUniform.keypad.enterLabel });

    await user.click(appearance);
    await user.click(enter());
    await waitFor(() => {
      expect(length).toHaveFocus();
    });
    const pad = screen.getByRole('group', { name: messages.popUniform.keypad.region });
    expect(within(pad).getByText('길이')).toBeInTheDocument();
    await user.click(within(pad).getByRole('button', { name: '7' }));
    expect(length).toHaveValue('7');

    await user.click(enter());
    expect(screen.getByText(messages.popUniform.keypad.noTarget)).toBeInTheDocument();
    expect(length).not.toHaveFocus();

    await user.type(appearance, '양호{Enter}');
    await waitFor(() => {
      expect(length).toHaveFocus();
    });
    expect(appearance).toHaveValue('양호');
  });

  it('XRF 항목이 있는 기준이면 관리웹 출하 OQC 로 안내하고 판정 저장을 막는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({ withItems: true, withXrf: true });

    await scan(user);
    expect(await screen.findAllByText(t.bar.xrf)).toHaveLength(2);
    expect(screen.queryByRole('textbox', { name: /RoHS XRF/u })).toBeNull();
    await user.click(judgmentTile(messages.oqcInspection.shipment.judgments.ACCEPTED));
    expect(submitButton()).toBeDisabled();
    expect(writes).toHaveLength(0);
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

  it('재작업 실적이 덜 끝난 LOT 은 재작업을 마치라고 알린다', async () => {
    const user = userEvent.setup();
    renderScreen({ lookups: [{ ...LOOKUP, blockedCode: 'REWORK_NOT_DONE' }] });

    await scan(user);

    expect(await screen.findByText(t.blocked.REWORK_NOT_DONE.title)).toBeInTheDocument();
    expect(screen.getByText(t.blocked.REWORK_NOT_DONE.detail)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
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

  it('이 공장에 없는 LOT 번호는 라벨을 다시 확인하라고 알린다', async () => {
    const user = userEvent.setup();
    renderScreen({ lookups: [null] });

    await scan(user, 'P-UNKNOWN');

    expect(await screen.findByText(t.scan.notFound)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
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

  it('저장이 판정 불가로 거절되면 LOT 을 다시 읽어 까닭을 보인다', async () => {
    const user = userEvent.setup();
    renderScreen({
      lookups: [LOOKUP, { ...LOOKUP, blockedCode: 'NO_STOCK' }],
      saves: [
        () =>
          jsonResponse(
            {
              conflictCause: 'user',
              message: '제품 창고에 이 LOT 의 재고가 없습니다.',
              code: 'NO_STOCK',
            },
            { status: 409 },
          ),
      ],
    });

    await scan(user);
    await user.click(
      await screen.findByRole('radio', {
        name: messages.oqcInspection.shipment.judgments.ACCEPTED,
      }),
    );
    await user.click(submitButton());

    expect(await screen.findByText(t.blocked.NO_STOCK.title)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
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

  it('고른 LOT 의뢰를 한 번 더 누르면 LOT 판정이 닫힌다', async () => {
    const user = userEvent.setup();
    renderScreen({ lotRequestStatus: 'REQUESTED' });
    const row = await screen.findByRole('button', {
      name: messages.popOqcInspection.queue.selectRow(lotRequest.inspectionRequestNo),
    });
    await user.click(row);
    await screen.findByRole('radiogroup', { name: t.entry.judgment });

    await user.click(row);
    expect(row).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('radiogroup', { name: t.entry.judgment })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: t.scan.label })).toHaveValue('');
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

  it('재검할 수 없는 LOT 은 완료 목록에서 재검사를 막고 까닭을 보인다 (omf-all-around#528)', async () => {
    const user = userEvent.setup();
    renderScreen({ lotRequestStatus: 'COMPLETED', lotOqcBlockedCode: 'LOT_DEFECTIVE' });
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

    expect(await screen.findByText(t.blocked.LOT_DEFECTIVE.title)).toBeInTheDocument();
    expect(screen.getByText(t.blocked.LOT_DEFECTIVE.detail)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: messages.popOqcInspection.bar.reinspect }),
    ).toBeDisabled();
  });
});
