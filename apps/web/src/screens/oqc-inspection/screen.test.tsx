import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import {
  codeValuesResponse,
  confirmedRound,
  overallJudgmentCodeValues,
  queueItems,
  queueResponse,
  roundsResponse,
  waitingRequest,
} from './fixtures';
import { OqcInspectionScreen } from './screen';
import type { InspectionRequestResponse, InspectionResultResponse } from './types';

const t = messages.oqcInspection;

interface ScreenOptions {
  route?: string;
  queue?: (request: Request) => Response;
  rounds?: Record<number, InspectionResultResponse[]>;
  save?: (attempt: number) => Response;
  saveGate?: { opened: Promise<void> };
  detailGate?: { opened: Promise<void> };
  acceptanceNumber?: number | null;
  samplingRatio?: number | null;
  samplingQty?: number | null;
  items?: unknown[];
  extraRequests?: InspectionRequestResponse[];
  lotSave?: (attempt: number) => Response | undefined;
}

interface SaveBody {
  inspectionRequestId: number;
  acceptedQty: number;
  rejectedQty: number;
  heldQty: number;
  overallJudgmentCode?: string;
  previousResultId?: number;
}

const appendedRound = (body: SaveBody, existing: number): InspectionResultResponse => ({
  ...confirmedRound,
  inspectionResultId: 9200 + existing,
  inspectionResultNo: `IRS-OQC-90${String(existing)}`,
  inspectionRequestId: body.inspectionRequestId,
  inspectionRound: existing + 1,
  acceptedQty: body.acceptedQty,
  rejectedQty: body.rejectedQty,
  heldQty: body.heldQty,
  overallJudgmentCode: body.overallJudgmentCode ?? '',
  statusCode: 'CONFIRMED',
  ...(body.previousResultId === undefined ? {} : { previousResultId: body.previousResultId }),
});

