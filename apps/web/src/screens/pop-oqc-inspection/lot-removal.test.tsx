import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { plantToday } from '../../patterns/plant-time';
import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import {
  codeValuesResponse,
  overallJudgmentCodeValues,
  pageOf,
  queueResponse,
} from '../oqc-inspection/fixtures';
import type { LotOqcLookup } from './lot-model';
import type { LotOqcRefillCandidate, LotOqcStockLocation } from './lot-removal';
import { PopOqcInspectionScreen } from './screen';

const t = messages.popLotOqc;
const judgments = messages.oqcInspection.shipment.judgments;

const shelf = (locationId: number, availableQty: number): LotOqcStockLocation => ({
  locationId,
  locationCode: `FG-A-${String(locationId)}`,
  locationAliasName: `A열 ${String(locationId)}`,
  systemRoleCode: null,
  warehouseId: 20,
  warehouseCode: 'WH20',
  availableQty,
});

const LOOKUP: LotOqcLookup = {
  lotId: 9102,
  lotNo: 'P00000120261216000012',
  lotStatusCode: 'NORMAL',
  itemId: 2101,
  itemCode: 'SMHAADTTA25001',
  itemName: 'CASE LOWER ASSY',
  uomCode: 'EA',
  stocks: [{ warehouseId: 20, warehouseCode: 'WH20', warehouseName: 'MFG WH', qty: 500 }],
  receivableQty: 0,
  inspectionPlanVersionId: 3101,
  lastJudgment: null,
  blockedCode: null,
  removalLocations: [shelf(1, 500)],
  removalBlockedCode: null,
};

const candidate = (
  lotId: number,
  lotNo: string,
  over: Partial<LotOqcRefillCandidate> = {},
): LotOqcRefillCandidate => ({
  lotId,
  lotNo,
  workOrderNo: 'WO-261216-0003',
  sameWorkOrder: true,
  producedAt: '2026-12-16T03:00:00Z',
  availableQty: 497,
  locations: [shelf(2, 497)],
  blockedCode: null,
  ...over,
});

const FIRST = candidate(9101, 'P00000120261216000011');
const HELD = candidate(9103, 'P00000120261216000013', {
  availableQty: 0,
  locations: [],
  blockedCode: 'LOT_ON_HOLD',
});

const SAVED = {
  inspectionRequestId: 5101,
  inspectionResultId: 6101,
  resultNo: 'IRS-20261225-0001',
  round: 1,
  overallJudgmentCode: 'ACCEPTED',
  lotStatusCode: 'NORMAL',
  nonconformanceNo: null,
};

const DEFECT_LOT = { lotId: 9202, lotNo: `${LOOKUP.lotNo}-1`, qty: 2 };

const SAVED_WITH_REMOVAL = {
  ...SAVED,
  defectLot: { ...DEFECT_LOT, nonconformanceNo: 'NC-20261225-0001' },
  refills: [{ sourceLotId: FIRST.lotId, sourceLotNo: FIRST.lotNo, qty: 2 }],
  labels: [
    { ...DEFECT_LOT, documentIssueLogId: 7001, issueSeq: 1 },
    { lotId: FIRST.lotId, lotNo: FIRST.lotNo, qty: 495, documentIssueLogId: 7002, issueSeq: 2 },
  ],
};

const DEFECT_CODES = [
  { defectCodeId: 1, defectCode: 'APP', defectName: '외관', parentDefectCodeId: null },
  { defectCodeId: 11, defectCode: 'SCR', defectName: '긁힘', parentDefectCodeId: 1 },
].map((code) => ({ ...code, isActive: true }));

