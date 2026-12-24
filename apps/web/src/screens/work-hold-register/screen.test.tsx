import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from '../../patterns/pop-identity';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { WORK_ORDER_ID, WORK_SESSION_ID, WORKER_NO, workSession } from './fixtures';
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

const reasonButton = (name = MOLD_CHANGE_NAME) => screen.findByRole('button', { name });

const pickReason = async (user: User, name = MOLD_CHANGE_NAME): Promise<void> => {
  const button = await reasonButton(name);
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
  await user.click(button);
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
      expect(await reasonButton()).toHaveAttribute('aria-pressed', 'true');

      await user.click(screen.getByRole('button', { name: t.form.stopAction }));

      await waitFor(() => {
        expect(sent).toHaveLength(2);
      });
      await waitFor(() => {
        expect(screen.getByRole('button', { name: MOLD_CHANGE_NAME })).toHaveAttribute(
          'aria-pressed',
          'false',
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

    it('사유를 고르지 않으면 보내지 않는다 — 중단 등록이 꺼져 있고 사유를 선택하라고 안내한다', async () => {
      const user = userEvent.setup();
      const sent: Request[] = [];

      renderScreen([sessionsRoute([workSession()]), eventsRoute([]), writePost(sent)]);

      const field = await reasonButton();
      await waitFor(() => {
        expect(field).toBeEnabled();
      });
      expect(screen.getByText(t.form.reasonPlaceholder)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: t.form.stopAction })).toBeDisabled();

      await pickReason(user);
      expect(screen.getByRole('button', { name: t.form.stopAction })).toBeEnabled();
      expect(sent).toHaveLength(0);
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
  });
});
