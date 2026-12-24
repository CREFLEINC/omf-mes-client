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
  assignmentsResponse,
  codeValuesResponse,
  cycleCodeValues,
  groupById,
  groupDetail,
  groupsResponse,
  inspectionItems,
  inspectionItemsResponse,
  inspectionTypeCodeValues,
  makeAssignment,
  plantsResponse,
  processesResponse,
  statusCodeValues,
  equipmentDetail,
  equipmentItems,
  equipmentsResponse,
} from './fixtures';
import { EquipmentMasterScreen } from './screen';
import type { EquipmentInspectionAssignments, InspectionItemAssignment } from './types';

const t = messages.equipmentMaster;
const ti = t.inspection;

const isPath = (request: Request, pathname: string): boolean =>
  new URL(request.url).pathname === pathname;

const idOf = (request: Request): number => Number(new URL(request.url).pathname.split('/').at(-1));

const codeValuesFor = (codeGroupCode: string | null) => {
  if (codeGroupCode === 'CYCLE_TYPE') return cycleCodeValues;

  return codeGroupCode === 'EQUIPMENT_INSPECTION_TYPE'
    ? inspectionTypeCodeValues
    : statusCodeValues;
};

const GROUP_INSPECTION_PATH = '/mdm/equipment-groups/101/inspection-items';

const EQUIPMENT_INSPECTION_PATH = '/mdm/equipments/2001/inspection-items';

interface Options {
  assignments?: InspectionItemAssignment[];
  writes?: Request[];
  assignmentsFail?: boolean;
  masterFail?: boolean;
  master?: typeof inspectionItems;
  writeStatus?: number;
  writeBody?: unknown;
  equipmentAssignments?: EquipmentInspectionAssignments;
}

const routes = (options: Options): StubRoute[] => [
  {
    match: (request) => request.method === 'GET' && isPath(request, EQUIPMENT_INSPECTION_PATH),
    respond: () =>
      jsonResponse(
        options.equipmentAssignments ?? {
          assigned: [],
          effective: [],
          resolvedFromLevelCode: 'NONE',
        },
        { headers: { ETag: 'W/"55"' } },
      ),
  },
  {
    match: (request) => request.method === 'PUT' && isPath(request, EQUIPMENT_INSPECTION_PATH),
    respond: (request) => {
      options.writes?.push(request.clone());

      return jsonResponse({
        assigned: [],
        effective: [],
        resolvedFromLevelCode: 'NONE',
      });
    },
  },
  {
    match: (request) => request.method === 'GET' && isPath(request, GROUP_INSPECTION_PATH),
    respond: () =>
      options.assignmentsFail === true
        ? jsonResponse({ errors: [] }, { status: 500 })
        : jsonResponse(assignmentsResponse(options.assignments ?? []), {
            headers: { ETag: 'W/"31"' },
          }),
  },
  {
    match: (request) => request.method === 'PUT' && isPath(request, GROUP_INSPECTION_PATH),
    respond: (request) => {
      options.writes?.push(request.clone());

      return options.writeStatus === undefined
        ? jsonResponse(assignmentsResponse(options.assignments ?? []))
        : jsonResponse(options.writeBody ?? { errors: [] }, { status: options.writeStatus });
    },
  },
  {
    match: (request) => isPath(request, '/mdm/equipment-inspection-items'),
    respond: () =>
      options.masterFail === true
        ? jsonResponse({ errors: [] }, { status: 500 })
        : jsonResponse(inspectionItemsResponse(options.master ?? inspectionItems)),
  },
  {
    match: (request) => request.method === 'GET' && isPath(request, '/mdm/equipment-groups'),
    respond: () => jsonResponse(groupsResponse()),
  },
  {
    match: (request) =>
      request.method === 'GET' &&
      new URL(request.url).pathname.startsWith('/mdm/equipment-groups/'),
    respond: (request) => {
      const found = groupById(idOf(request));

      return found === undefined
        ? jsonResponse({ message: '없는 그룹' }, { status: 404 })
        : jsonResponse(groupDetail(found), { headers: { ETag: '7' } });
    },
  },
  {
    match: (request) => isPath(request, '/mdm/equipments'),
    respond: () => jsonResponse(equipmentsResponse()),
  },
  {
    match: (request) =>
      request.method === 'GET' &&
      new URL(request.url).pathname.startsWith('/mdm/equipments/') &&
      !new URL(request.url).pathname.endsWith('/inspection-items'),
    respond: (request) => {
      const found = equipmentItems.find((item) => item.equipmentId === idOf(request));
      return found === undefined
        ? jsonResponse({ message: '없는 설비' }, { status: 404 })
        : jsonResponse(equipmentDetail(found), { headers: { ETag: '9' } });
    },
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
    match: (request) => isPath(request, '/mdm/code-values'),
    respond: (request) =>
      jsonResponse(
        codeValuesResponse(codeValuesFor(new URL(request.url).searchParams.get('codeGroupCode'))),
      ),
  },
];

const renderAt = (options: Options = {}) =>
  renderWithProviders(
    <SessionProvider>
      <EquipmentMasterScreen />
    </SessionProvider>,
    { session: null, route: '/?grp=101&tab=inspection', fetch: createStubFetch(routes(options)) },
  );

