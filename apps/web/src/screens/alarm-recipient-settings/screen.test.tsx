import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { SessionProvider } from '../../patterns/session';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { AlarmRecipientSettingsScreen } from './screen';
import type { Setting, SettingRecipient, SettingSummary } from './types';

const t = messages.alarmRecipientSettings;
const leave = messages.common.unsavedLeave;

const EVENTS = [
  { eventCode: 'WORK_SESSION_STARTED', eventName: '생산 실행', recipientMode: 'CONFIGURED' },
  { eventCode: 'WORK_SESSION_STOPPED', eventName: '생산 중단', recipientMode: 'CONFIGURED' },
  { eventCode: 'WORK_SESSION_ENDED', eventName: '작업 종료', recipientMode: 'CONFIGURED' },
  { eventCode: 'WORK_ORDER_CLOSED', eventName: '생산 마감', recipientMode: 'CONFIGURED' },
  {
    eventCode: 'EQUIPMENT_BREAKDOWN_OCCURRED',
    eventName: '설비 고장 발생',
    recipientMode: 'CONFIGURED',
  },
  {
    eventCode: 'APPROVAL_ACTION_REQUIRED',
    eventName: '승인 요청·결재 도착',
    recipientMode: 'APPROVER',
  },
] as const;

const DEPT = 7;

const person = (
  appUserId: number,
  overrides: Partial<SettingRecipient> = {},
): SettingRecipient => ({
  appUserId,
  loginId: `syn.user.${String(appUserId)}`,
  userName: `합성 사용자 ${String(appUserId)}`,
  departmentName: '합성 부서',
  active: true,
  hasPhone: true,
  ...overrides,
});

interface SetupOptions {
  route?: string;
  zaloStatus?: SettingSummary['zaloStatus'];
  permissions?: string[];
  settings?: Record<string, Partial<Setting>>;
  respondPut?: (request: Request) => Response;
  departmentTotal?: number;
  sessionDepartmentId?: number;
  extraDepartments?: Array<{
    departmentId: number;
    departmentCode: string;
    departmentName: string;
  }>;
  candidates?: Array<{
    appUserId: number;
    loginId: string;
    userName: string;
    departmentName: string | null;
    hasPhone: boolean;
  }>;
}

const setup = (options: SetupOptions = {}) => {
  const writes: Request[] = [];
  const candidateQueries: URL[] = [];
  const settings: Record<string, Setting> = {};
  for (const event of EVENTS) {
    settings[event.eventCode] = {
      departmentId: DEPT,
      eventCode: event.eventCode,
      enabled: false,
      zaloEnabled: false,
      recipients: [],
      ...options.settings?.[event.eventCode],
    };
  }

  const pathOf = (request: Request) => new URL(request.url).pathname;
  const routes: StubRoute[] = [
    {
      match: (request) => pathOf(request) === '/mdm/departments',
      respond: () =>
        jsonResponse({
          items: [
            {
              departmentId: DEPT,
              departmentCode: 'D-PRD1',
              departmentName: '생산1팀',
              parentDepartmentId: null,
              businessUnitId: null,
              isActive: true,
            },
            ...(options.extraDepartments ?? []).map((item) => ({
              ...item,
              parentDepartmentId: null,
              businessUnitId: null,
              isActive: true,
            })),
          ],
          page: {
            page: 1,
            size: 100,
            total: options.departmentTotal ?? 1 + (options.extraDepartments?.length ?? 0),
          },
        }),
    },
    {
      match: (request) => pathOf(request) === '/app/notification-events',
      respond: () => jsonResponse({ items: EVENTS }),
    },
    {
      match: (request) => pathOf(request) === '/app/notification-settings',
      respond: () =>
        jsonResponse({
          departmentId: DEPT,
          departmentName: '생산1팀',
          zaloStatus: options.zaloStatus ?? 'ACTIVE',
          items: Object.values(settings).map((setting) => ({
            eventCode: setting.eventCode,
            enabled: setting.enabled,
            zaloEnabled: setting.zaloEnabled,
            recipientCount: setting.recipients.length,
            noPhoneCount: setting.recipients.filter((item) => !item.hasPhone).length,
          })),
        }),
    },
    {
      match: (request) => pathOf(request) === '/app/notification-settings/recipient-candidates',
      respond: (request) => {
        candidateQueries.push(new URL(request.url));
        const items = options.candidates ?? [
          {
            appUserId: 51,
            loginId: 'syn.a',
            userName: '후보 가',
            departmentName: '합성 부서',
            hasPhone: true,
          },
          {
            appUserId: 52,
            loginId: 'syn.b',
            userName: '후보 나',
            departmentName: null,
            hasPhone: false,
          },
        ];
        return jsonResponse({ items, page: { page: 1, size: 20, total: items.length } });
      },
    },
    {
      match: (request) =>
        request.method === 'GET' &&
        pathOf(request).startsWith(`/app/notification-settings/${String(DEPT)}/`),
      respond: (request) => {
        const code = decodeURIComponent(pathOf(request).split('/').at(-1) ?? '');
        return jsonResponse(settings[code], { headers: { ETag: '"3"' } });
      },
    },
    {
      match: (request) =>
        request.method === 'PUT' && pathOf(request).startsWith('/app/notification-settings/'),
      respond: (request) => {
        writes.push(request.clone());
        if (options.respondPut !== undefined) return options.respondPut(request);
        const code = decodeURIComponent(pathOf(request).split('/').at(-1) ?? '');
        return jsonResponse(settings[code], { headers: { ETag: '"4"' } });
      },
    },
  ];

  const view = renderWithProviders(
    <SessionProvider>
      <AlarmRecipientSettingsScreen />
    </SessionProvider>,
    {
      fetch: createStubFetch(routes),
      route: options.route ?? `/notification/recipient-settings?department=${String(DEPT)}`,
      dataRouter: true,
      session: {
        ...SYNTHETIC_SESSION,
        permissions: options.permissions ?? ['W-CO-11'],
        ...(options.sessionDepartmentId === undefined
          ? {}
          : { departmentId: options.sessionDepartmentId }),
      },
    },
  );
  return { ...view, writes, candidateQueries };
};
const settingPane = (eventName: string) =>
  within(screen.getByRole('region', { name: t.panes.setting(eventName) }));