const setup = ({
  lookup = LOOKUP,
  saves = [],
  cancel,
}: {
  lookup?: LotOqcLookup;
  saves?: (() => Response)[];
  cancel?: object;
} = {}) => {
  const writes: Request[] = [];
  const candidateQueries: URLSearchParams[] = [];

  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/quality/lot-oqc-inspections:lookup') return jsonResponse(lookup);
    if (path === '/quality/lot-oqc-inspections:refill-candidates') {
      candidateQueries.push(url.searchParams);
      const lotNo = url.searchParams.get('lotNo');
      if (lotNo === null) return jsonResponse({ items: [FIRST] });
      const found = [FIRST, HELD].find((each) => each.lotNo === lotNo);
      return found === undefined
        ? jsonResponse({ errors: [] }, { status: 404 })
        : jsonResponse({ items: [found] });
    }
    if (request.method === 'POST' && path === '/quality/lot-oqc-inspections') {
      writes.push(request.clone());
      return saves.shift()?.() ?? jsonResponse(SAVED, { status: 201 });
    }
    if (request.method === 'POST' && path.endsWith(':cancel')) return jsonResponse(cancel);
    if (request.method === 'POST' && path.endsWith(':report-print')) return jsonResponse({});
    if (path === '/quality/inspection-plan-versions/3101') {
      return jsonResponse({
        inspectionPlanVersion: { inspectionPlanVersionId: 3101, inspectionPlanId: 3001 },
        defectCodes: [],
      });
    }
    if (path === '/quality/defect-codes') {
      return jsonResponse({ items: DEFECT_CODES, page: pageOf(DEFECT_CODES.length) });
    }
    if (path === '/quality/inspection-requests') return jsonResponse(queueResponse([]));
    if (path === '/mdm/code-values') {
      return jsonResponse(codeValuesResponse(overallJudgmentCodeValues));
    }
    if (request.method === 'GET') return jsonResponse({ items: [], page: pageOf(0) });

    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
  };

  renderWithProviders(
    <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo: '900028' }}>
      <PopOqcInspectionScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { route: '/pop/oqc-inspection', fetch },
  );

  return { writes, candidateQueries, user: userEvent.setup() };
};

type User = ReturnType<typeof userEvent.setup>;

const accept = async (user: User) => {
  await user.type(screen.getByRole('textbox', { name: t.scan.label }), `${LOOKUP.lotNo}{Enter}`);
  await user.click(await screen.findByRole('radio', { name: judgments.ACCEPTED }));
};

const addDefects = async (user: User, qty: string) => {
  await user.click(screen.getByRole('button', { name: t.entry.defectAdd }));
  await user.click(screen.getByRole('combobox', { name: t.entry.defectCode }));
  await user.click(await screen.findByRole('option', { name: '외관 > 긁힘' }));
  await user.type(screen.getByRole('textbox', { name: t.entry.defectQty }), qty);
};

const submit = (user: User) => user.click(screen.getByRole('button', { name: t.bar.submit }));

const openRemoval = async (user: User, defectQty = '6') => {
  await accept(user);
  await addDefects(user, defectQty);
  await submit(user);

  return within(await screen.findByRole('dialog', { name: t.removal.title }));
};

type Dialog = Awaited<ReturnType<typeof openRemoval>>;

const typeRemoved = async (user: User, dialog: Dialog, qty: string) => {
  const input = dialog.getByRole('textbox', { name: t.removal.removedQty });
  await user.click(input);
  await user.keyboard(`{Delete}${qty}`);
};

const scanSource = async (user: User, dialog: Dialog, lotNo: string) => {
  await user.type(await dialog.findByRole('textbox', { name: t.removal.scan }), `${lotNo}{Enter}`);
};

const conflict = (code: string, conflictingLotId?: number) => () =>
  jsonResponse(
    { code, message: '서버 문구', ...(conflictingLotId === undefined ? {} : { conflictingLotId }) },
    { status: 409 },
  );

