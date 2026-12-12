import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from '../../patterns/pop-identity';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { sessionEvent, WORK_ORDER_ID, WORK_SESSION_ID, WORKER_NO, workSession } from './fixtures';
import { workHoldKeys } from './queries';
import { WorkHoldRegisterScreen } from './screen';

const t = messages.workHoldRegister;

const SESSIONS_PATH = '/production/work-sessions';
const EVENTS_PATH = `${SESSIONS_PATH}/${String(WORK_SESSION_ID)}/events`;
const END_PATH = `${SESSIONS_PATH}/${String(WORK_SESSION_ID)}:end`;
const HOLD_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}:hold`;
const RESUME_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}:resume`;
const CODE_VALUES_PATH = '/mdm/code-values';

const REASON_ITEMS = [
  { codeValueId: 1, code: 'MOLD_CHANGE', codeName: '금형 교체', isActive: true },
  { codeValueId: 2, code: 'MATERIAL_SHORTAGE', codeName: '자재 결품', isActive: true },
  { codeValueId: 3, code: 'OTHER', codeName: '기타', isActive: true },
];
const MOLD_CHANGE_NAME = '금형 교체';

type User = ReturnType<typeof userEvent.setup>;

const reasonField = () => screen.findByRole('combobox', { name: t.form.reasonLabel });

const pickReason = async (user: User, name = MOLD_CHANGE_NAME): Promise<void> => {
  const field = await reasonField();
  await waitFor(() => {
    expect(field).toBeEnabled();
  });
  await user.click(field);
  await user.click(await screen.findByRole('option', { name }));
};

const remarksField = () => screen.getByLabelText(new RegExp(`^${t.form.remarksLabel}`, 'u'));

const ROUTE = `/pop/work-hold?workOrderId=${String(WORK_ORDER_ID)}&workerNo=${WORKER_NO}`;

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const sessionsRoute = (items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, SESSIONS_PATH),
  respond: () => jsonResponse({ items, page: { page: 1, size: 50, total: items.length } }),
});

const eventsRoute = (items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, EVENTS_PATH),
  respond: () => jsonResponse(items),
});

const failingRoute = (pathname: string): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse({ message: '조회 실패' }, { status: 500 }),
});

const reasonsRoute: StubRoute = {
  match: (request) => isGet(request, CODE_VALUES_PATH),
  respond: () =>
    jsonResponse({
      items: REASON_ITEMS,
      page: { page: 1, size: 50, total: REASON_ITEMS.length },
    }),
};

const renderScreen = (routes: StubRoute[], route = ROUTE) =>
  renderWithProviders(
    <PopIdentityProvider value={UNKNOWN_POP_IDENTITY}>
      <WorkHoldRegisterScreen />
    </PopIdentityProvider>,
    { fetch: createStubFetch([...routes, reasonsRoute]), route },
  );