const openEvent = async (user: ReturnType<typeof userEvent.setup>, eventName: string) => {
  await user.click(await screen.findByRole('button', { name: eventName }));
  return settingPane(eventName);
};

describe('AlarmRecipientSettingsScreen — 부서 × 이벤트', () => {
  it('US4-3 후보 창은 활성 사용자를 번호 여부와 함께 보이고, 고른 사람을 더한다', async () => {
    const user = userEvent.setup();
    const { candidateQueries } = setup({
      settings: { WORK_ORDER_CLOSED: { enabled: true, recipients: [person(41)] } },
    });

    const pane = await openEvent(user, '생산 마감');
    await user.click(await pane.findByRole('button', { name: `+ ${t.actions.add}` }));

    const dialog = within(await screen.findByRole('dialog', { name: t.picker.title }));
    const noPhoneRow = (await dialog.findByText('후보 나')).closest('tr') as HTMLElement;
    expect(within(noPhoneRow).getByText(t.values.phoneMissing)).toBeInTheDocument();
    expect(dialog.getByRole('columnheader', { name: t.columns.phone })).toBeInTheDocument();
    expect(candidateQueries.at(-1)?.searchParams.get('page')).toBe('1');
    expect(dialog.getByRole('table', { name: t.picker.caption })).toBeInTheDocument();
    expect(dialog.queryByText(t.picker.caption)).toBeNull();
    expect(dialog.getByRole('button', { name: t.actions.addPick })).toBeDisabled();

    await user.click(within(noPhoneRow).getByRole('checkbox'));
    await user.click(dialog.getByRole('button', { name: t.actions.addSelected(1) }));

    const list = pane.getByRole('table', { name: t.columns.recipients });
    expect(within(list).getByText('후보 나')).toBeInTheDocument();
    expect(pane.getByText(t.fields.recipients(2))).toBeInTheDocument();
  });

  it('후보 검색은 입력한 말을 keyword 로 실어 첫 쪽부터 다시 부른다', async () => {
    const user = userEvent.setup();
    const { candidateQueries } = setup();

    const pane = await openEvent(user, '생산 마감');
    await user.click(await pane.findByRole('button', { name: `+ ${t.actions.add}` }));
    const dialog = within(await screen.findByRole('dialog', { name: t.picker.title }));
    await user.type(dialog.getByRole('searchbox', { name: t.picker.searchLabel }), '후보{Enter}');

    await waitFor(() => expect(candidateQueries.at(-1)?.searchParams.get('keyword')).toBe('후보'));
    expect(candidateQueries.at(-1)?.searchParams.get('page')).toBe('1');
  });

  it('저장은 경로형 PUT + If-Match + 본문 {enabled, zaloEnabled, recipientUserIds} 다', async () => {
    const user = userEvent.setup();
    const { writes } = setup({
      settings: { WORK_ORDER_CLOSED: { enabled: true, recipients: [person(41), person(42)] } },
    });

    const pane = await openEvent(user, '생산 마감');
    await user.click(await pane.findByRole('switch', { name: t.fields.zalo }));
    await user.click(pane.getByRole('button', { name: `합성 사용자 41 ${t.actions.remove}` }));
    await user.click(pane.getByRole('button', { name: t.actions.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    const request = writes[0] as Request;
    expect(new URL(request.url).pathname).toBe(
      `/app/notification-settings/${String(DEPT)}/WORK_ORDER_CLOSED`,
    );
    expect(request.headers.get('If-Match')).toBe('"3"');
    expect(request.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
    expect(await request.json()).toEqual({
      enabled: true,
      zaloEnabled: true,
      recipientUserIds: [42],
    });
    expect(await screen.findByText(t.state.saved)).toBeInTheDocument();
  });

  it('결재 이벤트 저장은 수신자를 싣지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = setup();

    const pane = await openEvent(user, '승인 요청·결재 도착');
    await user.click(await pane.findByRole('switch', { name: t.fields.enabled }));
    await user.click(pane.getByRole('button', { name: t.actions.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(await (writes[0] as Request).json()).toEqual({
      enabled: true,
      zaloEnabled: false,
      recipientUserIds: [],
    });
  });

  it('비활성 수신자가 있으면 보내지 않고 해제하라고 알린다', async () => {
    const user = userEvent.setup();
    const { writes } = setup({
      settings: {
        WORK_ORDER_CLOSED: { enabled: true, recipients: [person(41, { active: false })] },
      },
    });

    const pane = await openEvent(user, '생산 마감');
    await user.click(await pane.findByRole('switch', { name: t.fields.zalo }));
    await user.click(pane.getByRole('button', { name: t.actions.save }));

    expect(await pane.findByText(t.errors.inactiveRecipient)).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('저장하지 않은 변경이 있을 때 다른 이벤트를 고르면 확인하고, 버리면 이동한다', async () => {
    const user = userEvent.setup();
    setup();

    const pane = await openEvent(user, '생산 마감');
    await user.click(await pane.findByRole('switch', { name: t.fields.enabled }));
    await user.click(screen.getByRole('button', { name: '생산 실행' }));

    const dialog = within(await screen.findByRole('dialog', { name: leave.title }));
    expect(dialog.getByText(leave.body)).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: /닫기/ })).toBeNull();
    await user.click(dialog.getByRole('button', { name: leave.keep }));
    expect(screen.getByRole('region', { name: t.panes.setting('생산 마감') })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '생산 실행' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
        name: leave.confirm,
      }),
    );
    expect(
      await screen.findByRole('region', { name: t.panes.setting('생산 실행') }),
    ).toBeInTheDocument();
  });

  it('저장하지 않은 변경을 두고 다른 화면으로 가면 묻고, 계속 편집은 남고 나가기는 옮긴다(#358)', async () => {
    const user = userEvent.setup();
    const { router } = setup();

    const pane = await openEvent(user, '생산 마감');
    await user.click(await pane.findByRole('switch', { name: t.fields.enabled }));

    await act(async () => {
      await router?.navigate('/system/users-roles');
    });
    const dialog = within(await screen.findByRole('dialog', { name: leave.title }));
    expect(dialog.getByText(leave.body)).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: /닫기/ })).toBeNull();
    await user.click(dialog.getByRole('button', { name: leave.keep }));
    expect(router?.state.location.pathname).toBe('/notification/recipient-settings');
    expect(screen.getByRole('region', { name: t.panes.setting('생산 마감') })).toBeInTheDocument();

    await act(async () => {
      await router?.navigate('/system/users-roles');
    });
    await user.click(
      within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
        name: leave.confirm,
      }),
    );
    await waitFor(() => expect(router?.state.location.pathname).toBe('/system/users-roles'));
  });
});
