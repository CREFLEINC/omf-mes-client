import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import {
  anotherWaitingRequest,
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
const reselectWaiting = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    await screen.findByRole('button', {
      name: t.queue.openRow(waitingRequest.inspectionRequestNo),
    }),
  );
};

const createGate = () => {
  let release: (() => void) | null = null;
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });

  return { opened, release: () => release?.() };
};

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

const switchTo = async (user: ReturnType<typeof userEvent.setup>, inspectionRequestNo: string) => {
  await user.click(
    await screen.findByRole('button', { name: t.queue.openRow(inspectionRequestNo) }),
  );
  const leave = screen.queryByRole('button', { name: messages.common.unsavedLeave.confirm });
  if (leave !== null) await user.click(leave);
};

const detailPane = () => within(screen.getByRole('region', { name: t.detail.heading }));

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

describe('OqcInspectionScreen — 저장이 거부될 때', () => {
  it('서버가 짚어 준 사유가 화면에 그대로 뜬다', async () => {
    const user = userEvent.setup();
    renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
      save: () =>
        jsonResponse(
          {
            scope: 'field',
            code: 'INVALID',
            message: 'INSPECTION_RESULT_STATUS 에 없거나 사용 중지된 코드입니다.',
            field: 'statusCode',
          },
          { status: 400 },
        ),
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await fillJudgment(user);
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    expect(
      await screen.findByText('INSPECTION_RESULT_STATUS 에 없거나 사용 중지된 코드입니다.'),
    ).toBeInTheDocument();
  });
});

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

describe('OqcInspectionScreen — 편집 초안 vs 서버 조회(V2)', () => {
  it('D1 — 같은 값을 돌려주는 배경 재조회가 도착해도 친 수량이 남는다', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await user.clear(acceptedField());
    await user.type(acceptedField(), '480');

    await queryClient.invalidateQueries({ queryKey: ['oqc-inspection'] });
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    expect(acceptedField()).toHaveValue('480');
  });

  it('D2 — 회차가 없는 의뢰끼리 옮기면 앞 의뢰에 친 수량이 남지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen({ route: `/?ir=${String(waitingRequest.inspectionRequestId)}` });

    await screen.findByLabelText(t.result.fields.accepted);
    await user.clear(acceptedField());
    await user.type(acceptedField(), '480');
    expect(acceptedField()).toHaveValue('480');

    await switchTo(user, anotherWaitingRequest.inspectionRequestNo);

    await waitFor(() =>
      expect(detailPane().getByText(anotherWaitingRequest.inspectionRequestNo)).toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(acceptedField()).toHaveValue(String(anotherWaitingRequest.targetQty)),
    );
  });

  it('샘플링 기준(비율)이면 새 회차의 검사수량 · 합격 수량이 샘플 수량으로 찬다 — 500 의 2.5% 올림 = 13', async () => {
    renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
      samplingRatio: 2.5,
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await waitFor(() => expect(acceptedField()).toHaveValue('13'));
    expect(
      within(screen.getByRole('form', { name: t.result.heading })).getByRole('status').textContent,
    ).toContain(messages.common.inspectionHub.qtyTotalOf('13'));
  });

  it('샘플링 기준(개수)이면 그 개수로 찬다', async () => {
    renderScreen({ route: `/?ir=${String(waitingRequest.inspectionRequestId)}`, samplingQty: 20 });

    await screen.findByLabelText(t.result.fields.accepted);
    await waitFor(() => expect(acceptedField()).toHaveValue('20'));
  });

  it('D3 — 저장이 도는 중에 의뢰를 바꾸면 성공 문구가 새 의뢰 창에 서지 않는다', async () => {
    const user = userEvent.setup();
    const gate = createGate();
    const { saves, queryClient } = renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
      saveGate: gate,
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await fillJudgment(user);

    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);
    await waitFor(() => expect(saves).toHaveLength(1));

    await switchTo(user, anotherWaitingRequest.inspectionRequestNo);
    await waitFor(() =>
      expect(detailPane().getByText(anotherWaitingRequest.inspectionRequestNo)).toBeInTheDocument(),
    );

    gate.release();

    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(screen.queryByText(t.result.saved)).not.toBeInTheDocument();
  });
});

