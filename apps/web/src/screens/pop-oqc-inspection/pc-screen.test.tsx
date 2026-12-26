import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from '../../patterns/pop-identity';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import {
  codeValuesResponse,
  confirmedRound,
  overallJudgmentCodeValues,
  pageOf,
  waitingRequest,
} from '../oqc-inspection/fixtures';
import {
  shipmentOqcRequest,
  shipmentRequestForOqc,
  shipmentResult,
} from '../oqc-inspection/shipment-oqc-fixtures';
import type { InspectionRequestResponse } from '../oqc-inspection/types';
import type { LotOqcLookup } from './lot-model';
import { PopOqcInspectionScreen } from './screen';

const t = messages.popOqcInspection;
const lotText = messages.popLotOqc;
const shipmentText = messages.oqcInspection.shipment;
const table = messages.partsIqcInspection.dimension;
const nav = messages.screenPatterns.pageNav;

const WORKER_NO = '900028';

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

const LENGTH_SPEC = {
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

const LOOK_SPEC = {
  inspectionItemSpecId: 7912,
  inspectionPlanVersionId: 3101,
  sequenceNo: 20,
  inspectionItemCode: 'LOOK',
  inspectionItemName: '외관',
  dataTypeCode: 'BOOLEAN',
  measurementCount: 4,
  requiredFlag: true,
  automaticJudgment: true,
};

const SHIPMENTS = [1, 2, 3].map((index) =>
  shipmentOqcRequest({
    inspectionRequestId: 4200 + index,
    inspectionRequestNo: `IR-OQC-020${String(index)}`,
  }),
);

const setup = ({
  requests = [],
  done = [],
  lookup = LOOKUP,
  workerNo = WORKER_NO,
  specs = [LENGTH_SPEC],
}: {
  requests?: InspectionRequestResponse[];
  done?: InspectionRequestResponse[];
  lookup?: LotOqcLookup;
  workerNo?: string | null;
  specs?: object[];
} = {}) => {
  const lotSaves: Request[] = [];
  const resultSaves: Request[] = [];
  const opened: number[] = [];
  const queueCalls: string[] = [];

  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/quality/lot-oqc-inspections:lookup') return jsonResponse(lookup);
    if (request.method === 'POST' && path === '/quality/lot-oqc-inspections') {
      lotSaves.push(request.clone());
      return jsonResponse(
        {
          inspectionRequestId: 5101,
          inspectionResultId: 6101,
          resultNo: 'IRS-20261225-0001',
          round: 1,
          overallJudgmentCode: 'ACCEPTED',
          lotStatusCode: 'NORMAL',
          nonconformanceNo: null,
        },
        { status: 201 },
      );
    }
    if (request.method === 'POST' && path === '/quality/inspection-results') {
      resultSaves.push(request.clone());
      const isShipment = requests.some((each) => each.lotJudgmentSummary !== undefined);
      return jsonResponse(
        isShipment
          ? { ...shipmentResult(3, 'ACCEPTED', [7004]), inspectionRound: 3 }
          : confirmedRound,
        { status: 201 },
      );
    }
    if (request.method !== 'GET') {
      throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
    }
    if (path === '/quality/inspection-requests') {
      const query = url.searchParams;
      const rows = query.get('oqcWorkState') === 'WAITING' ? requests : done;
      const page = Number(query.get('page'));
      const size = Number(query.get('size'));
      queueCalls.push(query.toString());
      return jsonResponse({
        items: rows.slice((page - 1) * size, page * size),
        page: pageOf(rows.length, page, size),
        workStateCounts: { waiting: requests.length, done: done.length },
      });
    }
    const found = requests.find(
      (each) => path === `/quality/inspection-requests/${String(each.inspectionRequestId)}`,
    );
    if (found !== undefined) {
      opened.push(found.inspectionRequestId);
      return jsonResponse(found);
    }
    if (path === '/quality/inspection-plan-versions/3101/items') {
      return jsonResponse({ items: specs, page: pageOf(specs.length) });
    }
    if (path === '/logistics/shipment-requests/6201') return jsonResponse(shipmentRequestForOqc());
    if (path === '/mdm/code-values') {
      return jsonResponse(codeValuesResponse(overallJudgmentCodeValues));
    }
    return jsonResponse({ items: [], page: pageOf(0) });
  };

  renderWithProviders(
    <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo, warehouseId: 32 }}>
      <PopOqcInspectionScreen />
    </PopIdentityProvider>,
    { route: '/pop/oqc-inspection', fetch },
  );

  return { lotSaves, resultSaves, opened, queueCalls, user: userEvent.setup() };
};

type User = ReturnType<typeof userEvent.setup>;

const scan = async (user: User) => {
  await user.type(
    screen.getByRole('textbox', { name: lotText.scan.label }),
    `${LOOKUP.lotNo}{Enter}`,
  );
};

const openRow = async (user: User, no: string) => {
  await user.click(
    await within(screen.getByRole('table', { name: t.queue.listName })).findByText(no),
  );
};

