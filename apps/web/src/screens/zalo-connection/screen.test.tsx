import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { ZaloConnectionScreen } from './screen';
import type { Connection as ZaloConnection } from './types';

const t = messages.zaloConnection;
const leave = messages.common.unsavedLeave;

const CODES = [
  'WORK_SESSION_STARTED',
  'WORK_SESSION_STOPPED',
  'WORK_SESSION_ENDED',
  'WORK_ORDER_CLOSED',
  'EQUIPMENT_BREAKDOWN_OCCURRED',
  'APPROVAL_ACTION_REQUIRED',
];
const NAMES = [
  '생산 실행',
  '생산 중단',
  '작업 종료',
  '생산 마감',
  '설비 고장 발생',
  '승인 요청·결재 도착',
];

const connection = (overrides: Partial<ZaloConnection> = {}): ZaloConnection => ({
  appId: '1234567890',
  secretKeySet: true,
  refreshTokenSet: true,
  status: 'ACTIVE',
  accessTokenExpiresAt: '2026-10-22T08:10:00Z',
  lastRefreshedAt: '2026-10-21T07:10:00Z',
  lastErrorCode: null,
  lastErrorMessage: null,
  paramMaxLength: 100,
  templates: CODES.map((eventCode) => ({ eventCode, templateId: null })),
  deliveryEnabled: true,
  handoverTemplates: [],
  ...overrides,
});

const setup = (
  options: {
    data?: ZaloConnection;
    saved?: ZaloConnection;
    respondPut?: (request: Request) => Response | Promise<Response>;
  } = {},
) => {
  const writes: Request[] = [];
  let data = options.data ?? connection();
  const view = renderWithProviders(<ZaloConnectionScreen />, {
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/app/notification-events',
        respond: () =>
          jsonResponse({
            items: CODES.map((eventCode, index) => ({ eventCode, eventName: NAMES[index] })),
          }),
      },
      {
        match: (request) =>
          request.method === 'GET' && new URL(request.url).pathname === '/app/zalo-connection',
        respond: () => jsonResponse(data, { headers: { ETag: '"5"' } }),
      },
      {
        match: (request) =>
          request.method === 'PUT' && new URL(request.url).pathname === '/app/zalo-connection',
        respond: (request) => {
          writes.push(request.clone());
          if (options.respondPut !== undefined) return options.respondPut(request);
          data = options.saved ?? data;
          return jsonResponse(data, { headers: { ETag: '"6"' } });
        },
      },
    ]),
    route: '/notification/zalo-connection',
    dataRouter: true,
  });
  return { writes, router: view.router };
};

const openTemplate = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  const search = await screen.findByRole('searchbox', { name: t.workspace.search });
  await user.clear(search);
  await user.type(search, name);
  await user.click(screen.getByRole('button', { name: t.workspace.apply }));
  await user.click(await screen.findByRole('button', { name: `${name} ${t.actions.change}` }));
  return screen.findByRole('textbox', { name: t.fields.templateIdFor(name) });
};

const box = (name: string) => within(screen.getByRole('region', { name }));
const openField = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
  await user.click(
    await screen.findByRole('button', {
      name: new RegExp(`^${label} (${t.actions.change}|${t.actions.register})$`),
    }),
  );
  return screen.getByRole('textbox', { name: new RegExp(label) });
};
const saveIn = (name: string) =>
  screen.queryByRole('region', { name }) === null
    ? screen.getByRole('button', { name: `${name} ${t.actions.save}` })
    : box(name).getByRole('button', { name: t.actions.save });

const echoPut = (initial: ZaloConnection) => {
  let current = initial;
  let version = 5;
  return async (request: Request): Promise<Response> => {
    const body = (await request.json()) as Record<string, unknown>;
    current = {
      ...current,
      appId: body.appId as string | null,
      paramMaxLength: body.paramMaxLength as number,
      templates: body.templates as ZaloConnection['templates'],
      handoverTemplates: body.handoverTemplates as ZaloConnection['handoverTemplates'],
      secretKeySet: current.secretKeySet || 'secretKey' in body,
      refreshTokenSet: current.refreshTokenSet || 'refreshToken' in body,
    };
    version += 1;
    return jsonResponse(current, { headers: { ETag: `"${String(version)}"` } });
  };
};