describe('OQC 판정에서 불량 빼기와 채우기', () => {
  afterEach(() => {
    delete window.pop;
  });

  it('조회에 removalLocations 가 없는 서버에서는 합격에 불량 칸을 열지 않고 바로 저장한다', async () => {
    const { removalLocations: _locations, removalBlockedCode: _code, ...oldLookup } = LOOKUP;
    const { user, writes } = setup({ lookup: oldLookup as LotOqcLookup });

    await accept(user);
    expect(screen.queryByRole('button', { name: t.entry.defectAdd })).not.toBeInTheDocument();
    await submit(user);

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(await writes[0]?.json()).not.toHaveProperty('removedQty');
  });

  it('뺄 수량과 스캔한 LOT 에서 가져올 수량을 판정과 함께 보내고 뽑을 라벨을 보인다', async () => {
    const { user, writes, candidateQueries } = setup({
      saves: [() => jsonResponse(SAVED_WITH_REMOVAL, { status: 201 })],
    });
    const dialog = await openRemoval(user);

    await typeRemoved(user, dialog, '2');
    await scanSource(user, dialog, FIRST.lotNo);
    expect(await dialog.findByRole('textbox', { name: t.removal.qtyOf(FIRST.lotNo) })).toHaveValue(
      '2',
    );
    await user.click(dialog.getByRole('button', { name: t.removal.saveAndPrint }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(await writes[0]?.json()).toMatchObject({
      lotId: LOOKUP.lotId,
      overallJudgmentCode: 'ACCEPTED',
      defects: [{ defectCodeId: 11, defectQty: 6 }],
      removedQty: 2,
      removalLocationId: 1,
      refills: [{ sourceLotId: FIRST.lotId, sourceLocationId: 2, qty: 2 }],
      businessDate: plantToday(),
    });
    expect(candidateQueries.at(-1)?.get('lotNo')).toBe(FIRST.lotNo);
    const labels = within(await screen.findByRole('dialog', { name: t.labels.title }));
    expect(labels.getByText(DEFECT_LOT.lotNo)).toBeInTheDocument();
    expect(labels.getByText(FIRST.lotNo)).toBeInTheDocument();
  });

  it('뺄 수량이 없으면 0 을 넣고, 불량 실적만 보낸다', async () => {
    const { user, writes } = setup();
    const dialog = await openRemoval(user);
    const save = dialog.getByRole('button', { name: t.removal.save });

    expect(save).toBeDisabled();
    await typeRemoved(user, dialog, '0');
    await user.click(save);

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await writes[0]?.json()) as object;
    expect(body).toMatchObject({ defects: [{ defectCodeId: 11, defectQty: 6 }] });
    expect(body).not.toHaveProperty('removedQty');
    expect(body).not.toHaveProperty('businessDate');
  });

  it('뺄 수량을 넣기 전에 LOT 을 스캔하면 수량부터 넣으라고 알린다', async () => {
    const { user, candidateQueries } = setup();
    const dialog = await openRemoval(user);

    await scanSource(user, dialog, FIRST.lotNo);

    expect(dialog.getAllByText(t.removal.problem.qty)).not.toHaveLength(0);
    expect(dialog.getByRole('textbox', { name: t.removal.removedQty })).toHaveValue('');
    expect(candidateQueries).toHaveLength(0);
  });

  it('불량 실적보다 많이 빼거나 뺀 것보다 많이 채우면 저장을 막는다', async () => {
    const { user } = setup();
    const dialog = await openRemoval(user);

    await typeRemoved(user, dialog, '7');
    expect(dialog.getByText(t.removal.problem.overDefects('6 EA'))).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: t.removal.save })).toBeDisabled();

    await typeRemoved(user, dialog, '2');
    await scanSource(user, dialog, FIRST.lotNo);
    await user.click(await dialog.findByRole('textbox', { name: t.removal.qtyOf(FIRST.lotNo) }));
    await user.keyboard('{Delete}3');
    expect(dialog.getByText(t.removal.problem.overRemoved('2 EA'))).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: t.removal.saveAndPrint })).toBeDisabled();
  });

  it('여러 위치에 있는 LOT 은 뺄 위치를 골라야 저장된다', async () => {
    const { user, writes } = setup({
      lookup: { ...LOOKUP, removalLocations: [shelf(1, 300), shelf(3, 200)] },
    });
    const dialog = await openRemoval(user);

    await typeRemoved(user, dialog, '2');
    expect(dialog.getByText(t.removal.problem.location)).toBeInTheDocument();
    await user.click(dialog.getByRole('combobox', { name: t.removal.location }));
    await user.click(await screen.findByRole('option', { name: /A열 3/u }));
    await user.click(dialog.getByRole('button', { name: t.removal.saveAndPrint }));

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await writes[0]?.json()) as object;
    expect(body).toMatchObject({ removedQty: 2, removalLocationId: 3 });
    expect(body).not.toHaveProperty('refills');
  });

  it('가져올 수 없는 LOT 은 이유를 보이고 목록에 넣지 않는다', async () => {
    const { user } = setup();
    const dialog = await openRemoval(user);

    await typeRemoved(user, dialog, '2');
    await scanSource(user, dialog, HELD.lotNo);

    expect(
      await dialog.findByText(
        t.removal.refillFailed(HELD.lotNo, t.removal.refillBlocked.LOT_ON_HOLD),
      ),
    ).toBeInTheDocument();
    expect(
      dialog.queryByRole('textbox', { name: t.removal.qtyOf(HELD.lotNo) }),
    ).not.toBeInTheDocument();
  });

  it('가져올 LOT 이 저장에서 거절되면 입력을 남기고 그 LOT 의 이유를 보인다', async () => {
    const { user, writes } = setup({ saves: [conflict('LOT_ON_HOLD', FIRST.lotId)] });
    const dialog = await openRemoval(user);

    await typeRemoved(user, dialog, '2');
    await scanSource(user, dialog, FIRST.lotNo);
    await dialog.findByRole('textbox', { name: t.removal.qtyOf(FIRST.lotNo) });
    await user.click(dialog.getByRole('button', { name: t.removal.saveAndPrint }));

    expect(
      await dialog.findByText(
        t.removal.refillFailed(FIRST.lotNo, t.removal.refillBlocked.LOT_ON_HOLD),
      ),
    ).toBeInTheDocument();
    expect(writes).toHaveLength(1);
    expect(dialog.getByRole('textbox', { name: t.removal.removedQty })).toHaveValue('2');
  });

  it('라벨이 중간에 멈추면 남은 장만 다시 출력한다', async () => {
    const printed: string[] = [];
    let isOutOfPaper = true;
    window.pop = {
      rendition: {
        save: (_bytes: Uint8Array, label: string) => {
          if (label === FIRST.lotNo && isOutOfPaper) return Promise.reject(new Error('용지 없음'));
          printed.push(label);
          return Promise.resolve('/tmp/x.tspl');
        },
      },
    } as unknown as typeof window.pop;
    const { user } = setup({
      saves: [() => jsonResponse(SAVED_WITH_REMOVAL, { status: 201 })],
    });
    const dialog = await openRemoval(user);
    await typeRemoved(user, dialog, '2');
    await user.click(dialog.getByRole('button', { name: t.removal.saveAndPrint }));

    const labels = within(await screen.findByRole('dialog', { name: t.labels.title }));
    expect(await labels.findByText(t.labels.failed('용지 없음'))).toBeInTheDocument();
    isOutOfPaper = false;
    await user.click(labels.getByRole('button', { name: t.labels.retry }));

    await waitFor(() => expect(printed).toEqual([DEFECT_LOT.lotNo, FIRST.lotNo]));
    await waitFor(() => expect(labels.getAllByText(t.labels.state.printed)).toHaveLength(2));
  });

  it('뺀 판정을 취소하면 되돌아가는 LOT 을 보이고 버릴 라벨을 알린다', async () => {
    const { user } = setup({
      lookup: {
        ...LOOKUP,
        lastJudgment: {
          judgmentCode: 'ACCEPTED',
          inspectionResultId: 6101,
          resultNo: 'IRS-20261225-0001',
          round: 1,
          inspectedAt: '2026-12-25T02:00:00Z',
          lotNo: LOOKUP.lotNo,
          cancelBlockedCode: null,
          removedQty: 2,
          defectLot: DEFECT_LOT,
          refills: SAVED_WITH_REMOVAL.refills,
          givenTo: [],
        },
      },
      cancel: {
        inspectionResultId: 6101,
        lotId: LOOKUP.lotId,
        lotNo: LOOKUP.lotNo,
        lotStatusCode: 'NORMAL',
        cancelledNonconformanceNo: 'NC-20261225-0001',
        cancelledAt: '2026-12-25T03:00:00Z',
        voidedLot: { lotId: DEFECT_LOT.lotId, lotNo: DEFECT_LOT.lotNo },
        labels: [
          {
            lotId: FIRST.lotId,
            lotNo: FIRST.lotNo,
            qty: 497,
            documentIssueLogId: 7003,
            issueSeq: 3,
          },
        ],
      },
    });
    await user.type(screen.getByRole('textbox', { name: t.scan.label }), `${LOOKUP.lotNo}{Enter}`);
    await user.click(await screen.findByRole('button', { name: t.cancel.button }));
    const dialog = within(await screen.findByRole('dialog', { name: t.cancel.title }));
    expect(dialog.getByText(t.cancel.lotQty(FIRST.lotNo, '2 EA'))).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: t.cancel.button }));

    const labels = within(await screen.findByRole('dialog', { name: t.labels.title }));
    expect(labels.getByText(t.labels.voided(DEFECT_LOT.lotNo))).toBeInTheDocument();
    expect(labels.getByText(t.labels.where.restored)).toBeInTheDocument();
  });
});
