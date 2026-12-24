import type { components } from '@omf-mes/api-client';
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
import { HandoverAlertSettingsScreen } from './screen';

type HandoverAlertRecipient = components['schemas']['HandoverAlertSetting']['recipients'][number];
type HandoverAlertSetting = components['schemas']['HandoverAlertSetting'];

const t = messages.handoverAlertSettings;
const leave = messages.common.unsavedLeave;

const TYPES = [
  ['PUTAWAY_REQUESTED', '적치', 'GOODS_RECEIPT'],
  ['SHIPMENT_PICKING_REQUESTED', '제품 출하 피킹', 'SHIPMENT_REQUEST'],
  ['MATERIAL_PICKING_REQUESTED', '자재 출고 피킹', 'PICKING_ORDER'],
  ['STOCK_TRANSFER_ARRIVAL_PENDING', '창고 이동 도착', 'STOCK_TRANSFER'],
  ['WORK_ORDER_RELEASED', '작업 시작', 'WORK_ORDER'],
  ['EMERGENCY_WORK_ORDER_RELEASED', '긴급 W/O', 'WORK_ORDER'],
  ['OQC_INSPECTION_REQUESTED', 'OQC 출하검사', 'SHIPMENT_REQUEST'],
  ['REWORK_WORK_ORDER_CREATED', '재작업 실적', 'WORK_ORDER'],
  ['IQC_INSPECTION_REQUESTED', 'IQC 수입검사', 'INBOUND_RECEIPT'],
].map(([alertTypeCode, name, targetTypeCode]) => ({
  alertTypeCode: alertTypeCode as string,
  name: name as string,
  nameVi: `${name as string} (vi)`,
  targetTypeCode: targetTypeCode as string,
}));

const PLANT_A = { plantId: 8401, businessUnitId: 8301, plantCode: 'G1', plantName: '합성 1공장' };
const PLANT_B = { plantId: 8402, businessUnitId: 8301, plantCode: 'G2', plantName: '합성 2공장' };

const person = (
  userId: number,
  overrides: Partial<HandoverAlertRecipient> = {},
): HandoverAlertRecipient => ({
  userId,
  name: `합성 담당 ${String(userId)}`,
  loginId: `syn.user.${String(userId)}`,
  hasPhone: true,
  active: true,
  departmentName: '합성 창고팀',
  ...overrides,
});

interface SetupOptions {
  route?: string;
  plants?: (typeof PLANT_A)[];
  scopes?: { businessUnitId: number; plantId?: number }[];
  settings?: Record<string, Partial<HandoverAlertSetting>>;
  etag?: string | null;
  respondPut?: (request: Request) => Response;
  candidates?: number[];
  extraTypes?: typeof TYPES;
  zaloStatus?: string;
  permissions?: string[];
}

const setup = (options: SetupOptions = {}) => {
  const writes: Request[] = [];
  const summaryQueries: URL[] = [];
  const settings: Record<string, HandoverAlertSetting> = {};
  const types = [...TYPES, ...(options.extraTypes ?? [])];
  for (const type of types) {
    settings[type.alertTypeCode] = {
      plantId: PLANT_A.plantId,
      alertTypeCode: type.alertTypeCode,
      enabled: false,
      zaloEnabled: false,
      recipients: [],
      ...options.settings?.[type.alertTypeCode],
    };
  }

  const pathOf = (request: Request) => new URL(request.url).pathname;
  const plants = (options.plants ?? [PLANT_A]).map((plant) => ({
    ...plant,
    legalEntityId: 8201,
    timezoneCode: 'Asia/Ho_Chi_Minh',
    isActive: true,
  }));
  const routes: StubRoute[] = [
    {
      match: (request) => pathOf(request) === '/mdm/plants',
      respond: () =>
        jsonResponse({ items: plants, page: { page: 1, size: 100, total: plants.length } }),
    },
    {
      match: (request) => pathOf(request) === '/app/handover-alert-types',
      respond: () => jsonResponse({ items: types }),
    },
    {
      match: (request) => pathOf(request) === '/app/handover-alert-settings',
      respond: (request) => {
        summaryQueries.push(new URL(request.url));
        return jsonResponse({
          ...(options.zaloStatus === undefined ? {} : { zaloStatus: options.zaloStatus }),
          items: Object.entries(settings).map(([alertTypeCode, setting]) => ({
            alertTypeCode,
            enabled: setting.enabled,
            zaloEnabled: setting.zaloEnabled,
            recipientCount: setting.recipients.length,
            noPhoneCount: setting.recipients.filter((item) => !item.hasPhone).length,
            inactiveCount: setting.recipients.filter((item) => !item.active).length,
          })),
        });
      },
    },
    {
      match: (request) => pathOf(request) === '/mdm/departments',
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
    },
    {
      match: (request) => pathOf(request) === '/app/notification-settings/recipient-candidates',
      respond: () => {
        const items = (options.candidates ?? [61, 62, 63]).map((id) => ({
          appUserId: id,
          loginId: `syn.c${String(id)}`,
          userName: `후보 ${String(id)}`,
          departmentName: '합성 부서',
          hasPhone: true,
        }));
        return jsonResponse({ items, page: { page: 1, size: 20, total: items.length } });
      },
    },
    {
      match: (request) =>
        request.method === 'GET' && pathOf(request).startsWith('/app/handover-alert-settings/'),
      respond: (request) => {
        const code = decodeURIComponent(pathOf(request).split('/').at(-1) ?? '');
        const etag = options.etag === undefined ? '"3"' : options.etag;
        return jsonResponse(settings[code], etag === null ? {} : { headers: { ETag: etag } });
      },
    },
    {
      match: (request) =>
        request.method === 'PUT' && pathOf(request).startsWith('/app/handover-alert-settings/'),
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
      <HandoverAlertSettingsScreen />
    </SessionProvider>,
    {
      fetch: createStubFetch(routes),
      route: options.route ?? '/notification/handover-settings',
      dataRouter: true,
      session: {
        ...SYNTHETIC_SESSION,
        scopes: options.scopes ?? [{ businessUnitId: 8301 }],
        permissions: options.permissions ?? ['W-CO-14'],
      },
    },
  );
  return { ...view, writes, summaryQueries };
};

const typesPane = () => within(screen.getByRole('region', { name: t.workspace.list }));
const settingPane = (name: string) =>
  within(screen.getByRole('region', { name: t.panes.setting(name) }));

const typeRows = async () =>
  waitFor(() => {
    const found = typesPane().getAllByRole('row').slice(1);
    expect(found).toHaveLength(9);
    return found;
  });

const openType = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(await screen.findByRole('button', { name }));
  const pane = settingPane(name);
  await pane.findByRole('switch', { name: t.fields.enabled });
  return pane;
};