describe('ZaloConnectionScreen', () => {
  it('변수 값 길이 제한은 Zalo 발송 설정의 [저장]으로 저장된다', async () => {
    const user = userEvent.setup();
    const { writes } = setup({ respondPut: echoPut(connection()) });

    const length = await openField(user, t.fields.paramMaxLength);
    await user.clear(length);
    await user.type(length, '150');
    await user.click(saveIn(t.panes.connection));

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await (writes[0] as Request).json()) as Record<string, unknown>;
    expect(body.paramMaxLength).toBe(150);
    expect(await box(t.panes.connection).findByText(t.state.saved)).toBeInTheDocument();
  });

  it('연결 정보를 저장해도 고치던 템플릿 ID 는 싣지 않고, 고친 채 남았다가 새 ETag 로 따로 저장된다', async () => {
    const user = userEvent.setup();
    const { writes } = setup({ respondPut: echoPut(connection()) });

    await user.type(await openTemplate(user, '생산 실행'), 'TPL01');
    const appId = await openField(user, t.fields.appId);
    await user.clear(appId);
    await user.type(appId, '999');
    await user.click(saveIn(t.panes.connection));

    await waitFor(() => expect(writes).toHaveLength(1));
    const first = writes[0] as Request;
    expect(first.headers.get('If-Match')).toBe('"5"');
    const firstBody = (await first.json()) as Record<string, unknown>;
    expect(firstBody.appId).toBe('999');
    expect(firstBody.templates).toContainEqual({
      eventCode: 'WORK_SESSION_STARTED',
      templateId: null,
    });

    expect(await box(t.panes.connection).findByText(t.state.saved)).toBeInTheDocument();
    expect(saveIn(t.panes.connection)).toBeDisabled();
    expect(screen.getByRole('textbox', { name: t.fields.templateIdFor('생산 실행') })).toHaveValue(
      'TPL01',
    );
    expect(saveIn('생산 실행')).toBeEnabled();

    await user.click(saveIn('생산 실행'));
    await waitFor(() => expect(writes).toHaveLength(2));
    const second = writes[1] as Request;
    expect(second.headers.get('If-Match')).toBe('"6"');
    const secondBody = (await second.json()) as Record<string, unknown>;
    expect(secondBody.appId).toBe('999');
    expect(secondBody.templates).toContainEqual({
      eventCode: 'WORK_SESSION_STARTED',
      templateId: 'TPL01',
    });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: `생산 실행 ${t.actions.save}` })).toBeNull(),
    );
    expect(
      within(screen.getByRole('region', { name: t.workspace.list })).getByText('TPL01'),
    ).toBeInTheDocument();
  });

  it('템플릿 ID 를 저장해도 고치던 연결 정보 · 최대 길이 · 갱신 토큰은 싣지 않고 고친 채 남는다', async () => {
    const user = userEvent.setup();
    const { writes } = setup({ respondPut: echoPut(connection()) });

    const appId = await openField(user, t.fields.appId);
    await user.clear(appId);
    await user.type(appId, '777');
    const length = await openField(user, t.fields.paramMaxLength);
    await user.clear(length);
    await user.type(length, '150');
    await user.click(
      screen.getByRole('button', { name: `${t.fields.refreshToken} ${t.actions.change}` }),
    );
    await user.type(screen.getByLabelText(t.fields.refreshToken), 'rt');

    await user.type(await openTemplate(user, '생산 중단'), 'TPL02');
    await user.click(saveIn('생산 중단'));

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await (writes[0] as Request).json()) as Record<string, unknown>;
    expect(body.appId).toBe('1234567890');
    expect(body.paramMaxLength).toBe(100);
    expect('refreshToken' in body).toBe(false);
    expect(body.templates).toContainEqual({
      eventCode: 'WORK_SESSION_STOPPED',
      templateId: 'TPL02',
    });

    expect(await box(t.workspace.list).findByText(t.state.saved)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `생산 중단 ${t.actions.save}` })).toBeNull();
    expect(appId).toHaveValue('777');
    expect(length).toHaveValue('150');
    expect(screen.getByLabelText(t.fields.refreshToken)).toHaveValue('rt');
    expect(saveIn(t.panes.connection)).toBeEnabled();
  });

  it('US7-1 비밀값을 바꾸지 않고 저장하면 본문에서 생략하고 If-Match 를 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = setup();

    const template = await openTemplate(user, '생산 마감');
    await user.type(template, 'TPL04');
    await user.click(saveIn('생산 마감'));

    await waitFor(() => expect(writes).toHaveLength(1));
    const request = writes[0] as Request;
    expect(request.headers.get('If-Match')).toBe('"5"');
    const body = (await request.json()) as Record<string, unknown>;
    expect('secretKey' in body).toBe(false);
    expect('refreshToken' in body).toBe(false);
    expect(body.templates).toContainEqual({ eventCode: 'WORK_ORDER_CLOSED', templateId: 'TPL04' });
    expect(await screen.findByText(t.state.saved)).toBeInTheDocument();
  });

  it('US7-1 갱신 토큰을 바꾸기로 열어 넣으면 그 값만 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = setup();

    await user.click(
      await screen.findByRole('button', { name: `${t.fields.refreshToken} ${t.actions.change}` }),
    );
    await user.type(screen.getByLabelText(t.fields.refreshToken), 'new-refresh');
    await user.click(saveIn(t.panes.connection));

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await (writes[0] as Request).json()) as Record<string, unknown>;
    expect(body.refreshToken).toBe('new-refresh');
    expect('secretKey' in body).toBe(false);
  });

  it('비밀값 칸을 열고 비워 두거나 길이 제한을 비우면 [저장]이 막히고 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = setup();

    await user.click(
      await screen.findByRole('button', { name: `${t.fields.secretKey} ${t.actions.change}` }),
    );
    expect(saveIn(t.panes.connection)).toBeDisabled();
    await user.type(screen.getByLabelText(t.fields.secretKey), 'sk');
    expect(saveIn(t.panes.connection)).toBeEnabled();

    await user.clear(await openField(user, t.fields.paramMaxLength));
    expect(saveIn(t.panes.connection)).toBeDisabled();
    expect(writes).toHaveLength(0);
  });

  it('어느 상자든 저장하지 않은 값을 두고 다른 화면으로 가면 묻고, 계속 편집은 남고 나가기는 옮긴다(#358)', async () => {
    const user = userEvent.setup();
    const { router, writes } = setup();

    const appId = await openField(user, t.fields.appId);
    await user.clear(appId);
    await user.type(appId, '77');

    await act(async () => {
      await router?.navigate('/system/users-roles');
    });
    const dialog = within(await screen.findByRole('dialog', { name: leave.title }));
    expect(dialog.getByText(leave.body)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: leave.keep }));
    expect(router?.state.location.pathname).toBe('/notification/zalo-connection');
    expect(screen.getByRole('textbox', { name: t.fields.appId })).toHaveValue('77');

    await act(async () => {
      await router?.navigate('/system/users-roles');
    });
    await user.click(
      within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
        name: leave.confirm,
      }),
    );
    await waitFor(() => expect(router?.state.location.pathname).toBe('/system/users-roles'));
    expect(writes).toHaveLength(0);
  });
});
