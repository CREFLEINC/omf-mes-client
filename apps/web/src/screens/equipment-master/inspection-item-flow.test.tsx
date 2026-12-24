import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import {
  codeValuesResponse,
  cycleCodeValues,
  groupsResponse,
  inspectionItems,
  inspectionItemsResponse,
  inspectionTypeCodeValues,
  judgmentMethodCodeValues,
  plantsResponse,
  processesResponse,
  statusCodeValues,
  uomsResponse,
} from './fixtures';
import { EquipmentMasterScreen } from './screen';
import type { EquipmentInspectionItem } from './types';

const t = messages.equipmentMaster;
const ti = t.inspectionItem;

const isPath = (request: Request, pathname: string): boolean =>
  new URL(request.url).pathname === pathname;

const codeValuesFor = (codeGroupCode: string | null) => {
  if (codeGroupCode === 'CYCLE_TYPE') return cycleCodeValues;
  if (codeGroupCode === 'EQUIPMENT_INSPECTION_TYPE') return inspectionTypeCodeValues;
  if (codeGroupCode === 'EQUIPMENT_INSPECTION_JUDGMENT_METHOD') return judgmentMethodCodeValues;

  return statusCodeValues;
};

const DETAIL_PATH = '/mdm/equipment-inspection-items/4001';

interface Options {
  items?: EquipmentInspectionItem[];
  writes?: Request[];
  sent?: URL[];
  codeEditable?: boolean;
  assignmentCount?: number;
  listFail?: boolean;
}