const renderScreen = (options: ScreenOptions = {}) => {
  const saves: Request[] = [];
  const lotSaves: Request[] = [];
  const rounds = new Map<number, InspectionResultResponse[]>(
    Object.entries(options.rounds ?? {}).map(([id, list]) => [Number(id), list]),
  );
  let codeValueCalls = 0;
  let queueCalls = 0;
  const nonconformanceCalls: string[] = [];

  const stubFetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    const path = url.pathname;
    const isSave = path === '/quality/inspection-results' && request.method === 'POST';

    if (path.endsWith('/app/sessions/current')) return jsonResponse(SYNTHETIC_SESSION);
    if (path === '/mdm/plants')
      return jsonResponse({
        items: [],
        page: { page: 1, size: 100, totalItems: 0, totalPages: 0 },
      });

    if (path === '/quality/inspection-requests') {
      queueCalls += 1;

      return options.queue?.(request) ?? jsonResponse(queueResponse());
    }

    if (path.startsWith('/quality/inspection-requests/')) {
      if (options.detailGate !== undefined) await options.detailGate.opened;

      const id = Number(path.split('/').at(-1));
      const found = [...queueItems, ...(options.extraRequests ?? [])].find(
        (item) => item.inspectionRequestId === id,
      );

      return found === undefined
        ? jsonResponse({ message: '없는 의뢰' }, { status: 404 })
        : jsonResponse(found);
    }

    if (path.startsWith('/quality/inspection-plan-versions/') && path.endsWith('/items')) {
      const items = options.items ?? [];
      return jsonResponse({
        items,
        page: { page: 1, size: 200, totalItems: items.length, totalPages: 1 },
      });
    }

    if (path.startsWith('/quality/inspection-plan-versions/')) {
      return jsonResponse({
        inspectionPlanVersion: {
          inspectionPlanVersionId: Number(path.split('/').at(-1)),
          samplingMethodCode: 'SAMPLE_BY_LOT',
          acceptanceNumber: options.acceptanceNumber ?? null,
          samplingRatio: options.samplingRatio ?? null,
          samplingQty: options.samplingQty ?? null,
        },
      });
    }

    if (path === '/quality/defect-codes') {
      const defectCode = (id: number, name: string, parentDefectCodeId: number | null) => ({
        defectCodeId: id,
        defectCode: `D${String(id)}`,
        defectName: name,
        parentDefectCodeId,
        isActive: true,
      });
      return jsonResponse({
        items: [defectCode(1, '외관', null), defectCode(11, '긁힘', 1)],
        page: { page: 1, size: 200, totalItems: 2, totalPages: 1 },
      });
    }

    if (path === '/mdm/code-values') {
      codeValueCalls += 1;

      return jsonResponse(codeValuesResponse(overallJudgmentCodeValues));
    }

    if (path === '/quality/inspection-results' && request.method === 'GET') {
      const id = Number(url.searchParams.get('inspectionRequestId'));

      return jsonResponse(roundsResponse(rounds.get(id) ?? []));
    }

    if (path === '/quality/nonconformances') {
      nonconformanceCalls.push(url.searchParams.get('inspectionRequestId') ?? '');
      return jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } });
    }

    if (path === '/quality/lot-oqc-inspections' && request.method === 'POST') {
      lotSaves.push(request.clone());
      const response = options.lotSave?.(lotSaves.length);
      if (response !== undefined) return response;

      const body = (await request.clone().json()) as { lotId: number; overallJudgmentCode: string };
      const target = options.extraRequests?.find((item) => item.lotId === body.lotId);
      const requestId = target?.inspectionRequestId ?? 0;
      const existing = rounds.get(requestId) ?? [];
      const qty = target?.targetQty ?? 0;
      rounds.set(requestId, [
        ...existing,
        appendedRound(
          {
            inspectionRequestId: requestId,
            acceptedQty: body.overallJudgmentCode === 'ACCEPTED' ? qty : 0,
            rejectedQty: body.overallJudgmentCode === 'REJECTED' ? qty : 0,
            heldQty: body.overallJudgmentCode === 'HELD' ? qty : 0,
            overallJudgmentCode: body.overallJudgmentCode,
          },
          existing.length,
        ),
      ]);

      return jsonResponse(
        {
          inspectionRequestId: requestId,
          inspectionResultId: 9300 + existing.length,
          resultNo: 'IRS-LOT-0001',
          round: existing.length + 1,
          overallJudgmentCode: body.overallJudgmentCode,
          lotStatusCode: 'NORMAL',
          nonconformanceNo: null,
        },
        { status: 201 },
      );
    }

    if (isSave) {
      saves.push(request.clone());
      if (options.saveGate !== undefined) await options.saveGate.opened;

      const response = options.save?.(saves.length);

      if (response !== undefined) return response;

      const body = (await request.clone().json()) as SaveBody;
      const existing = rounds.get(body.inspectionRequestId) ?? [];
      const created = appendedRound(body, existing.length);

      rounds.set(body.inspectionRequestId, [...existing, created]);

      return jsonResponse(created, { status: 201 });
    }

    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
  };

  const view = renderWithProviders(
    <SessionProvider>
      <OqcInspectionScreen />
    </SessionProvider>,
    {
      route: options.route ?? '/',
      fetch: stubFetch,
    },
  );

  return {
    ...view,
    saves,
    lotSaves,
    rounds,
    codeValueCallsAt: () => codeValueCalls,
    queueCallsAt: () => queueCalls,
    nonconformanceCalls,
  };
};

const acceptedField = () => screen.getByLabelText(t.result.fields.accepted);

const fillJudgment = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.clear(acceptedField());
  await user.type(acceptedField(), '480');
  await user.type(screen.getByLabelText(t.result.fields.rejected), '15');
  await user.type(screen.getByLabelText(t.result.fields.held), '5');
  await user.click(screen.getByRole('combobox', { name: t.result.judgment }));
  await user.click(screen.getByRole('option', { name: '합격' }));
};

const pressSaveInDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: messages.oqcInspection.confirm.confirm,
    }),
  );
};