describe('P-02-10 작업 중단 등록', () => {
  it('머리에 내부 id 대신 W/O 번호를 보인다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
        respond: () =>
          jsonResponse({ workOrderId: Number(WORK_ORDER_ID), workOrderNo: 'WO-SYN-29' }),
      },
      sessionsRoute([workSession()]),
      eventsRoute([]),
    ]);

    expect(await screen.findByText('WO-SYN-29')).toBeInTheDocument();
    expect(screen.queryByText(/W\/O #/)).toBeNull();
  });

  it('열린 세션의 번호·시작 시각을 세운다', async () => {
    renderScreen([sessionsRoute([workSession()]), eventsRoute([])]);

    const panel = await screen.findByLabelText(t.session.sectionLabel);

    expect(await within(panel).findByText(t.session.sessionNo(2))).toBeInTheDocument();
    expect(within(panel).getByText('09-02 08:00')).toBeInTheDocument();
  });

  it('열린 세션이 없으면 차단 안내를 세우고 사유를 고를 수 없게 한다', async () => {
    renderScreen([sessionsRoute([])]);

    expect(await screen.findByText(t.session.none)).toBeInTheDocument();
    expect(screen.getByText(t.session.empty)).toBeInTheDocument();
    expect(await reasonField()).toBeDisabled();
  });

  it('닫힌 세션이 섞여 오면 걸러 낸다', async () => {
    renderScreen([
      sessionsRoute([workSession({ endedAt: '2026-09-02T12:00:00+09:00' })]),
      eventsRoute([]),
    ]);

    expect(await screen.findByText(t.session.none)).toBeInTheDocument();
  });

  it('작업지시 없이 들어오면 조회하지 않고 되돌아갈 곳을 말한다', async () => {
    renderScreen([], '/pop/work-hold');

    expect(await screen.findByText(t.entry.missingWorkOrder)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '생산 작업으로' })).not.toBeInTheDocument();
  });

  it('이벤트 이력을 시각·구분·사유로 세운다', async () => {
    renderScreen([
      sessionsRoute([workSession()]),
      eventsRoute([
        sessionEvent({ workSessionEventId: 1, eventTypeCode: 'START' }),
        sessionEvent({
          workSessionEventId: 2,
          eventTypeCode: 'STOP',
          occurredAt: '2026-09-02T10:30:00+09:00',
          reasonCode: 'MOLD_CHANGE',
          reasonName: '금형 교체',
        }),
        sessionEvent({
          workSessionEventId: 3,
          eventTypeCode: 'RESUME',
          occurredAt: '2026-09-02T10:52:00+09:00',
        }),
      ]),
    ]);

    const history = await screen.findByLabelText(t.history.sectionLabel);
    const rows = await within(history).findAllByRole('listitem');

    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getByText('10:30')).toBeInTheDocument();
    expect(within(rows[1]!).getByText(t.eventTypes.STOP)).toBeInTheDocument();
    expect(within(rows[1]!).getByText('금형 교체')).toBeInTheDocument();
    expect(within(rows[2]!).getByText(t.eventTypes.RESUME)).toBeInTheDocument();
    expect(within(history).queryByText('MOLD_CHANGE')).not.toBeInTheDocument();
    expect(within(history).queryByText(/정정할 수 없습니다/u)).not.toBeInTheDocument();
  });

  it('사유 이름이 안 와도 목록으로 풀어 보인다', async () => {
    renderScreen([
      sessionsRoute([workSession()]),
      eventsRoute([
        sessionEvent({
          workSessionEventId: 2,
          eventTypeCode: 'STOP',
          occurredAt: '2026-09-02T10:30:00+09:00',
          reasonCode: 'MOLD_CHANGE',
        }),
      ]),
    ]);

    const history = await screen.findByLabelText(t.history.sectionLabel);

    await waitFor(() => {
      expect(within(history).getByText(MOLD_CHANGE_NAME)).toBeInTheDocument();
    });
    expect(within(history).queryByText('MOLD_CHANGE')).not.toBeInTheDocument();
  });

  it('목록에 없는 사유는 코드를 그대로 보인다', async () => {
    renderScreen([
      sessionsRoute([workSession()]),
      eventsRoute([
        sessionEvent({
          workSessionEventId: 3,
          eventTypeCode: 'CONTROL_OVERRIDE',
          reasonCode: 'SOME_OTHER_GROUP_VALUE',
        }),
      ]),
    ]);

    const history = await screen.findByLabelText(t.history.sectionLabel);

    expect(await within(history).findByText('SOME_OTHER_GROUP_VALUE')).toBeInTheDocument();
  });

  it('사유 목록을 임시라고 말하지 않는다', async () => {
    renderScreen([sessionsRoute([workSession()]), eventsRoute([])]);

    expect(await screen.findByText(t.form.reasonLabel)).toBeInTheDocument();
    expect(screen.queryByText(/임시 목록/u)).not.toBeInTheDocument();
  });

  it('사유를 서버가 준 차례 그대로 세운다', async () => {
    renderScreen([sessionsRoute([workSession()]), eventsRoute([])]);

    const user = userEvent.setup();

    await screen.findByLabelText(t.form.sectionLabel);
    const field = await reasonField();
    await waitFor(() => {
      expect(field).toBeEnabled();
    });
    await user.click(field);

    const names = (await screen.findAllByRole('option')).map((option) => option.textContent);

    expect(names).toEqual(REASON_ITEMS.map((item) => item.codeName));
  });

  it('사유가 잘려 왔으면 그 사실을 말한다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, CODE_VALUES_PATH),
        respond: () =>
          jsonResponse({
            items: REASON_ITEMS,
            page: { page: 1, size: REASON_ITEMS.length, total: REASON_ITEMS.length + 5 },
          }),
      },
      sessionsRoute([workSession()]),
      eventsRoute([]),
    ]);

    expect(await screen.findByText(t.form.reasonTruncated)).toBeInTheDocument();
  });

  it('다 받았으면 잘렸다고 말하지 않는다', async () => {
    renderScreen([sessionsRoute([workSession()]), eventsRoute([])]);

    const field = await reasonField();
    await waitFor(() => {
      expect(field).toBeEnabled();
    });
    expect(screen.queryByText(t.form.reasonTruncated)).not.toBeInTheDocument();
  });

  it('사유를 못 받으면 실패로 말하고 빈 목록으로 그리지 않는다', async () => {
    renderScreen([failingRoute(CODE_VALUES_PATH), sessionsRoute([workSession()]), eventsRoute([])]);

    expect(await screen.findByText(t.form.reasonLoadFailed)).toBeInTheDocument();
    expect(screen.queryByText(t.form.reasonEmpty)).not.toBeInTheDocument();
  });

  it('세션 조회가 실패하면 실패로 말한다', async () => {
    renderScreen([failingRoute(SESSIONS_PATH)]);

    expect(await screen.findByText(t.session.loadFailed)).toBeInTheDocument();
    expect(screen.queryByText(t.session.none)).not.toBeInTheDocument();
    expect(screen.queryByText(t.history.empty)).not.toBeInTheDocument();
  });

  it('이력 조회가 실패해도 세션 구획과 사유 선택은 선다', async () => {
    renderScreen([sessionsRoute([workSession()]), failingRoute(EVENTS_PATH)]);

    expect(await screen.findByText(t.history.loadFailed)).toBeInTheDocument();
    const field = await reasonField();
    await waitFor(() => {
      expect(field).toBeEnabled();
    });
  });

  it('머리줄에 [작업으로 돌아가기]를 두지 않는다', async () => {
    renderWithProviders(
      <PopIdentityProvider value={UNKNOWN_POP_IDENTITY}>
        <WorkHoldRegisterScreen />
      </PopIdentityProvider>,
      {
        fetch: createStubFetch([sessionsRoute([workSession()]), eventsRoute([]), reasonsRoute]),
        route: ROUTE,
      },
    );

    expect(await screen.findByRole('heading', { name: t.title })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '생산 작업으로' })).not.toBeInTheDocument();
  });

  it('사번은 머리줄에 두지 않는다(공통 메뉴 맨 위 줄이 보인다)', async () => {
    renderScreen(
      [sessionsRoute([workSession()]), eventsRoute([])],
      `/pop/work-hold?workOrderId=${String(WORK_ORDER_ID)}`,
    );

    await screen.findByRole('heading', { name: t.title });
    expect(screen.queryByText(t.entry.workerUnknown)).toBeNull();
  });

  describe('중단·재개 전송', () => {
    beforeEach(() => {
      globalThis.localStorage.clear();
    });

    afterEach(() => {
      globalThis.localStorage.clear();
    });

    const writePost = (sent: Request[], status = 201): StubRoute => ({
      match: (request) => request.method === 'POST',
      respond: (request) => {
        sent.push(request);

        return jsonResponse({}, { status });
      },
    });

    const paths = (sent: Request[]): string[] =>
      sent.map((request) => new URL(request.url).pathname);

    it('사유를 고르고 누르면 W/O 중단과 세션 사건이 차례로 나간다', async () => {
      const user = userEvent.setup();
      const sent: Request[] = [];

      renderScreen([sessionsRoute([workSession()]), eventsRoute([]), writePost(sent)]);

      await pickReason(user);
      await user.click(screen.getByRole('button', { name: t.form.stopAction }));

      await waitFor(() => {
        expect(sent).toHaveLength(2);
      });
      expect(paths(sent)).toEqual([HOLD_PATH, EVENTS_PATH]);

      const holdBody: unknown = await sent[0]!.json();
      const eventBody: unknown = await sent[1]!.json();

      expect(holdBody).toMatchObject({ reasonCode: 'MOLD_CHANGE' });
      expect(eventBody).toMatchObject({ eventTypeCode: 'STOP', reasonCode: 'MOLD_CHANGE' });
      expect(eventBody).toHaveProperty('occurredAt', expect.any(String));
    });

    it('거부된 뒤 고쳐서 다시 등록하면 새 건이 나간다 — 거부로 멈춘 큐가 풀린다', async () => {
      const user = userEvent.setup();
      const sent: Request[] = [];
      let attempt = 0;

      renderScreen([
        sessionsRoute([workSession()]),
        eventsRoute([]),
        {
          match: (request) => request.method === 'POST',
          respond: (request) => {
            sent.push(request);
            attempt += 1;
            return attempt === 1
              ? jsonResponse(
                  {
                    errors: [
                      { scope: 'screen', code: 'INVALID', message: '합성 거부 사유입니다.' },
                    ],
                  },
                  { status: 400 },
                )
              : jsonResponse({}, { status: 201 });
          },
        },
      ]);

      await pickReason(user);
      await user.click(screen.getByRole('button', { name: t.form.stopAction }));
      expect(await screen.findByText('합성 거부 사유입니다.')).toBeVisible();

      await pickReason(user);
      await user.click(screen.getByRole('button', { name: t.form.stopAction }));

      await waitFor(() => expect(paths(sent)).toEqual([HOLD_PATH, HOLD_PATH, EVENTS_PATH]));
      expect(screen.queryByText(t.outbox.stalled)).toBeNull();
    });

    it('등록하면 고른 사유 표시가 함께 지워진다', async () => {
      const user = userEvent.setup();
      const sent: Request[] = [];

      renderScreen([sessionsRoute([workSession()]), eventsRoute([]), writePost(sent)]);

      await pickReason(user);
      expect(await reasonField()).toHaveTextContent(MOLD_CHANGE_NAME);

      await user.click(screen.getByRole('button', { name: t.form.stopAction }));

      await waitFor(() => {
        expect(sent).toHaveLength(2);
      });
      await waitFor(() => {
        expect(screen.getByRole('combobox', { name: t.form.reasonLabel })).toHaveTextContent(
          t.form.reasonPlaceholder,
        );
      });
    });

    it('비고는 W/O 중단 본문으로 나간다', async () => {
      const user = userEvent.setup();
      const sent: Request[] = [];

      renderScreen([sessionsRoute([workSession()]), eventsRoute([]), writePost(sent)]);

      await pickReason(user);
      await user.type(remarksField(), '금형 교체 대기');
      await user.click(screen.getByRole('button', { name: t.form.stopAction }));

      await waitFor(() => {
        expect(sent).toHaveLength(2);
      });

      expect(await sent[0]!.json()).toMatchObject({ note: '금형 교체 대기' });
      expect(await sent[1]!.json()).not.toHaveProperty('note');
    });

    it('사유를 고르지 않으면 보내지 않는다 — 중단 등록이 꺼져 있고 사유 칸이 빨갛다', async () => {
      const user = userEvent.setup();
      const sent: Request[] = [];

      renderScreen([sessionsRoute([workSession()]), eventsRoute([]), writePost(sent)]);

      const field = await reasonField();
      await waitFor(() => {
        expect(field).toBeEnabled();
      });
      expect(field).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByRole('button', { name: t.form.stopAction })).toBeDisabled();

      await pickReason(user);
      expect(screen.getByRole('button', { name: t.form.stopAction })).toBeEnabled();
      expect(sent).toHaveLength(0);
    });

    it('중단된 세션에서는 재개만 누를 수 있다', async () => {
      renderScreen([sessionsRoute([workSession({ statusCode: 'STOPPED' })]), eventsRoute([])]);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.form.resumeAction })).toBeEnabled();
      });
      expect(screen.getByRole('button', { name: t.form.stopAction })).toBeDisabled();
    });

    it('재개는 사유 없이 나간다', async () => {
      const user = userEvent.setup();
      const sent: Request[] = [];

      renderScreen([
        sessionsRoute([workSession({ statusCode: 'STOPPED' })]),
        eventsRoute([]),
        writePost(sent),
      ]);

      await user.click(await screen.findByRole('button', { name: t.form.resumeAction }));

      await waitFor(() => {
        expect(sent).toHaveLength(2);
      });
      expect(paths(sent)).toEqual([RESUME_PATH, EVENTS_PATH]);

      const body: unknown = await sent[1]!.json();

      expect(body).toMatchObject({ eventTypeCode: 'RESUME' });
      expect(body).not.toHaveProperty('reasonCode');
    });

    it('중단을 담으면 중단은 잠기고 재개가 열린다', async () => {
      const user = userEvent.setup();

      renderScreen([
        sessionsRoute([workSession()]),
        eventsRoute([]),
        {
          match: (request) => request.method === 'POST',
          respond: () => jsonResponse({ message: '잠시 뒤 다시' }, { status: 503 }),
        },
      ]);

      await pickReason(user);
      await user.click(screen.getByRole('button', { name: t.form.stopAction }));

      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.form.stopAction })).toBeDisabled();
      });
      expect(screen.getByRole('button', { name: t.form.resumeAction })).toBeEnabled();
    });

    it('전송이 닿으면 세션을 다시 읽는다', async () => {
      const user = userEvent.setup();
      let sessionReads = 0;

      renderScreen([
        {
          match: (request) => isGet(request, SESSIONS_PATH),
          respond: () => {
            sessionReads += 1;

            return jsonResponse({
              items: [workSession()],
              page: { page: 1, size: 50, total: 1 },
            });
          },
        },
        eventsRoute([]),
        {
          match: (request) => request.method === 'POST',
          respond: () => jsonResponse({}, { status: 201 }),
        },
      ]);

      await pickReason(user);
      const before = sessionReads;

      await user.click(screen.getByRole('button', { name: t.form.stopAction }));

      await waitFor(() => {
        expect(sessionReads).toBeGreaterThan(before);
      });
    });

    it('보낸 유형은 다음 다시 읽기까지 남지 않는다', async () => {
      const user = userEvent.setup();
      let sessionHangs = false;

      const { queryClient } = renderScreen([
        {
          match: (request) => isGet(request, SESSIONS_PATH),
          respond: () =>
            sessionHangs
              ?
                new Response(new ReadableStream({ start: () => undefined }), {
                  status: 200,
                  headers: { 'Content-Type': 'application/json' },
                })
              : jsonResponse({
                  items: [workSession()],
                  page: { page: 1, size: 50, total: 1 },
                }),
        },
        eventsRoute([]),
        writePost([]),
      ]);

      await pickReason(user);
      await user.click(screen.getByRole('button', { name: t.form.stopAction }));

      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.form.resumeAction })).toBeDisabled();
      });
      await pickReason(user);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.form.stopAction })).toBeEnabled();
      });

      sessionHangs = true;
      await act(async () => {
        void queryClient.invalidateQueries({ queryKey: workHoldKeys.all });
      });
      await act(async () => {
        await new Promise((resolve) => {
          globalThis.setTimeout(resolve, 0);
        });
      });

      expect(screen.getByRole('button', { name: t.form.stopAction })).toBeEnabled();
      expect(screen.getByRole('button', { name: t.form.resumeAction })).toBeDisabled();
    });

    it('사번을 모르면 두 버튼이 막히고 이유는 맨 위 공용 띠가 말한다', async () => {
      renderScreen(
        [sessionsRoute([workSession()]), eventsRoute([])],
        `/pop/work-hold?workOrderId=${String(WORK_ORDER_ID)}`,
      );

      expect(await screen.findByText(messages.popChrome.workerMissing)).toBeInTheDocument();
      expect(
        screen.queryByText('사번이 확인되지 않아 등록할 수 없습니다. 사번 인증을 먼저 하세요.'),
      ).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: t.form.stopAction })).toBeDisabled();
      expect(screen.getByRole('button', { name: t.form.resumeAction })).toBeDisabled();
    });

    it('세션이 없으면 두 버튼 다 막힌다', async () => {
      renderScreen([sessionsRoute([]), eventsRoute([])]);

      expect(await screen.findByText(t.session.none)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: t.form.stopAction })).toBeDisabled();
      expect(screen.getByRole('button', { name: t.form.resumeAction })).toBeDisabled();
    });

    it('진행 중인 세션에서는 재개가 막힌다', async () => {
      const user = userEvent.setup();
      renderScreen([sessionsRoute([workSession()]), eventsRoute([])]);

      await pickReason(user);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.form.stopAction })).toBeEnabled();
      });
      expect(screen.getByRole('button', { name: t.form.resumeAction })).toBeDisabled();
    });

    it('끝났거나 모르는 상태의 세션에는 중단을 걸 수 없다', async () => {
      renderScreen([sessionsRoute([workSession({ statusCode: 'ENDED' })]), eventsRoute([])]);

      expect(await screen.findAllByText(t.session.sessionNo(2))).not.toHaveLength(0);

      expect(screen.getByRole('button', { name: t.form.stopAction })).toBeDisabled();
      expect(screen.getByRole('button', { name: t.form.resumeAction })).toBeDisabled();
    });

    it('비고 칸을 세운다', async () => {
      renderScreen([sessionsRoute([workSession()]), eventsRoute([])]);

      expect(await Promise.resolve(remarksField())).toBeInTheDocument();
    });
  });

  describe('세션 종료', () => {
    beforeEach(() => {
      globalThis.localStorage.clear();
    });

    afterEach(() => {
      globalThis.localStorage.clear();
    });

    const writePost = (sent: Request[]): StubRoute => ({
      match: (request) => request.method === 'POST',
      respond: (request) => {
        sent.push(request);

        return jsonResponse({}, { status: 201 });
      },
    });

    it('끝낸 뒤 세션이 없으면 「먼저 시작하세요」 대신 끝냈다는 사실과 다음 할 일을 말한다', async () => {
      const user = userEvent.setup();
      const sent: Request[] = [];
      let ended = false;

      renderScreen([
        {
          match: (request) => isGet(request, SESSIONS_PATH),
          respond: () => {
            const items = ended ? [] : [workSession()];
            return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
          },
        },
        eventsRoute([]),
        {
          match: (request) => request.method === 'POST',
          respond: (request) => {
            sent.push(request);
            ended = true;
            return jsonResponse({}, { status: 201 });
          },
        },
      ]);

      await user.click(await screen.findByRole('button', { name: t.end.action }));
      await user.click(await screen.findByRole('button', { name: t.end.confirmAction }));

      expect(await screen.findByText(t.session.ended(messages.workStart.title))).toBeVisible();
      expect(screen.queryByText(t.session.none)).toBeNull();
    });

    it('관리웹에서 이미 끝낸 세션이라 거부되면 서버 문구와 작업 시작으로 가는 길을 주고 다시 보내기를 권하지 않는다', async () => {
      const user = userEvent.setup();
      const message =
        '이미 종료된 작업 세션입니다(관리웹에서 종료됐을 수 있습니다). 작업을 계속하려면 작업 시작을 다시 하세요.';
      let sessionReads = 0;
      const { router } = renderWithProviders(
        <PopIdentityProvider value={UNKNOWN_POP_IDENTITY}>
          <WorkHoldRegisterScreen />
        </PopIdentityProvider>,
        {
          fetch: createStubFetch([
            {
              match: (request) => isGet(request, SESSIONS_PATH),
              respond: () => {
                sessionReads += 1;
                const items = sessionReads === 1 ? [workSession()] : [];
                return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
              },
            },
            eventsRoute([]),
            {
              match: (request) => request.method === 'POST',
              respond: () =>
                jsonResponse(
                  { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message }] },
                  { status: 400 },
                ),
            },
            reasonsRoute,
          ]),
          route: ROUTE,
          dataRouter: true,
        },
      );

      await user.click(await screen.findByRole('button', { name: t.end.action }));
      await user.click(await screen.findByRole('button', { name: t.end.confirmAction }));

      expect(await screen.findByText(t.outbox.locked)).toBeVisible();
      expect(screen.getByText(message)).toBeVisible();
      expect(screen.queryByRole('button', { name: t.outbox.retryNow })).toBeNull();
      expect(screen.queryByRole('button', { name: messages.common.retry })).toBeNull();
      expect(screen.queryByText(t.outbox.stalled)).toBeNull();
      await waitFor(() => expect(sessionReads).toBeGreaterThan(1));
      expect(await screen.findByText(t.session.none)).toBeVisible();

      await user.click(
        screen.getByRole('button', { name: t.outbox.toWorkStart(messages.workStart.title) }),
      );
      await waitFor(() => expect(router?.state.location.pathname).toBe('/pop/work-start'));
    });

    it.each([
      [
        '세션이 닫혀',
        '작업 중인 세션이 없어 W/O 를 중단할 수 없습니다. 작업을 시작한 뒤에 중단하세요.',
      ],
      ['W/O 가 이미 중단돼', '이미 중단된 W/O 입니다. 작업 시작 화면에서 [재개]하세요.'],
    ])(
      '중단을 보내는 사이 %s 서버가 중단을 거부하면 서버 문구와 작업 시작으로 가는 길을 준다',
      async (_case, message) => {
        const user = userEvent.setup();
        const sent: string[] = [];
        let sessionReads = 0;
        const { router } = renderWithProviders(
          <PopIdentityProvider value={UNKNOWN_POP_IDENTITY}>
            <WorkHoldRegisterScreen />
          </PopIdentityProvider>,
          {
            fetch: createStubFetch([
              {
                match: (request) => isGet(request, SESSIONS_PATH),
                respond: () => {
                  sessionReads += 1;
                  const items = sessionReads === 1 ? [workSession()] : [];
                  return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
                },
              },
              eventsRoute([]),
              {
                match: (request) => request.method === 'POST',
                respond: (request) => {
                  sent.push(new URL(request.url).pathname);
                  return jsonResponse(
                    { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message }] },
                    { status: 400 },
                  );
                },
              },
              reasonsRoute,
            ]),
            route: ROUTE,
            dataRouter: true,
          },
        );

        await pickReason(user);
        await user.click(screen.getByRole('button', { name: t.form.stopAction }));

        expect(await screen.findByText(message)).toBeVisible();
        expect(screen.getByText(t.outbox.locked)).toBeVisible();
        expect(sent).toEqual([HOLD_PATH]);
        expect(screen.queryByRole('button', { name: t.outbox.retryNow })).toBeNull();

        await user.click(
          screen.getByRole('button', { name: t.outbox.toWorkStart(messages.workStart.title) }),
        );
        await waitFor(() => expect(router?.state.location.pathname).toBe('/pop/work-start'));
      },
    );

    it('그 밖의 거부는 서버 문구를 그대로 보인다', async () => {
      const user = userEvent.setup();
      renderScreen([
        sessionsRoute([workSession()]),
        eventsRoute([]),
        {
          match: (request) => request.method === 'POST',
          respond: () =>
            jsonResponse(
              { errors: [{ scope: 'screen', code: 'INVALID', message: '합성 거부 사유입니다.' }] },
              { status: 400 },
            ),
        },
      ]);

      await user.click(await screen.findByRole('button', { name: t.end.action }));
      await user.click(await screen.findByRole('button', { name: t.end.confirmAction }));

      expect(await screen.findByText('합성 거부 사유입니다.')).toBeVisible();
      expect(screen.getByText(t.outbox.rejected)).toBeVisible();
    });

    it('확인 창을 거친 뒤에야 세션을 닫는다', async () => {
      const user = userEvent.setup();
      const sent: Request[] = [];

      renderScreen([sessionsRoute([workSession()]), eventsRoute([]), writePost(sent)]);

      await user.click(await screen.findByRole('button', { name: t.end.action }));

      expect(await screen.findByText(t.end.confirmTitle)).toBeInTheDocument();
      expect(sent).toHaveLength(0);

      await user.click(screen.getByRole('button', { name: t.end.confirmAction }));

      await waitFor(() => {
        expect(sent).toHaveLength(1);
      });
      expect(new URL(sent[0]!.url).pathname).toBe(END_PATH);
      expect(await sent[0]!.json()).not.toHaveProperty('stopReasonCode');
    });

    it('계속 작업을 고르면 아무것도 보내지 않는다', async () => {
      const user = userEvent.setup();
      const sent: Request[] = [];

      renderScreen([sessionsRoute([workSession()]), eventsRoute([]), writePost(sent)]);

      await user.click(await screen.findByRole('button', { name: t.end.action }));
      await user.click(await screen.findByRole('button', { name: t.end.keepWorking }));

      await waitFor(() => {
        expect(screen.queryByText(t.end.confirmTitle)).not.toBeInTheDocument();
      });
      expect(sent).toHaveLength(0);
    });

    it('중단된 세션에서는 종료가 잠기고 이유를 말한다', async () => {
      renderScreen([sessionsRoute([workSession({ statusCode: 'STOPPED' })]), eventsRoute([])]);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.end.action })).toBeDisabled();
      });
      expect(screen.getByText(t.end.blocked)).toBeInTheDocument();
    });

    it('세션이 없으면 종료 버튼도 서지 않는다', async () => {
      renderScreen([sessionsRoute([]), eventsRoute([])]);

      expect(await screen.findByText(t.session.none)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: t.end.action })).not.toBeInTheDocument();
    });

    it('사번을 모르면 종료도 잠긴다 — 서버가 거부한다', async () => {
      renderScreen(
        [sessionsRoute([workSession()]), eventsRoute([])],
        `/pop/work-hold?workOrderId=${String(WORK_ORDER_ID)}`,
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.end.action })).toBeDisabled();
      });
    });
  });
});