const pickJudgment = async (user: User, group: string, name: string) => {
  await user.click(
    within(await screen.findByRole('group', { name: group })).getByRole('button', { name }),
  );
};

const lengthInput = (sample = 1) => screen.findByRole('textbox', { name: table.cell(1, sample) });

describe('PcOqcInspection', () => {
  it('스캔한 LOT은 첫 측정 칸으로 옮겨 가고, F9로 측정값과 판정을 사번과 함께 보낸다', async () => {
    const { user, lotSaves } = setup();

    await scan(user);
    const input = await lengthInput();
    await waitFor(() => expect(input).toHaveFocus());
    await user.keyboard('10.02');
    await pickJudgment(user, lotText.entry.judgment, shipmentText.judgments.ACCEPTED);
    await user.keyboard('{F9}');

    await waitFor(() => expect(lotSaves).toHaveLength(1));
    expect(lotSaves[0]?.headers.get('X-Worker-No')).toBe(WORKER_NO);
    expect(await lotSaves[0]?.json()).toMatchObject({
      lotId: LOOKUP.lotId,
      overallJudgmentCode: 'ACCEPTED',
      measurements: [
        { inspectionItemSpecId: 7911, sampleNo: 1, numericValue: 10.02, judgmentCode: 'ACCEPTED' },
      ],
    });
  });

  it('여러 칸을 한 번에 붙여 넣으면 시료별로 보내고, OK/NG 항목은 시료 수와 상관없이 한 건만 보낸다', async () => {
    const { user, lotSaves } = setup({
      specs: [{ ...LENGTH_SPEC, measurementCount: 2 }, LOOK_SPEC],
    });

    await scan(user);
    await user.click(await lengthInput());
    await user.paste('10.01\t10.02');
    expect(await lengthInput(2)).toHaveValue('10.02');
    await pickJudgment(user, '외관', messages.partsIqcInspection.ok);
    expect(
      within(screen.getByRole('group', { name: lotText.entry.judgment })).getByRole('button', {
        name: shipmentText.judgments.ACCEPTED,
      }),
    ).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('{F9}');

    await waitFor(() => expect(lotSaves).toHaveLength(1));
    const { measurements } = (await lotSaves[0]?.json()) as { measurements: object[] };
    expect(measurements).toHaveLength(3);
    expect(measurements).toMatchObject([
      { inspectionItemSpecId: 7911, sampleNo: 1, numericValue: 10.01, judgmentCode: 'ACCEPTED' },
      { inspectionItemSpecId: 7911, sampleNo: 2, numericValue: 10.02, judgmentCode: 'ACCEPTED' },
      { inspectionItemSpecId: 7912, sampleNo: 1, judgmentCode: 'ACCEPTED' },
    ]);
  });

  it('숫자가 아닌 측정값은 칸에 표시하고 보내지 않는다', async () => {
    const { user, lotSaves } = setup();

    await scan(user);
    await user.type(await lengthInput(), '10,02');
    expect(await lengthInput()).toBeInvalid();
    await pickJudgment(user, lotText.entry.judgment, shipmentText.judgments.ACCEPTED);
    await user.keyboard('{F9}');
    expect(lotSaves).toHaveLength(0);
  });

  it('LOT 불합격은 확인 창에서 확정해야 보낸다', async () => {
    const { user, lotSaves } = setup();

    await scan(user);
    await user.type(await lengthInput(), '12');
    await pickJudgment(user, lotText.entry.judgment, shipmentText.judgments.REJECTED);
    await user.keyboard('{F9}');

    const dialog = await screen.findByRole('dialog');
    await user.keyboard('{F9}');
    expect(lotSaves).toHaveLength(0);
    const [confirm] = within(dialog).getAllByRole('button').slice(-1);
    await user.click(confirm as HTMLElement);
    await waitFor(() => expect(lotSaves).toHaveLength(1));
  });

  it('판정할 수 없는 LOT은 F9를 눌러도 보내지 않는다', async () => {
    const { user, lotSaves } = setup({ lookup: { ...LOOKUP, blockedCode: 'LOT_DEFECTIVE' } });

    await scan(user);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.keyboard('{F9}');
    expect(lotSaves).toHaveLength(0);
  });

  it('출하 요청서는 고른 LOT만 작성 중으로 보내고, 고른 LOT이 없으면 보내지 않는다', async () => {
    const { user, resultSaves } = setup({ requests: SHIPMENTS });

    await openRow(user, 'IR-OQC-0201');
    await pickJudgment(user, shipmentText.drawer.judgmentHeading, shipmentText.judgments.ACCEPTED);
    const matched = () =>
      screen
        .getAllByRole('checkbox')
        .filter((box) => (box as HTMLInputElement).checked) as HTMLInputElement[];
    const [only] = matched();
    await user.click(only as HTMLInputElement);
    await user.keyboard('{F9}');
    expect(resultSaves).toHaveLength(0);

    await user.click(only as HTMLInputElement);
    await user.keyboard('{F9}');
    await waitFor(() => expect(resultSaves).toHaveLength(1));
    expect(resultSaves[0]?.headers.get('X-Worker-No')).toBe(WORKER_NO);
    expect(await resultSaves[0]?.json()).toMatchObject({
      matchedLotIds: [7004],
      overallJudgmentCode: 'ACCEPTED',
      statusCode: 'DRAFT',
    });
  });

  it('방향키로 줄을 넘기면 멈춘 줄만 열고, 입력을 시작하면 다른 줄로 넘어가지 않는다', async () => {
    const { user, opened } = setup({ requests: SHIPMENTS });
    const list = screen.getByRole('table', { name: t.queue.listName });
    await within(list).findByText('IR-OQC-0203');

    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    await waitFor(() => expect(opened).toContain(4203));
    expect(new Set(opened)).toEqual(new Set([4203]));

    await user.type(await lengthInput(), '10');
    (document.activeElement as HTMLElement).blur();
    await user.keyboard('{ArrowUp}');
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(new Set(opened)).toEqual(new Set([4203]));
    expect(await lengthInput()).toHaveValue('10');
  });

  it('수량으로 판정하는 의뢰는 전량 합격이면 합격을 채우고, 확인 창을 거쳐 보낸다', async () => {
    const { user, resultSaves } = setup({ requests: [waitingRequest] });

    await openRow(user, waitingRequest.inspectionRequestNo);
    await user.type(await screen.findByLabelText(t.result.fields.accepted), '500');
    await user.type(screen.getByLabelText(t.result.fields.rejected), '0');
    await user.type(screen.getByLabelText(t.result.fields.held), '0');
    await user.tab();
    await user.keyboard('{F9}');

    const dialog = await screen.findByRole('dialog');
    expect(resultSaves).toHaveLength(0);
    const [confirm] = within(dialog).getAllByRole('button').slice(-1);
    await user.click(confirm as HTMLElement);
    await waitFor(() => expect(resultSaves).toHaveLength(1));
    expect(await resultSaves[0]?.json()).toMatchObject({
      inspectionRequestId: waitingRequest.inspectionRequestId,
      acceptedQty: 500,
      rejectedQty: 0,
      heldQty: 0,
      overallJudgmentCode: 'ACCEPTED',
    });
  });

  it('사번이 없으면 보내지 않는다', async () => {
    const { user, lotSaves } = setup({ workerNo: null });

    await scan(user);
    await user.type(await lengthInput(), '10.02');
    await pickJudgment(user, lotText.entry.judgment, shipmentText.judgments.ACCEPTED);
    await user.keyboard('{F9}');
    expect(lotSaves).toHaveLength(0);
  });

  it('대기와 완료를 서버 조건으로 100건씩 받고, 보기를 바꾸면 첫 쪽부터 받는다', async () => {
    const requests = Array.from({ length: 201 }, (_each, index) =>
      shipmentOqcRequest({
        inspectionRequestId: 5000 + index,
        inspectionRequestNo: `IR-WAIT-${String(index + 1)}`,
      }),
    );
    const done = [
      shipmentOqcRequest({ inspectionRequestId: 6000, inspectionRequestNo: 'IR-DONE-1' }),
    ];
    const { user, queueCalls } = setup({ requests, done });
    const viewButton = (name: string) => screen.getByRole('button', { name });

    await screen.findByText('IR-WAIT-1');
    expect(viewButton(`${t.queue.heading} 201`)).toBeInTheDocument();
    await user.click(viewButton(nav.last));
    expect(await screen.findByText('IR-WAIT-201')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '201' })).toBeInTheDocument();

    await user.click(viewButton(`${t.queue.doneHeading} 1`));
    expect(await screen.findByText('IR-DONE-1')).toBeInTheDocument();
    expect(screen.queryByText('IR-WAIT-201')).toBeNull();
    expect(queueCalls).toEqual([
      'inspectionTypeCode=OQC&oqcWorkState=WAITING&page=1&size=100',
      'inspectionTypeCode=OQC&oqcWorkState=WAITING&page=3&size=100',
      'inspectionTypeCode=OQC&oqcWorkState=DONE&page=1&size=100',
    ]);
  });

  it('쪽을 넘기면 고른 의뢰를 풀어 F9로 보내지 않고, 입력을 시작하면 쪽을 넘길 수 없다', async () => {
    const requests = Array.from({ length: 101 }, (_each, index) =>
      shipmentOqcRequest({
        inspectionRequestId: 5000 + index,
        inspectionRequestNo: `IR-WAIT-${String(index + 1)}`,
      }),
    );
    const { user, resultSaves } = setup({ requests });
    const judgments = () =>
      screen.queryByRole('group', { name: shipmentText.drawer.judgmentHeading });

    await openRow(user, 'IR-WAIT-1');
    await waitFor(() => expect(judgments()).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: nav.next }));
    await screen.findByText('IR-WAIT-101');
    expect(judgments()).toBeNull();

    await openRow(user, 'IR-WAIT-101');
    await pickJudgment(user, shipmentText.drawer.judgmentHeading, shipmentText.judgments.ACCEPTED);
    expect(screen.getByRole('button', { name: nav.prev })).toBeDisabled();
    expect(resultSaves).toHaveLength(0);
  });
});