describe('OqcInspectionScreen — 저장 이후(V6)', () => {
  it('저장이 성공하면 새 회차가 확정으로 서고 성공 문구가 «남는다»', async () => {
    const user = userEvent.setup();

    renderScreen({ route: `/?ir=${String(waitingRequest.inspectionRequestId)}` });

    await screen.findByLabelText(t.result.fields.accepted);
    await fillJudgment(user);
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.result.reinspect })).toBeInTheDocument(),
    );

    expect(screen.getByText(t.result.saved)).toBeInTheDocument();
    expect(screen.getByLabelText(t.result.fields.accepted)).toBeDisabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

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

  it('저장이 공통코드까지 다시 부르지 않는다 — 마스터는 저장이 바꾸지 않는다', async () => {
    const user = userEvent.setup();
    const { codeValueCallsAt } = renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
    });

    await screen.findByLabelText(t.result.fields.accepted);

    const before = codeValueCallsAt();

    await fillJudgment(user);
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.result.reinspect })).toBeInTheDocument(),
    );

    expect(codeValueCallsAt()).toBe(before);
  });

  it('저장 뒤 목록을 다시 부른다', async () => {
    const user = userEvent.setup();
    const { queueCallsAt } = renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
    });

    await screen.findByLabelText(t.result.fields.accepted);

    const before = queueCallsAt();

    await fillJudgment(user);
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.result.reinspect })).toBeInTheDocument(),
    );

    await waitFor(() => expect(queueCallsAt()).toBeGreaterThan(before));
  });

  it('재검사 중에는 검사수량이 의뢰의 대상 수량이다', async () => {
    const user = userEvent.setup();

    renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
      rounds: { [waitingRequest.inspectionRequestId]: [{ ...confirmedRound, inspectedQty: 300 }] },
    });

    const totalOf = (qty: number): string => messages.common.inspectionHub.qtyTotalOf(String(qty));
    const inspectedQtyText = (): string =>
      within(screen.getByRole('form', { name: t.result.heading })).getByRole('status')
        .textContent ?? '';

    await screen.findByRole('button', { name: t.result.reinspect });
    expect(inspectedQtyText()).toContain(totalOf(300));

    await user.click(screen.getByRole('button', { name: t.result.reinspect }));

    expect(inspectedQtyText()).toContain(totalOf(waitingRequest.targetQty));
  });

  it('열어 둔 확인 창은 의뢰를 바꾸면 닫힌다 — 앞 의뢰의 창이 새 번호를 달고 서면 안 된다', async () => {
    const user = userEvent.setup();

    renderScreen();

    await user.click(
      await screen.findByRole('button', {
        name: t.queue.openRow(anotherWaitingRequest.inspectionRequestNo),
      }),
    );
    await screen.findByLabelText(t.result.fields.accepted);

    await switchTo(user, waitingRequest.inspectionRequestNo);
    await waitFor(() =>
      expect(detailPane().getByText(waitingRequest.inspectionRequestNo)).toBeInTheDocument(),
    );
    await fillJudgment(user);
    await user.click(screen.getByRole('button', { name: t.result.save }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await switchTo(user, anotherWaitingRequest.inspectionRequestNo);
    await waitFor(() =>
      expect(detailPane().getByText(anotherWaitingRequest.inspectionRequestNo)).toBeInTheDocument(),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('OqcInspectionScreen — 좌측 네 갈래', () => {
  it('부르는 중에는 「불러오는 중」이다', () => {
    renderScreen();

    expect(screen.getByText(t.queue.loading)).toBeInTheDocument();
  });

  it('실패를 「결과 없음」으로 접지 않는다', async () => {
    renderScreen({ queue: () => jsonResponse({ message: '서버 오류' }, { status: 500 }) });

    expect(await screen.findByText(t.queue.unavailable)).toBeInTheDocument();
    expect(screen.queryByText(t.queue.empty)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });

  it('조건에 맞는 것이 없으면 조건을 넓히라고 말한다', async () => {
    renderScreen({ queue: () => jsonResponse(queueResponse([])) });

    expect(await screen.findByText(t.queue.empty)).toBeInTheDocument();
  });

  it('결과는 있는데 이 쪽에 없으면 앞쪽으로 가라고 말한다 — 조건 문제와 가르지 않는다', async () => {
    renderScreen({
      route: '/?page=9',
      queue: () => jsonResponse(queueResponse([], { page: 9, size: 50, total: 120 })),
    });

    expect(await screen.findByText(/이 쪽에는 결과가 없습니다/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.pageNav.toFirstPage })).toBeInTheDocument();
  });
});

describe('OqcInspectionScreen — 우측 네 갈래', () => {
  it('고르기 전에는 목록만 서고 상세(판정)는 서지 않는다(#136)', async () => {
    renderScreen();

    expect(
      await screen.findByRole('button', {
        name: t.queue.openRow(waitingRequest.inspectionRequestNo),
      }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(t.result.fields.accepted)).not.toBeInTheDocument();
  });

  it('상세를 부르는 중에는 「불러오는 중」이다', async () => {
    const gate = createGate();

    renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
      detailGate: gate,
    });

    expect(await screen.findByText(t.detail.loading)).toBeInTheDocument();

    gate.release();
  });

  it('상세 실패를 「고르지 않음」으로 접지 않는다', async () => {
    renderScreen({ route: '/?ir=999999' });

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(messages.common.inspectionHub.pickRequest)).not.toBeInTheDocument();
  });

  it('고른 의뢰의 대상 정보와 판정 폼이 함께 선다', async () => {
    renderScreen({ route: `/?ir=${String(waitingRequest.inspectionRequestId)}` });

    await screen.findByLabelText(t.result.fields.accepted);

    expect(detailPane().getByText(waitingRequest.inspectionRequestNo)).toBeInTheDocument();
    expect(
      detailPane().getByText(
        t.queue.target(t.queue.targetTypes.SHIPMENT_REQUEST ?? '', waitingRequest.targetId),
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', {
        name: t.queue.openRow(waitingRequest.inspectionRequestNo),
      }),
    ).toBeInTheDocument();
  });
});

describe('OqcInspectionScreen — 목록 ↔ 상세(#136)', () => {
  it('줄을 누르면 옆에 상세가 서고, 같은 줄을 다시 눌러 닫아도 검색 조건이 그대로다', async () => {
    const user = userEvent.setup();

    renderScreen({ route: '/?q=OQC&pd=0' });

    await user.click(
      await screen.findByRole('button', {
        name: t.queue.openRow(waitingRequest.inspectionRequestNo),
      }),
    );
    await screen.findByLabelText(t.result.fields.accepted);

    await reselectWaiting(user);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByLabelText(t.filters.keyword)).toHaveValue('OQC');
    expect(screen.getByRole('checkbox', { name: t.filters.pendingOnly })).not.toBeChecked();
  });

  it('줄을 골라도 목록은 펼친 채이고, 「목록 접기」 · 「목록 펼치기」로 접고 편다(#350)', async () => {
    window.localStorage.removeItem('omf-mes:oqc-inspection:split:collapsed');
    const user = userEvent.setup();
    const hub = messages.common.inspectionHub;

    renderScreen();

    await user.click(
      await screen.findByRole('button', {
        name: t.queue.openRow(waitingRequest.inspectionRequestNo),
      }),
    );
    await screen.findByLabelText(t.result.fields.accepted);
    const split = document.querySelector('.inspection-split');
    expect(split).not.toHaveAttribute('data-left-collapsed');
    expect(screen.queryByRole('button', { name: hub.listExpand })).toBeNull();

    await user.click(screen.getAllByRole('button', { name: hub.listCollapse })[0]!);
    expect(split).toHaveAttribute('data-left-collapsed', 'true');
    expect(split!.querySelector('.po-board-list-tab')).toHaveTextContent('목록3건');

    await user.click(screen.getAllByRole('button', { name: hub.listExpand })[0]!);
    expect(split).not.toHaveAttribute('data-left-collapsed');
    expect(
      screen.getByRole('button', { name: t.queue.openRow(waitingRequest.inspectionRequestNo) }),
    ).toHaveAttribute('aria-current', 'true');
    window.localStorage.removeItem('omf-mes:oqc-inspection:split:collapsed');
  });

  it('저장하지 않은 수량이 있으면 묻고, 「계속 편집」이면 입력이 그대로 남는다', async () => {
    const user = userEvent.setup();

    renderScreen({ route: `/?ir=${String(waitingRequest.inspectionRequestId)}` });

    await screen.findByLabelText(t.result.fields.accepted);
    await user.clear(acceptedField());
    await user.type(acceptedField(), '480');
    await reselectWaiting(user);

    expect(
      screen.getByRole('dialog', { name: messages.common.unsavedLeave.title }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.unsavedLeave.keep }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(acceptedField()).toHaveValue('480');
  });

  it('「저장하지 않고 나가기」면 상세가 닫히고 아무것도 저장하지 않는다', async () => {
    const user = userEvent.setup();
    const { saves } = renderScreen({ route: `/?ir=${String(waitingRequest.inspectionRequestId)}` });

    await screen.findByLabelText(t.result.fields.accepted);
    await user.clear(acceptedField());
    await user.type(acceptedField(), '480');
    await reselectWaiting(user);
    await user.click(screen.getByRole('button', { name: messages.common.unsavedLeave.confirm }));

    await waitFor(() =>
      expect(screen.queryByLabelText(t.result.fields.accepted)).not.toBeInTheDocument(),
    );
    expect(saves).toHaveLength(0);
  });

  it('저장하지 않은 수량이 있으면 목록에서 다른 의뢰를 눌러도 묻는다(#185)', async () => {
    const user = userEvent.setup();

    renderScreen({ route: `/?ir=${String(waitingRequest.inspectionRequestId)}` });

    await screen.findByLabelText(t.result.fields.accepted);
    await user.clear(acceptedField());
    await user.type(acceptedField(), '480');
    await user.click(
      await screen.findByRole('button', {
        name: t.queue.openRow(anotherWaitingRequest.inspectionRequestNo),
      }),
    );

    expect(
      screen.getByRole('dialog', { name: messages.common.unsavedLeave.title }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages.common.unsavedLeave.keep }));
    expect(acceptedField()).toHaveValue('480');
  });

  it('확정된 회차는 고칠 칸이 없으니 묻지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
      rounds: {
        [waitingRequest.inspectionRequestId]: [
          { ...confirmedRound, inspectionRequestId: waitingRequest.inspectionRequestId },
        ],
      },
    });

    await screen.findByRole('button', { name: t.result.reinspect });
    await reselectWaiting(user);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      await screen.findByRole('button', {
        name: t.queue.openRow(waitingRequest.inspectionRequestNo),
      }),
    ).toBeInTheDocument();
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

  it('수량을 치면 판정을 자동으로 채운다 — 불합격 15 > 5 는 불합격이고 사유 칸이 없다', async () => {
    const user = userEvent.setup();
    renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
      acceptanceNumber: 5,
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await user.clear(acceptedField());
    await user.type(acceptedField(), '480');
    await user.type(screen.getByLabelText(t.result.fields.rejected), '15');
    await user.type(screen.getByLabelText(t.result.fields.held), '5');

    expect(await screen.findByText(new RegExp(change.expected('불합격')))).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.result.judgment })).toHaveTextContent('불합격');
    expect(screen.queryByLabelText(new RegExp(change.reason))).toBeNull();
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
  it('목록 줄에 LOT 번호가 보인다', async () => {
    renderScreen({
      extraRequests: [lotRequest],
      queue: () => jsonResponse(queueResponse([{ ...lotRequest, lotNo: 'L-20261221-0007' }])),
    });

    expect(await screen.findByText('L-20261221-0007')).toBeInTheDocument();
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

  it('불합격을 저장하면 이 검사 건의 부적합을 다시 불러온다 (omf-all-around#520)', async () => {
    const user = userEvent.setup();
    const { lotSaves, nonconformanceCalls } = renderScreen({
      route: `/?ir=${String(lotRequest.inspectionRequestId)}`,
      extraRequests: [lotRequest],
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await waitFor(() => expect(nonconformanceCalls).toEqual(['4201']));
    await pickJudgment(user, '불합격');
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    await waitFor(() => expect(lotSaves).toHaveLength(1));
    await waitFor(() => expect(nonconformanceCalls).toEqual(['4201', '4201']));
  });

  it('LOT 대상이 아닌 의뢰는 부적합을 부르지 않는다', async () => {
    const { nonconformanceCalls } = renderScreen({
      route: `/?ir=${String(waitingRequest.inspectionRequestId)}`,
    });

    await screen.findByLabelText(t.result.fields.accepted);
    expect(nonconformanceCalls).toEqual([]);
  });

  it('판정할 수 없는 LOT 이면 막힌 까닭을 알린다', async () => {
    const user = userEvent.setup();
    renderScreen({
      route: `/?ir=${String(lotRequest.inspectionRequestId)}`,
      extraRequests: [lotRequest],
      lotSave: () =>
        jsonResponse(
          { conflictCause: 'user', code: 'LOT_ON_HOLD', message: 'LOT 이 보류 중입니다.' },
          { status: 409 },
        ),
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await pickJudgment(user, '합격');
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    const held = messages.popLotOqc.blocked.LOT_ON_HOLD;
    expect((await screen.findAllByText(`${held.title}. ${held.detail}`)).length).toBeGreaterThan(0);
    expect(screen.queryByText(messages.conflict.user)).toBeNull();
  });

  it('불량 처리 중이거나 폐기된 LOT 이면 그 까닭을 알린다 (omf-all-around#520)', async () => {
    const user = userEvent.setup();
    renderScreen({
      route: `/?ir=${String(lotRequest.inspectionRequestId)}`,
      extraRequests: [lotRequest],
      lotSave: () =>
        jsonResponse(
          { conflictCause: 'user', code: 'LOT_DEFECTIVE', message: '불량 처리 중인 LOT 입니다.' },
          { status: 409 },
        ),
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await pickJudgment(user, '합격');
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    expect((await screen.findAllByText(t.lotJudgment.defective)).length).toBeGreaterThan(0);
    expect(screen.queryByText(messages.conflict.user)).toBeNull();
  });

  it('계정에 작업자가 없으면 작업자를 연결하라고 알린다', async () => {
    const user = userEvent.setup();
    renderScreen({
      route: `/?ir=${String(lotRequest.inspectionRequestId)}`,
      extraRequests: [lotRequest],
      lotSave: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'X-Worker-No',
                code: 'REQUIRED',
                message: '검사자를 풀 수 없습니다.',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await screen.findByLabelText(t.result.fields.accepted);
    await pickJudgment(user, '합격');
    await user.click(screen.getByRole('button', { name: t.result.save }));
    await pressSaveInDialog(user);

    expect((await screen.findAllByText(t.lotJudgment.workerMissing)).length).toBeGreaterThan(0);
  });

  it('검사 항목이 모두 OK 면 판정이 합격으로 채워지고, NG 가 하나라도 있으면 불합격이 된다', async () => {
    const user = userEvent.setup();
    renderScreen({
      route: `/?ir=${String(lotRequest.inspectionRequestId)}`,
      extraRequests: [lotRequest],
      items: [
        {
          inspectionItemSpecId: 7801,
          inspectionPlanVersionId: 3101,
          sequenceNo: 10,
          inspectionItemCode: 'APPEARANCE',
          inspectionItemName: '외관',
          dataTypeCode: 'BOOLEAN',
          measurementCount: 1,
          requiredFlag: true,
          automaticJudgment: false,
        },
      ],
    });

    await screen.findByLabelText(t.result.fields.accepted);
    const judgment = screen.getByRole('combobox', { name: t.result.judgment });
    expect(judgment).not.toHaveTextContent('합격');

    await user.click(await screen.findByRole('button', { name: 'OK' }));
    expect(judgment).toHaveTextContent('합격');
    expect(judgment).not.toHaveTextContent('불합격');
    expect(acceptedField()).toHaveValue('120');

    await user.click(screen.getByRole('button', { name: 'NG' }));
    expect(judgment).toHaveTextContent('불합격');
    expect(screen.getByLabelText(t.result.fields.rejected)).toHaveValue('120');
  });

  it('목록이 생산 LOT 의 마지막 판정을 보인다 (omf-all-around#528)', async () => {
    renderScreen({
      queue: () =>
        jsonResponse(
          queueResponse([
            { ...lotRequest, statusCode: 'COMPLETED', lotOqcJudgmentCode: 'REJECTED' },
          ]),
        ),
    });

    const row = (await screen.findByText(lotRequest.inspectionRequestNo)).closest('tr');
    expect(row).toHaveTextContent('불합격');
  });

  it('재검할 수 없는 LOT 은 재검사를 막고 까닭을 보인다 (omf-all-around#528)', async () => {
    renderScreen({
      route: `/?ir=${String(lotRequest.inspectionRequestId)}`,
      extraRequests: [{ ...lotRequest, lotOqcBlockedCode: 'LOT_DEFECTIVE' }],
      rounds: {
        [lotRequest.inspectionRequestId]: [{ ...heldLotRound, overallJudgmentCode: 'REJECTED' }],
      },
    });

    expect(await screen.findByRole('button', { name: t.result.reinspect })).toBeDisabled();
    expect(screen.getByText(t.lotJudgment.defective)).toBeInTheDocument();
    expect(screen.queryByText(t.result.blockedByConfirmed)).toBeNull();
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
});