const routes = (options: Options): StubRoute[] => [
  {
    match: (request) => request.method === 'GET' && isPath(request, DETAIL_PATH),
    respond: () =>
      jsonResponse(
        {
          equipmentInspectionItem: options.items?.[0] ?? inspectionItems[0],
          editability: {
            codeEditable: options.codeEditable ?? true,
            reason: options.codeEditable === false ? 'REFERENCED' : 'EDITABLE',
            referenceCount: options.assignmentCount ?? 0,
          },
          assignmentCount: options.assignmentCount ?? 0,
        },
        { headers: { ETag: 'W/"41"' } },
      ),
  },
  {
    match: (request) => request.method === 'PUT' && isPath(request, DETAIL_PATH),
    respond: (request) => {
      options.writes?.push(request.clone());
      return jsonResponse(inspectionItems[0]);
    },
  },
  {
    match: (request) =>
      request.method === 'POST' && isPath(request, '/mdm/equipment-inspection-items'),
    respond: (request) => {
      options.writes?.push(request.clone());
      return jsonResponse(inspectionItems[0], { status: 201 });
    },
  },
  {
    match: (request) =>
      request.method === 'GET' && isPath(request, '/mdm/equipment-inspection-items'),
    respond: (request) => {
      options.sent?.push(new URL(request.url));

      return options.listFail === true
        ? jsonResponse({ errors: [] }, { status: 500 })
        : jsonResponse(inspectionItemsResponse(options.items ?? inspectionItems));
    },
  },
  {
    match: (request) => isPath(request, '/mdm/equipment-groups'),
    respond: () => jsonResponse(groupsResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/plants'),
    respond: () => jsonResponse(plantsResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/processes'),
    respond: () => jsonResponse(processesResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/uoms'),
    respond: () => jsonResponse(uomsResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/code-values'),
    respond: (request) =>
      jsonResponse(
        codeValuesResponse(codeValuesFor(new URL(request.url).searchParams.get('codeGroupCode'))),
      ),
  },
];

const renderAt = (options: Options = {}, route = '/?view=inspection-items') =>
  renderWithProviders(
    <SessionProvider>
      <EquipmentMasterScreen />
    </SessionProvider>,
    { session: null, route, fetch: createStubFetch(routes(options)) },
  );

const pane = async (): Promise<HTMLElement> => screen.findByRole('region', { name: ti.paneTitle });
const filterBox = (): HTMLElement =>
  screen.getByRole('region', { name: messages.common.paneList.filter });
const dialog = (): HTMLElement => screen.getByRole('dialog');

const bodyOf = async (request: Request): Promise<Record<string, unknown>> =>
  (await request.clone().json()) as Record<string, unknown>;

const pick = async (
  user: ReturnType<typeof userEvent.setup>,
  name: RegExp,
  option: string | RegExp,
): Promise<void> => {
  await user.click(within(dialog()).getByRole('combobox', { name }));
  await user.click(await screen.findByRole('option', { name: option }));
};

describe('W-05-12 점검 항목 마스터 — 목록', () => {
  it('미사용 포함을 켜면 조건이 나간다', async () => {
    const user = userEvent.setup();
    const sent: URL[] = [];

    renderAt({ sent });
    await within(await pane()).findByText('벨트 장력');
    await user.click(
      within(filterBox()).getByRole('checkbox', { name: messages.common.includeInactive }),
    );

    await waitFor(() => {
      expect(sent.some((url) => url.searchParams.get('includeInactive') === 'true')).toBe(true);
    });
  });

  it('자산 뷰에서는 마스터를 조회하지 않는다', async () => {
    const sent: URL[] = [];

    renderAt({ sent }, '/');

    await screen.findByRole('tab', { name: ti.tabLabel });
    expect(sent).toHaveLength(0);
  });
});

describe('W-05-12 점검 항목 마스터 — 만든다', () => {
  const openCreate = async (
    user: ReturnType<typeof userEvent.setup>,
    options: Options = {},
  ): Promise<void> => {
    renderAt(options);
    await within(await pane()).findByText('벨트 장력');
    await user.click(screen.getByRole('button', { name: ti.addTarget }));
  };

  it('측정값 판정이면 단위·상하한을 함께 묻는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    await openCreate(user, { writes });

    await user.type(within(dialog()).getByRole('textbox', { name: /항목코드/ }), 'INS-09');
    await user.type(within(dialog()).getByRole('textbox', { name: /항목명/ }), '체결 토크');
    await user.type(within(dialog()).getByRole('textbox', { name: /표시 순서/ }), '3');
    await pick(user, /공장/, /제1공장/);
    await pick(user, /점검 유형/, '일상');
    await pick(user, /판정 방식/, '측정값');
    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));

    expect(await within(dialog()).findAllByText(ti.validation.required)).toHaveLength(3);
    expect(writes).toHaveLength(0);
  });

  it('측정값으로 적다가 육안으로 바꾸면 측정 세 칸을 비워 보낸다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    await openCreate(user, { writes });

    await user.type(within(dialog()).getByRole('textbox', { name: /항목코드/ }), 'INS-09');
    await user.type(within(dialog()).getByRole('textbox', { name: /항목명/ }), '체결 토크');
    await user.type(within(dialog()).getByRole('textbox', { name: /표시 순서/ }), '3');
    await pick(user, /공장/, /제1공장/);
    await pick(user, /점검 유형/, '일상');
    await pick(user, /판정 방식/, '측정값');
    await user.type(within(dialog()).getByRole('textbox', { name: /측정 하한/ }), '1');
    await user.type(within(dialog()).getByRole('textbox', { name: /측정 상한/ }), '5');
    await pick(user, /판정 방식/, '육안');
    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(await bodyOf(writes[0] as Request)).toMatchObject({
      judgmentMethodCode: 'VISUAL',
      uomId: null,
      lowerLimit: null,
      upperLimit: null,
    });
  });

  it('다 채우면 등록이 나간다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    await openCreate(user, { writes });

    await user.type(within(dialog()).getByRole('textbox', { name: /항목코드/ }), 'INS-09');
    await user.type(within(dialog()).getByRole('textbox', { name: /항목명/ }), '체결 토크');
    await user.type(within(dialog()).getByRole('textbox', { name: /표시 순서/ }), '3');
    await pick(user, /공장/, /제1공장/);
    await pick(user, /점검 유형/, '일상');
    await pick(user, /판정 방식/, '육안');
    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));

    const body = await bodyOf(writes[0] as Request);

    expect(body).toMatchObject({
      itemCode: 'INS-09',
      itemName: '체결 토크',
      judgmentMethodCode: 'VISUAL',
      sequenceNo: 3,
      uomId: null,
      lowerLimit: null,
      upperLimit: null,
    });
  });

  it('등록에는 잠금 토큰을 싣지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    await openCreate(user, { writes });

    await user.type(within(dialog()).getByRole('textbox', { name: /항목코드/ }), 'INS-09');
    await user.type(within(dialog()).getByRole('textbox', { name: /항목명/ }), '체결 토크');
    await user.type(within(dialog()).getByRole('textbox', { name: /표시 순서/ }), '3');
    await pick(user, /공장/, /제1공장/);
    await pick(user, /점검 유형/, '일상');
    await pick(user, /판정 방식/, '육안');
    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((writes[0] as Request).headers.get('If-Match')).toBeNull();
  });
});

describe('W-05-12 점검 항목 마스터 — 고친다', () => {
  const openEdit = async (
    user: ReturnType<typeof userEvent.setup>,
    options: Options = {},
  ): Promise<void> => {
    renderAt(options);
    await user.click(
      await within(await pane()).findByRole('button', {
        name: ti.pickLabel('INS-01', '벨트 장력'),
      }),
    );
    await user.click(await screen.findByRole('button', { name: t.detail.edit }));
  };

  it('상세의 잠금 토큰을 싣는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    await openEdit(user, { writes });

    await waitFor(() => {
      expect(within(dialog()).getByRole('button', { name: messages.common.save })).toBeEnabled();
    });
    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((writes[0] as Request).headers.get('If-Match')).toBe('W/"41"');
  });

  it('사용을 끄면 그 값이 실려 나간다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    await openEdit(user, { writes });

    await waitFor(() => {
      expect(within(dialog()).getByRole('button', { name: messages.common.save })).toBeEnabled();
    });
    await user.click(within(dialog()).getByRole('switch', { name: /사용/ }));
    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((await bodyOf(writes[0] as Request)).isActive).toBe(false);
  });
});