describe('P-02-10 사유 목록을 받아 두면 끊겨도 고를 수 있다 (#1005)', () => {
  const putCachedReasons = (reasons: { code: string; name: string }[] | null): void => {
    (globalThis as { pop?: unknown }).pop = {
      cache: {
        get: async () => (reasons === null ? undefined : JSON.stringify(reasons)),
        put: async () => undefined,
      },
    };
  };

  afterEach(() => {
    delete (globalThis as { pop?: unknown }).pop;
  });

  it('사유 조회가 실패해도 받아 둔 목록으로 고를 수 있다', async () => {
    putCachedReasons([{ code: 'MOLD_CHANGE', name: MOLD_CHANGE_NAME }]);

    renderScreen([failingRoute(CODE_VALUES_PATH), sessionsRoute([workSession()]), eventsRoute([])]);

    const user = userEvent.setup();
    await pickReason(user);
    expect(await reasonField()).toHaveTextContent(MOLD_CHANGE_NAME);
  });

  it('받아 둔 목록으로 그렸다는 사실을 말한다', async () => {
    putCachedReasons([{ code: 'MOLD_CHANGE', name: MOLD_CHANGE_NAME }]);

    renderScreen([failingRoute(CODE_VALUES_PATH), sessionsRoute([workSession()]), eventsRoute([])]);

    expect(await screen.findByText(t.form.reasonFromCache)).toBeTruthy();
  });

  it('받아 둔 것이 없으면 종전대로 조회 실패를 말한다', async () => {
    putCachedReasons(null);

    renderScreen([failingRoute(CODE_VALUES_PATH), sessionsRoute([workSession()]), eventsRoute([])]);

    expect(await screen.findByText(t.form.reasonLoadFailed)).toBeTruthy();
  });
});