describe('OqcInspectionScreen — 확정 배선(V1)', () => {
  it('5xx 뒤 같은 값으로 다시 누르면 같은 멱등 키가 나간다', async () => {
    const user = userEvent.setup();
    const { saves } = renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
      save: (attempt) =>
        attempt === 1
          ? jsonResponse({ message: '서버 오류' }, { status: 500 })
          : jsonResponse(confirmedRound, { status: 201 }),
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await fillJudgment(user);

    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);
    await waitFor(() => expect(saves).toHaveLength(1));

    await new Promise((resolve) => setTimeout(resolve, 5));

    await pressSaveInDialog(user);
    await waitFor(() => expect(saves).toHaveLength(2));

    expect(saves[0]?.headers.get('Idempotency-Key')).toBe(saves[1]?.headers.get('Idempotency-Key'));
    expect(saves[0]?.headers.has('If-Match')).toBe(false);
    await expect(saves[1]?.clone().json()).resolves.toMatchObject({
      statusCode: 'CONFIRMED',
      overallJudgmentCode: 'ACCEPTED',
      inspectionRequestId: waitingRequest.inspectionRequestId,
      acceptedQty: 480,
      rejectedQty: 15,
      heldQty: 5,
      uomId: waitingRequest.uomId,
    });
  });
});

describe('OqcInspectionScreen — 저장 이후(V6)', () => {
  it('재검사가 앞 회차를 가리키고, 회차 번호를 화면이 세지 않는다', async () => {
    const user = userEvent.setup();
    const { saves } = renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
      rounds: { [waitingRequest.inspectionRequestId]: [confirmedRound] },
    });

    await user.click(await screen.findByRole('button', { name: t.result.reinspect }));
    await fillJudgment(user);
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);
    await waitFor(() => expect(saves).toHaveLength(1));

    const body = (await saves[0]?.clone().json()) as Record<string, unknown>;

    expect(body.previousResultId).toBe(confirmedRound.inspectionResultId);
    expect('inspectionRound' in body).toBe(false);

    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: t.history.heading })).getAllByRole('listitem'),
      ).toHaveLength(2),
    );
  });
});

describe('OqcInspectionScreen — 합격판정개수 기준 자동 판정(#126)', () => {
  const change = t.result.judgmentChange;

  it('합격판정개수 5 · 불합격 15 인데 합격을 고르면 사유 칸이 서고, 사유를 넣어야 저장되며 사유가 실린다', async () => {
    const user = userEvent.setup();
    const { saves } = renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
      acceptanceNumber: 5,
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await fillJudgment(user);

    const reason = await screen.findByLabelText(new RegExp(change.reason));
    expect(screen.getByText(change.required)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.result.save })).toBeDisabled();

    await user.type(reason, '  고객 승인 — 출하 허용 ');
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    await waitFor(() => expect(saves).toHaveLength(1));
    const body = (await (saves[0] as Request).json()) as Record<string, unknown>;
    expect(body.overallJudgmentCode).toBe('ACCEPTED');
    expect(body.judgmentChangeReason).toBe('고객 승인 — 출하 허용');
  });

  it('합격판정개수가 없는 기준이면 자동 판정·사유 칸이 없고, 사유 없이 저장된다(종전 그대로)', async () => {
    const user = userEvent.setup();
    const { saves } = renderScreen({ route: `/?ir=${String(waitingRequest.inspectionRequestId)}` });

    await screen.findByLabelText(t.result.fields.accepted);
    await fillJudgment(user);

    expect(screen.queryByLabelText(new RegExp(change.reason))).toBeNull();
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    await waitFor(() => expect(saves).toHaveLength(1));
    const body = (await (saves[0] as Request).json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty('judgmentChangeReason');
  });

  it('XRF 원소가 한도를 넘으면 자동 판정이 불합격 — 합격을 고르면 사유 칸이 서고 부위 측정값 · 사유가 함께 실린다', async () => {
    const user = userEvent.setup();
    const part = 'RoHS XRF ① 몸체';
    const { saves } = renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
      acceptanceNumber: 5,
      items: [
        {
          inspectionItemSpecId: 7701,
          inspectionPlanVersionId: 3101,
          sequenceNo: 10,
          inspectionItemCode: 'XRF1',
          inspectionItemName: part,
          dataTypeCode: 'XRF',
          measurementCount: 1,
          requiredFlag: true,
          automaticJudgment: true,
          xrfMaterialId: 1,
          xrfMaterialName: '수지 · PE',
          xrfLimits: [{ elementCode: 'Cd', upperLimitPpm: 70 }],
        },
      ],
    });
    const tXrf = messages.partsIqcInspection.xrf;

    await screen.findByLabelText(t.result.fields.accepted);
    await user.type(await screen.findByRole('textbox', { name: tXrf.cell(part, 'Cd') }), '80');
    expect(screen.getByRole('combobox', { name: t.result.judgment })).toHaveTextContent('불합격');

    await user.click(screen.getByRole('combobox', { name: t.result.judgment }));
    await user.click(screen.getByRole('option', { name: '합격' }));
    await user.type(await screen.findByLabelText(new RegExp(change.reason)), '고객 승인');
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    await waitFor(() => expect(saves).toHaveLength(1));
    const body = (await (saves[0] as Request).json()) as Record<string, unknown>;
    expect(body.judgmentChangeReason).toBe('고객 승인');
    expect(body.measurements).toEqual([
      expect.objectContaining({
        inspectionItemSpecId: 7701,
        sampleNo: 1,
        judgmentCode: 'REJECTED',
        xrf: { elements: [{ elementCode: 'Cd', contentPpm: 80 }] },
      }),
    ]);
  });
});