describe('HandoverAlertSettingsScreen — 공장 × 인계 작업', () => {
  it('US2-6 고를 공장이 하나면 공장 칸이 없고 그 공장 설정을 연다', async () => {
    const { summaryQueries } = setup({
      plants: [PLANT_A, PLANT_B],
      scopes: [{ businessUnitId: 8301, plantId: PLANT_B.plantId }],
    });

    await typeRows();
    expect(screen.queryByRole('combobox', { name: t.fields.plant })).toBeNull();
    expect(summaryQueries.at(-1)?.searchParams.get('plantId')).toBe(String(PLANT_B.plantId));
  });

  it('공장이 여럿이면 공장 칸을 보이고 바꾸면 그 공장 요약을 부른다', async () => {
    const user = userEvent.setup();
    const { summaryQueries } = setup({ plants: [PLANT_A, PLANT_B] });

    await typeRows();
    await user.click(screen.getByRole('combobox', { name: t.fields.plant }));
    await user.click(await screen.findByRole('option', { name: 'G2 합성 2공장' }));

    await waitFor(() => {
      expect(summaryQueries.at(-1)?.searchParams.get('plantId')).toBe(String(PLANT_B.plantId));
    });
  });

  it('초기화는 공장이 처음 값(첫 공장)과 다를 때 보이고, 누르면 첫 공장 · 빈 검색어로 돌아가 다시 조회한다', async () => {
    const user = userEvent.setup();
    const { summaryQueries } = setup({ plants: [PLANT_A, PLANT_B] });

    await typeRows();
    expect(screen.queryByRole('button', { name: t.workspace.clear })).toBeNull();
    await user.click(screen.getByRole('combobox', { name: t.fields.plant }));
    await user.click(await screen.findByRole('option', { name: 'G2 합성 2공장' }));
    await user.type(screen.getByRole('searchbox', { name: t.workspace.search }), '자재 출고');
    await user.click(screen.getByRole('button', { name: t.workspace.apply }));
    await waitFor(() => expect(typesPane().getAllByRole('row')).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: t.workspace.clear }));

    await waitFor(() => {
      expect(summaryQueries.at(-1)?.searchParams.get('plantId')).toBe(String(PLANT_A.plantId));
    });
    expect(screen.getByRole('combobox', { name: t.fields.plant })).toHaveTextContent('G1');
    expect(screen.getByRole('searchbox', { name: t.workspace.search })).toHaveValue('');
    await typeRows();
    expect(screen.queryByRole('button', { name: t.workspace.clear })).toBeNull();
  });

  it('US2-3 SC-004 4명일 때 고르기 창에서 1명만 더 고를 수 있다', async () => {
    const user = userEvent.setup();
    const { writes } = setup({
      settings: {
        PUTAWAY_REQUESTED: {
          enabled: true,
          recipients: [person(41), person(42), person(43), person(44)],
        },
      },
    });

    const pane = await openType(user, '적치');
    await user.click(pane.getByRole('button', { name: `+ ${t.actions.add}` }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(await dialog.findByRole('checkbox', { name: '후보 61 선택' }));
    expect(dialog.getByRole('checkbox', { name: '후보 62 선택' })).toBeDisabled();
    expect(dialog.getByRole('checkbox', { name: '후보 63 선택' })).toBeDisabled();

    await user.click(dialog.getByRole('button', { name: '1명 추가' }));
    expect(pane.getByText(t.fields.recipients(5))).toBeInTheDocument();
    await user.click(pane.getByRole('button', { name: t.actions.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    const body = (await (writes[0] as Request).json()) as { recipientUserIds: number[] };
    expect(body.recipientUserIds).toEqual([41, 42, 43, 44, 61]);
  });

  it('US2-5 알림을 켜고 담당자가 0명이면 안내가 보이고 저장은 된다', async () => {
    const user = userEvent.setup();
    const { writes } = setup();

    const pane = await openType(user, '적치');
    await user.click(pane.getByRole('switch', { name: t.fields.enabled }));

    const table = await pane.findByRole('table', { name: t.columns.recipients });
    expect(within(table).getByText(t.state.noRecipients)).toBeInTheDocument();
    await user.click(pane.getByRole('button', { name: t.actions.save }));
    await waitFor(() => expect(writes).toHaveLength(1));
  });

  it('알림을 끄면 Zalo 도 꺼져서 저장된다 — 서버가 「Zalo 만 켬」을 막는다', async () => {
    const user = userEvent.setup();
    const { writes } = setup({
      settings: {
        PUTAWAY_REQUESTED: { enabled: true, zaloEnabled: true, recipients: [person(41)] },
      },
    });

    const pane = await openType(user, '적치');
    await user.click(pane.getByRole('switch', { name: t.fields.enabled }));
    expect(pane.getByRole('switch', { name: t.fields.zalo })).toBeDisabled();
    expect(pane.getByRole('switch', { name: t.fields.zalo })).not.toBeChecked();
    await user.click(pane.getByRole('button', { name: t.actions.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    const request = writes[0] as Request;
    expect(request.headers.get('If-Match')).toBe('"3"');
    expect(await request.json()).toEqual({
      enabled: false,
      zaloEnabled: false,
      recipientUserIds: [41],
    });
  });

  it('행이 아직 없어 ETag 가 없으면 If-Match 없이 저장한다', async () => {
    const user = userEvent.setup();
    const { writes } = setup({ etag: null });

    const pane = await openType(user, '적치');
    await user.click(pane.getByRole('switch', { name: t.fields.enabled }));
    await user.click(pane.getByRole('button', { name: t.actions.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((writes[0] as Request).headers.has('If-Match')).toBe(false);
  });

  it('비활성 담당자가 있으면 저장 전에 막고 해제하라고 알린다', async () => {
    const user = userEvent.setup();
    const { writes } = setup({
      settings: {
        PUTAWAY_REQUESTED: {
          enabled: true,
          recipients: [person(41, { active: false }), person(42)],
        },
      },
    });

    const pane = await openType(user, '적치');
    await user.click(pane.getByRole('switch', { name: t.fields.zalo }));
    await user.click(pane.getByRole('button', { name: t.actions.save }));

    expect(await pane.findByText(t.errors.inactiveRecipients(1))).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('저장하지 않은 변경이 있으면 다른 작업으로 갈 때 확인한다', async () => {
    const user = userEvent.setup();
    setup();

    const pane = await openType(user, '적치');
    await user.click(pane.getByRole('switch', { name: t.fields.enabled }));
    await user.click(screen.getByRole('button', { name: '긴급 W/O' }));

    expect(await screen.findByText(leave.body)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: leave.confirm }));
    expect(
      await screen.findByRole('region', { name: t.panes.setting('긴급 W/O') }),
    ).toBeInTheDocument();
  });

  it('고른 작업을 다시 누르면 고르기를 푼다 — 저장하지 않은 변경이 있으면 먼저 확인한다', async () => {
    const user = userEvent.setup();
    setup();

    const pane = await openType(user, '적치');
    await user.click(pane.getByRole('switch', { name: t.fields.enabled }));
    await user.click(screen.getByRole('button', { name: '적치' }));

    expect(await screen.findByText(leave.body)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: leave.confirm }));
    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: t.panes.setting('적치') }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: '적치' })).not.toHaveAttribute('aria-current');
  });

  it('저장하지 않은 변경을 두고 다른 화면으로 가면 묻고, 계속 편집은 남고 나가기는 옮긴다(#358)', async () => {
    const user = userEvent.setup();
    const { router } = setup();

    const pane = await openType(user, '자재 출고 피킹');
    await user.click(pane.getByRole('switch', { name: t.fields.enabled }));

    await act(async () => {
      await router?.navigate('/system/users-roles');
    });
    const dialog = within(await screen.findByRole('dialog', { name: leave.title }));
    expect(dialog.getByText(leave.body)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: leave.keep }));
    expect(router?.state.location.pathname).toBe('/notification/handover-settings');
    expect(pane.getByRole('switch', { name: t.fields.enabled })).toBeInTheDocument();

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