const pane = async (): Promise<HTMLElement> => screen.findByRole('region', { name: ti.paneTitle });
const dialog = (): HTMLElement => screen.getByRole('dialog');

const openDialog = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  const editButton = await within(await pane()).findByRole('button', { name: ti.editAction });

  await waitFor(() => expect(editButton).toBeEnabled());
  await user.click(editButton);
};

const bodyOf = async (request: Request): Promise<Record<string, unknown>> =>
  (await request.clone().json()) as Record<string, unknown>;

describe('W-05-12 점검 항목 — 부여를 고친다', () => {
  it('고치지 않고 저장하면 지금 부여가 그대로 나간다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderAt({ assignments: [makeAssignment(inspectionItems[0] as never)], writes });
    await openDialog(user);
    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));

    const body = await bodyOf(writes[0] as Request);

    expect(body.items).toEqual([
      {
        equipmentInspectionItemId: 4001,
        cycleTypeCode: 'DAY',
        cycleInterval: 3,
        cycleBaseDate: null,
        isActive: true,
      },
    ]);
  });

  it('부여 경로의 잠금 토큰을 싣는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderAt({ assignments: [makeAssignment(inspectionItems[0] as never)], writes });
    await openDialog(user);
    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((writes[0] as Request).headers.get('If-Match')).toBe('W/"31"');
  });

  it('부여를 해제하면 그 줄이 빠진 채 나간다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderAt({
      assignments: [
        makeAssignment(inspectionItems[0] as never),
        makeAssignment(inspectionItems[1] as never),
      ],
      writes,
    });
    await openDialog(user);
    await user.click(within(dialog()).getByRole('button', { name: ti.removeLabel('벨트 장력') }));
    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));

    const body = (await bodyOf(writes[0] as Request)).items as {
      equipmentInspectionItemId: number;
    }[];

    expect(body.map((item) => item.equipmentInspectionItemId)).toEqual([4002]);
  });

  it('새로 더한 줄은 주기가 비어 있어 저장을 막는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderAt({ assignments: [], writes });
    await openDialog(user);
    await user.click(within(dialog()).getByRole('combobox', { name: ti.addLabel }));
    await user.click(await screen.findByRole('option', { name: /INS-01/ }));
    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));

    expect(await within(dialog()).findAllByText(ti.validation.required)).toHaveLength(2);
    expect(writes).toHaveLength(0);
  });

  it('주기를 채우면 새 줄이 나간다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderAt({ assignments: [], writes });
    await openDialog(user);
    await user.click(within(dialog()).getByRole('combobox', { name: ti.addLabel }));
    await user.click(await screen.findByRole('option', { name: /INS-01/ }));

    await user.click(within(dialog()).getByRole('combobox', { name: /주기 단위/ }));
    await user.click(await screen.findByRole('option', { name: '주' }));
    await user.type(within(dialog()).getByRole('textbox', { name: /주기 간격/ }), '2');
    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));

    const body = await bodyOf(writes[0] as Request);

    expect(body.items).toEqual([
      {
        equipmentInspectionItemId: 4001,
        cycleTypeCode: 'WEEK',
        cycleInterval: 2,
        cycleBaseDate: null,
        isActive: true,
      },
    ]);
  });
});

describe('W-05-12 점검 항목 — 설비의 부여', () => {
  const renderEquipmentTab = (options: Options = {}) =>
    renderWithProviders(
      <SessionProvider>
        <EquipmentMasterScreen />
      </SessionProvider>,
      { session: null, route: '/?grp=101&view=equipment', fetch: createStubFetch(routes(options)) },
    );

  const openEquipmentDialog = async (
    user: ReturnType<typeof userEvent.setup>,
    options: Options = {},
  ): Promise<void> => {
    renderEquipmentTab(options);
    await user.click(await screen.findByRole('button', { name: 'EQ-01' }));
    await user.click(await detailTab().findByRole('button', { name: ti.editAction }));
  };

  const detailTab = () => within(screen.getByRole('tabpanel', { name: ti.equipmentPaneTitle }));

  it('그룹에서 온 항목을 설비의 초안에 담지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    await openEquipmentDialog(user, {
      writes,
      equipmentAssignments: {
        assigned: [],
        effective: [makeAssignment(inspectionItems[0] as never)],
        resolvedFromLevelCode: 'EQUIPMENT_GROUP',
        resolvedFromGroupId: 101,
      },
    });

    await within(dialog()).findByText(ti.resolution.group('GRP-A · GRP-A 그룹'));

    expect(within(dialog()).queryByText(/벨트 장력/)).not.toBeInTheDocument();

    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect((await bodyOf(writes[0] as Request)).items).toEqual([]);
  });

  it('설비 부여 경로의 잠금 토큰을 싣는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    await openEquipmentDialog(user, {
      writes,
      equipmentAssignments: {
        assigned: [makeAssignment(inspectionItems[0] as never)],
        effective: [makeAssignment(inspectionItems[0] as never)],
        resolvedFromLevelCode: 'EQUIPMENT',
      },
    });

    await within(dialog()).findByText(ti.resolution.equipment);
    await user.click(within(dialog()).getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((writes[0] as Request).headers.get('If-Match')).toBe('W/"55"');
  });
});
