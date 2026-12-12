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
  it('머리글 없이 템플릿 목록을 보이고, 줄마다 템플릿 변수 · [변수명 복사] · [수정]이 선다(상세 상자 없음)', async () => {
    const user = userEvent.setup();
    setup();

    await screen.findByRole('button', { name: `${t.fields.appId} ${t.actions.change}` });
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.queryByRole('group', { name: t.panes.status })).toBeNull();
    expect(screen.getByText(t.fields.expiresAt)).toBeInTheDocument();
    expect(screen.getByText(t.fields.refreshedAt)).toBeInTheDocument();
    const list = within(await screen.findByRole('region', { name: t.workspace.list }));
    expect(await list.findAllByText(t.workspace.kinds.event)).toHaveLength(6);
    expect(screen.queryByRole('heading', { name: '템플릿 상세' })).toBeNull();
    expect(list.getByText(t.handover.templateIdHelp)).toBeInTheDocument();
    expect(list.queryByRole('columnheader', { name: '관리' })).toBeNull();
    for (const header of [t.fields.params, t.workspace.templateId]) {
      expect(list.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    expect(list.getByText('line, work_order, event_time, reason')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.copyFor('생산 중단') })).toHaveTextContent(
      t.actions.copy,
    );

    const input = await openTemplate(user, '생산 중단');
    expect(input).toHaveAccessibleDescription(t.handover.templateIdHelp);
    expect(screen.getByRole('button', { name: `생산 중단 ${t.actions.revert}` })).toBeEnabled();
    expect(saveIn('생산 중단')).toBeDisabled();
    expect(screen.queryByRole('button', { name: `생산 중단 ${t.actions.change}` })).toBeNull();
  });

  it('변수명을 복사하면 「템플릿 변수를 복사했습니다.」 알림이 뜬다', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(await screen.findByRole('button', { name: t.actions.copyFor('생산 중단') }));

    expect(await screen.findByText(t.state.copied)).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe('line, work_order, event_time, reason');
  });

  it('템플릿 변수 이름으로 검색하면 그 변수를 쓰는 템플릿만 남는다', async () => {
    const user = userEvent.setup();
    setup();

    const search = await screen.findByRole('searchbox', { name: t.workspace.search });
    const list = within(screen.getByRole('region', { name: t.workspace.list }));
    expect(await list.findByText('생산 실행')).toBeInTheDocument();
    await user.type(search, 'reason');
    await user.click(screen.getByRole('button', { name: t.workspace.apply }));

    expect(list.getByText('생산 중단')).toBeInTheDocument();
    expect(list.queryByText('생산 실행')).toBeNull();
  });

  it('템플릿 ID 로 검색하면 그 ID 의 템플릿만 남는다', async () => {
    const user = userEvent.setup();
    setup({
      data: connection({
        templates: CODES.map((eventCode) => ({
          eventCode,
          templateId: eventCode === 'WORK_SESSION_STOPPED' ? 'TPL-STOP' : null,
        })),
      }),
    });

    const search = await screen.findByRole('searchbox', { name: t.workspace.search });
    const list = within(screen.getByRole('region', { name: t.workspace.list }));
    expect(await list.findByText('생산 실행')).toBeInTheDocument();
    await user.type(search, 'tpl-stop');
    await user.click(screen.getByRole('button', { name: t.workspace.apply }));

    expect(list.getByText('생산 중단')).toBeInTheDocument();
    expect(list.queryByText('생산 실행')).toBeNull();
  });

  it('템플릿 목록은 알림 수신자 · 인계작업 알림 목록과 같은 공용 목록표 — 유형은 가운데, 이름은 왼쪽(#358)', async () => {
    const user = userEvent.setup();
    setup();

    await openTemplate(user, '생산 중단');
    const table = screen.getByRole('table', { name: t.workspace.list });
    const wrapper = table.closest('.list-table');
    expect(wrapper).toHaveClass('zalo-template-table');
    expect(wrapper).not.toHaveClass('users-roles-list');
    expect(table.querySelector('.notify-name-head')).toBeNull();
    expect(within(table).getByRole('columnheader', { name: t.workspace.name })).toBeInTheDocument();
    const row = within(table).getByText('생산 중단').closest('tr') as HTMLElement;
    const [kindCell, nameCell] = within(row).getAllByRole('cell');
    expect(kindCell).toHaveAttribute('data-align', 'center');
    expect(nameCell).not.toHaveAttribute('data-align');
  });

  it('초기화는 검색어가 처음 값(빈칸)과 다를 때만 보이고, 누르면 다시 숨는다(#358)', async () => {
    const user = userEvent.setup();
    setup();

    const search = await screen.findByRole('searchbox', { name: t.workspace.search });
    const filter = box(t.panes.templates);
    expect(filter.getByRole('searchbox', { name: t.workspace.search })).toBe(search);
    expect(filter.getByRole('button', { name: t.workspace.apply })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.workspace.clear })).toBeNull();
    await user.type(search, '생산 중단');
    await user.click(screen.getByRole('button', { name: t.workspace.clear }));

    expect(search).toHaveValue('');
    expect(screen.queryByRole('button', { name: t.workspace.clear })).toBeNull();
  });

  it('[취소][저장]은 상자마다 아래에 서고, 템플릿 ID 를 고치면 그 줄의 저장만 열린다(#358)', async () => {
    const user = userEvent.setup();
    setup();

    await screen.findByRole('button', { name: `${t.fields.appId} ${t.actions.change}` });
    expect(
      within(screen.getByRole('region', { name: t.workspace.list })).queryByRole('button', {
        name: t.actions.save,
      }),
    ).toBeNull();
    expect(saveIn(t.panes.connection)).toBeDisabled();
    expect(box(t.panes.templates).queryByRole('button', { name: t.actions.save })).toBeNull();

    await user.type(await openTemplate(user, '생산 실행'), 'TPL01');
    const save = saveIn('생산 실행');
    expect(save).toBeEnabled();
    expect(saveIn(t.panes.connection)).toBeDisabled();
    expect(screen.getAllByRole('button', { name: t.actions.save })).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: `생산 실행 ${t.actions.revert}` }));
    expect(screen.queryByRole('textbox', { name: t.fields.templateIdFor('생산 실행') })).toBeNull();
    expect(screen.queryByRole('button', { name: `생산 실행 ${t.actions.save}` })).toBeNull();
    expect(
      screen.getByRole('button', { name: `생산 실행 ${t.actions.change}` }),
    ).toBeInTheDocument();
  });

  it('앱 ID · 변수 값 길이 제한을 고쳤다가 [취소]하면 둘 다 되돌린다', async () => {
    const user = userEvent.setup();
    setup();

    const appId = await openField(user, t.fields.appId);
    await user.clear(appId);
    await user.type(appId, '77');
    const length = await openField(user, t.fields.paramMaxLength);
    await user.clear(length);
    await user.type(length, '150');

    expect(
      box(t.panes.connection).getByRole('textbox', { name: new RegExp(t.fields.paramMaxLength) }),
    ).toBe(length);
    await user.click(box(t.panes.connection).getByRole('button', { name: t.actions.revert }));
    expect(appId).not.toBeInTheDocument();
    expect(length).not.toBeInTheDocument();
    expect(box(t.panes.connection).getByText('1234567890')).toBeInTheDocument();
    expect(box(t.panes.connection).getByText(`100${t.values.charUnit}`)).toBeInTheDocument();
    expect(saveIn(t.panes.connection)).toBeDisabled();
  });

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

  it('US7-1 비밀값은 다시 보이지 않고 「등록됨 [변경]」으로만 보인다', async () => {
    setup();

    expect(await screen.findAllByText(t.values.registered)).toHaveLength(2);
    expect(screen.queryByLabelText(t.fields.secretKey)).toBeNull();
    expect(
      screen.getByRole('button', { name: `${t.fields.secretKey} ${t.actions.change}` }),
    ).toHaveTextContent(t.actions.change);
    expect(
      screen.queryByRole('button', { name: `${t.fields.secretKey} ${t.actions.register}` }),
    ).toBeNull();
  });

  it('[수정]으로 연 비밀값 칸은 상자 아래 [취소]로 닫고 저장 값을 그대로 둔다', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(
      await screen.findByRole('button', { name: `${t.fields.secretKey} ${t.actions.change}` }),
    );
    await user.type(screen.getByLabelText(t.fields.secretKey), 'sk');
    expect(saveIn(t.panes.connection)).toBeEnabled();
    expect(
      screen.queryByRole('button', {
        name: new RegExp(`^${t.fields.secretKey} ${t.actions.revert}`),
      }),
    ).toBeNull();
    await user.click(box(t.panes.connection).getByRole('button', { name: t.actions.revert }));
    expect(screen.queryByLabelText(t.fields.secretKey)).toBeNull();
    expect(screen.getAllByText(t.values.registered)).toHaveLength(2);
    expect(saveIn(t.panes.connection)).toBeDisabled();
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

  it('409 면 안내와 다시 불러오기를 보인다', async () => {
    const user = userEvent.setup();
    setup({
      respondPut: () =>
        jsonResponse({ conflictCause: 'user', message: '버전 불일치' }, { status: 409 }),
    });

    await user.clear(await openField(user, t.fields.paramMaxLength));
    await user.type(
      screen.getByRole('textbox', { name: new RegExp(t.fields.paramMaxLength) }),
      '120',
    );
    await user.click(saveIn(t.panes.connection));

    expect(await box(t.panes.connection).findByText(t.state.conflict)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.reload })).toBeInTheDocument();
  });

  it('재등록 필요면 제목 옆 「연결 오류」 · 「발송 OFF」 칩과 오류 안내 한 줄, 오류 상세를 보인다', async () => {
    setup({
      data: connection({
        status: 'REAUTH_REQUIRED',
        lastErrorCode: '-14014',
        lastErrorMessage: '갱신 토큰이 무효입니다',
        deliveryEnabled: false,
      }),
    });

    const chips = within(await screen.findByRole('group', { name: t.panes.status }));
    expect(chips.getByText(t.chips.connectionError)).toBeInTheDocument();
    expect(chips.getByText(t.chips.deliveryOff)).toBeInTheDocument();
    expect(
      screen.getAllByText(t.state.lastError('-14014'), { exact: false }).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText(t.state.reauth, { exact: false }).length).toBeGreaterThan(0);
    const toggle = screen.getByRole('button', { name: t.actions.errorDetail });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('-14014')).toBeNull();
    await userEvent.setup().click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('-14014')).toBeInTheDocument();
    expect(screen.getByText('갱신 토큰이 무효입니다')).toBeInTheDocument();
  });

  it('발송만 꺼져 있으면 「발송 OFF」 칩만 보인다', async () => {
    setup({ data: connection({ deliveryEnabled: false }) });

    const chips = within(await screen.findByRole('group', { name: t.panes.status }));
    expect(chips.getByText(t.chips.deliveryOff)).toBeInTheDocument();
    expect(chips.queryByText(t.chips.connectionError)).toBeNull();
  });

  it('미설정이면 비밀값은 「미등록 [등록]」이고 토큰 일시는 보이지 않는다', async () => {
    setup({
      data: connection({
        status: 'NOT_CONFIGURED',
        appId: null,
        secretKeySet: false,
        refreshTokenSet: false,
        accessTokenExpiresAt: null,
        lastRefreshedAt: null,
      }),
    });

    expect(await screen.findAllByText(t.values.notRegistered)).toHaveLength(3);
    expect(
      screen.getByRole('button', { name: `${t.fields.refreshToken} ${t.actions.register}` }),
    ).toHaveTextContent(t.actions.register);
    expect(screen.queryByText(t.state.reauth)).toBeNull();
    expect(screen.queryByText(t.fields.expiresAt)).toBeNull();
    expect(screen.queryByText(t.fields.refreshedAt)).toBeNull();
  });

  it('US7-1 저장하면 응답 값으로 상태·칸을 다시 그린다 — 첫 조회(미설정)가 남지 않는다', async () => {
    const user = userEvent.setup();
    const empty = connection({
      status: 'NOT_CONFIGURED',
      appId: null,
      secretKeySet: false,
      refreshTokenSet: false,
      accessTokenExpiresAt: null,
      lastRefreshedAt: null,
    });
    setup({
      data: empty,
      saved: connection({
        appId: '123',
        accessTokenExpiresAt: null,
        lastRefreshedAt: null,
        templates: CODES.map((eventCode, index) => ({
          eventCode,
          templateId: `${String(index + 1)}00`,
        })),
      }),
    });

    await user.type(await openField(user, t.fields.appId), '123');
    await user.click(
      screen.getByRole('button', { name: `${t.fields.secretKey} ${t.actions.register}` }),
    );
    await user.type(screen.getByLabelText(t.fields.secretKey), 'sk');
    await user.click(
      screen.getByRole('button', { name: `${t.fields.refreshToken} ${t.actions.register}` }),
    );
    await user.type(screen.getByLabelText(t.fields.refreshToken), 'rt');
    await user.click(saveIn(t.panes.connection));

    expect(await screen.findByText(t.state.saved)).toBeInTheDocument();
    expect(screen.queryByText(t.values.notRegistered)).toBeNull();
    expect(screen.getAllByText(t.values.registered)).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: `${t.fields.secretKey} ${t.actions.change}` }),
    ).toBeInTheDocument();
    expect(box(t.panes.connection).getByText('123')).toBeInTheDocument();
    expect(await openTemplate(user, '생산 실행')).toHaveValue('100');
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

  it('고친 값이 없으면 묻지 않고 옮긴다(#358)', async () => {
    const { router } = setup();
    await screen.findByRole('button', { name: `${t.fields.appId} ${t.actions.change}` });

    await act(async () => {
      await router?.navigate('/system/users-roles');
    });
    expect(router?.state.location.pathname).toBe('/system/users-roles');
    expect(screen.queryByRole('dialog', { name: leave.title })).toBeNull();
  });
});