const lotRequest: InspectionRequestResponse = {
  ...waitingRequest,
  inspectionRequestId: 4201,
  inspectionRequestNo: 'IR-OQC-LOT-0001',
  targetTypeCode: 'LOT',
  targetId: 5201,
  lotId: 5201,
  targetQty: 120,
};

const heldLotRound: InspectionResultResponse = {
  ...confirmedRound,
  inspectionResultId: 9401,
  inspectionRequestId: lotRequest.inspectionRequestId,
  inspectedQty: 120,
  acceptedQty: 0,
  rejectedQty: 0,
  heldQty: 120,
  overallJudgmentCode: 'HELD',
};

const pickJudgment = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
  await user.click(screen.getByRole('combobox', { name: t.result.judgment }));
  await user.click(screen.getByRole('option', { name: label }));
};

describe('OqcInspectionScreen — LOT 대상 의뢰', () => {
  it('검사 항목을 비워도 판정을 저장하고, 일부만 넣은 XRF 부위는 막는다(#2857)', async () => {
    const user = userEvent.setup();
    const part = 'RoHS XRF ① 몸체';
    const { lotSaves } = renderScreen({
      route: `/?ir=${String(lotRequest.inspectionRequestId)}`,
      extraRequests: [lotRequest],
      items: [
        {
          inspectionItemSpecId: 7701,
          inspectionPlanVersionId: 3101,
          sequenceNo: 10,
          inspectionItemCode: 'XRF1',
          inspectionItemName: part,
          dataTypeCode: 'XRF',
          measurementCount: 1,
          requiredFlag: true,
          automaticJudgment: true,
          xrfMaterialId: 1,
          xrfMaterialName: '수지 · PE',
          xrfLimits: [
            { elementCode: 'Cd', upperLimitPpm: 70 },
            { elementCode: 'Pb', upperLimitPpm: 700 },
          ],
        },
        {
          inspectionItemSpecId: 7702,
          inspectionPlanVersionId: 3101,
          sequenceNo: 20,
          inspectionItemCode: 'APPEAR',
          inspectionItemName: '외관',
          dataTypeCode: 'TEXT',
          measurementCount: 1,
          requiredFlag: true,
          automaticJudgment: false,
        },
      ],
    });
    const cell = await screen.findByRole('textbox', {
      name: messages.partsIqcInspection.xrf.cell(part, 'Cd'),
    });

    await pickJudgment(user, '합격');
    expect(screen.getByText(t.result.saveNoteWithUnjudged(2))).toBeInTheDocument();
    await user.type(cell, '10');
    expect(screen.getByRole('button', { name: t.result.save })).toBeDisabled();
    await user.clear(cell);
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    await waitFor(() => expect(lotSaves).toHaveLength(1));
    await expect(lotSaves[0]?.clone().json()).resolves.toMatchObject({
      overallJudgmentCode: 'ACCEPTED',
      measurements: [],
    });
  });

  it('수량 칸은 LOT 수량으로 잠기고 판정을 LOT 판정 경로로 저장한다', async () => {
    const user = userEvent.setup();
    const { lotSaves, saves } = renderScreen({
      route: `/?ir=${String(lotRequest.inspectionRequestId)}`,
      extraRequests: [lotRequest],
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await waitFor(() => expect(acceptedField()).toHaveValue('120'));
    expect(acceptedField()).toBeDisabled();
    expect(screen.queryByRole('button', { name: t.result.draftSave })).toBeNull();

    await pickJudgment(user, '불합격');
    expect(screen.getByLabelText(t.result.fields.rejected)).toHaveValue('120');
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    await waitFor(() => expect(lotSaves).toHaveLength(1));
    expect(saves).toHaveLength(0);
    const sent = lotSaves[0];
    expect(sent?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(sent?.headers.has('X-Worker-No')).toBe(false);
    await expect(sent?.clone().json()).resolves.toMatchObject({
      lotId: lotRequest.lotId,
      overallJudgmentCode: 'REJECTED',
    });
    expect(await screen.findByText(t.result.saved)).toBeInTheDocument();
  });

  it('직전 판정이 보류면 재검사 사유를 골라야 저장되고 사유를 함께 보낸다', async () => {
    const user = userEvent.setup();
    const { lotSaves } = renderScreen({
      route: `/?ir=${String(lotRequest.inspectionRequestId)}`,
      extraRequests: [lotRequest],
      rounds: { [lotRequest.inspectionRequestId]: [heldLotRound] },
    });

    await user.click(await screen.findByRole('button', { name: t.result.reinspect }));
    await pickJudgment(user, '합격');
    expect(screen.getByRole('button', { name: t.result.save })).toBeDisabled();

    await user.click(screen.getByRole('combobox', { name: messages.popLotOqc.entry.reason }));
    await user.click(screen.getAllByRole('option')[0]!);
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    await waitFor(() => expect(lotSaves).toHaveLength(1));
    const body = (await lotSaves[0]?.clone().json()) as Record<string, unknown>;
    expect(body.overallJudgmentCode).toBe('ACCEPTED');
    expect(typeof body.reinspectionReasonCode).toBe('string');
  });

  it('합격 판정에도 불량 유형과 수량을 함께 보내고, 덜 채운 줄이 있으면 저장을 막는다', async () => {
    const user = userEvent.setup();
    const { lotSaves } = renderScreen({
      route: `/?ir=${String(lotRequest.inspectionRequestId)}`,
      extraRequests: [lotRequest],
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await pickJudgment(user, '합격');
    const add = await screen.findByRole('button', { name: messages.defectReason.add });
    await waitFor(() => expect(add).toBeEnabled());
    await user.click(add);
    await user.type(screen.getByLabelText(messages.defectReason.qty), '6');
    expect(screen.getByRole('button', { name: t.result.save })).toBeDisabled();

    await user.click(screen.getByRole('combobox', { name: messages.defectReason.code }));
    await user.click(screen.getByRole('option', { name: /긁힘/u }));
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    await waitFor(() => expect(lotSaves).toHaveLength(1));
    const body = (await lotSaves[0]?.clone().json()) as object;
    expect(body).toMatchObject({
      overallJudgmentCode: 'ACCEPTED',
      defects: [{ defectCodeId: 11, defectQty: 6 }],
    });
    expect(body).not.toHaveProperty('removedQty');
  });

  it('POP 에서 불량을 빼고 채운 판정은 불량 실적 · 뺀 LOT · 채운 LOT 을 보인다', async () => {
    renderScreen({
      route: `/?ir=${String(lotRequest.inspectionRequestId)}`,
      extraRequests: [lotRequest],
      rounds: {
        [lotRequest.inspectionRequestId]: [
          {
            ...heldLotRound,
            overallJudgmentCode: 'ACCEPTED',
            defects: [
              {
                defectRecordId: 1,
                defectCodeId: 11,
                defectCode: 'SCR',
                defectName: '긁힘',
                defectQty: 6,
              },
            ],
            removedQty: 2,
            defectLot: { lotId: 9202, lotNo: 'SYN-LOT-1', qty: 2, totalQty: 2 },
            refills: [{ sourceLotId: 9111, sourceLotNo: 'SYN-LOT-SOURCE', qty: 2 }],
          },
        ],
      },
    });

    expect(await screen.findByText(/^긁힘 6/u)).toBeInTheDocument();
    expect(screen.getByText(/^SYN-LOT-1, 2/u)).toBeInTheDocument();
    expect(screen.getByText(/^SYN-LOT-SOURCE, 2/u)).toBeInTheDocument();
  });
});
