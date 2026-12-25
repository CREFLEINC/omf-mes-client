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
  departmentsResponse,
  equipmentTypeCodeValues,
  makeCodeValue,
  statusCodeValues,
  equipmentDetail,
  equipmentItems,
  equipmentsResponse,
  makeEquipment,
  groupById,
  groupDetail,
  groupItems,
  groupsResponse,
  lockedCode,
  makeGroup,
  pageOf,
  plantsResponse,
  processesResponse,
} from './fixtures';
import { EquipmentMasterScreen } from './screen';
import type { EquipmentGroup } from './types';

const t = messages.equipmentMaster;

const isPath = (request: Request, pathname: string): boolean =>
  new URL(request.url).pathname === pathname;

const isUnder = (request: Request, prefix: string): boolean =>
  new URL(request.url).pathname.startsWith(prefix);

const idOf = (request: Request): number => Number(new URL(request.url).pathname.split('/').at(-1));

interface RenderOptions {
  route?: string;
  respondGroups?: (request: Request) => Response;
  respondPlants?: () => Response;
  respondDetail?: (request: Request) => Response;
  respondWrite?: (request: Request) => Response;
  respondDeactivate?: (request: Request) => Response;
  respondEquipments?: (request: Request) => Response;
  respondProcesses?: () => Response;
  respondEquipmentDetail?: (request: Request) => Response;
  respondEquipmentWrite?: (request: Request) => Response;
  respondEquipmentDeactivate?: (request: Request) => Response;
  respondCodeValues?: () => Response;
  respondDispose?: (request: Request) => Response;
  extraRoutes?: StubRoute[];
}

const renderScreen = (options: RenderOptions = {}) => {
  const sent: URL[] = [];
  const equipmentSent: URL[] = [];
  const codeValueSent: URL[] = [];
  const writes: Request[] = [];

  let deactivated = false;

  const defaultDetail = (request: Request): Response => {
    const found = groupById(idOf(request));
    if (found === undefined) return jsonResponse({ message: '없는 그룹' }, { status: 404 });

    return jsonResponse(groupDetail(deactivated ? { ...found, isActive: false } : found), {
      headers: { ETag: '7' },
    });
  };

  const defaultEquipmentDetail = (request: Request): Response => {
    const found = equipmentItems.find((item) => item.equipmentId === idOf(request));
    return found === undefined
      ? jsonResponse({ message: '없는 설비' }, { status: 404 })
      : jsonResponse(equipmentDetail(found), { headers: { ETag: '9' } });
  };

  const defaultWrite = (request: Request): Response =>
    jsonResponse(makeGroup(901, 'GRP-NEW'), { status: request.method === 'POST' ? 201 : 200 });

  const view = renderWithProviders(
    <SessionProvider>
      <EquipmentMasterScreen />
    </SessionProvider>,
    {
      session: null,
      route: options.route ?? '/',
      fetch: createStubFetch([
        ...(options.extraRoutes ?? []),
        {
          match: (request) => request.method === 'GET' && isPath(request, '/mdm/equipment-groups'),
          respond: (request) => {
            sent.push(new URL(request.url));
            return (options.respondGroups ?? (() => jsonResponse(groupsResponse())))(request);
          },
        },
        {
          match: (request) => request.method === 'POST' && isPath(request, '/mdm/equipment-groups'),
          respond: (request) => {
            writes.push(request.clone());
            return (options.respondWrite ?? defaultWrite)(request);
          },
        },
        {
          match: (request) =>
            request.method === 'GET' && isUnder(request, '/mdm/equipment-groups/'),
          respond: (request) => (options.respondDetail ?? defaultDetail)(request),
        },
        {
          match: (request) =>
            request.method === 'PUT' && isUnder(request, '/mdm/equipment-groups/'),
          respond: (request) => {
            writes.push(request.clone());
            return (options.respondWrite ?? defaultWrite)(request);
          },
        },
        {
          match: (request) =>
            request.method === 'POST' &&
            isUnder(request, '/mdm/equipment-groups/') &&
            new URL(request.url).pathname.endsWith(':deactivate'),
          respond: (request) => {
            writes.push(request.clone());
            deactivated = true;
            return (
              options.respondDeactivate ??
              (() => jsonResponse(makeGroup(101, 'GRP-A', { isActive: false })))
            )(request);
          },
        },
        {
          match: (request) => request.method === 'GET' && isPath(request, '/mdm/equipments'),
          respond: (request) => {
            equipmentSent.push(new URL(request.url));
            return (options.respondEquipments ?? (() => jsonResponse(equipmentsResponse())))(
              request,
            );
          },
        },
        {
          match: (request) => request.method === 'POST' && isPath(request, '/mdm/equipments'),
          respond: (request) => {
            writes.push(request.clone());
            return (
              options.respondEquipmentWrite ??
              (() => jsonResponse(makeEquipment(2009, 'EQ-NEW'), { status: 201 }))
            )(request);
          },
        },
        {
          match: (request) => request.method === 'GET' && isUnder(request, '/mdm/equipments/'),
          respond: (request) => (options.respondEquipmentDetail ?? defaultEquipmentDetail)(request),
        },
        {
          match: (request) =>
            request.method === 'POST' && new URL(request.url).pathname.endsWith(':dispose'),
          respond: (request) => {
            writes.push(request.clone());
            return (
              options.respondDispose ??
              (() => jsonResponse(makeEquipment(2001, 'EQ-01', { statusCode: 'DISPOSED' })))
            )(request);
          },
        },
        {
          match: (request) =>
            request.method === 'POST' &&
            new URL(request.url).pathname.startsWith('/mdm/equipments/') &&
            new URL(request.url).pathname.endsWith(':deactivate'),
          respond: (request) => {
            writes.push(request.clone());
            return (
              options.respondEquipmentDeactivate ??
              (() => jsonResponse(makeEquipment(2001, 'EQ-01', { isActive: false })))
            )(request);
          },
        },
        {
          match: (request) => request.method === 'PUT' && isUnder(request, '/mdm/equipments/'),
          respond: (request) => {
            writes.push(request.clone());
            return (
              options.respondEquipmentWrite ?? (() => jsonResponse(makeEquipment(2001, 'EQ-01')))
            )(request);
          },
        },
        {
          match: (request) => isPath(request, '/mdm/plants'),
          respond: () => (options.respondPlants ?? (() => jsonResponse(plantsResponse())))(),
        },
        {
          match: (request) => isPath(request, '/mdm/code-values'),
          respond: (request) => {
            const url = new URL(request.url);

            codeValueSent.push(url);

            if (options.respondCodeValues !== undefined) return options.respondCodeValues();

            return jsonResponse(
              codeValuesResponse(
                url.searchParams.get('codeGroupCode') === 'EQUIPMENT_TYPE'
                  ? equipmentTypeCodeValues
                  : statusCodeValues,
              ),
            );
          },
        },
        {
          match: (request) => isPath(request, '/mdm/processes'),
          respond: () => (options.respondProcesses ?? (() => jsonResponse(processesResponse())))(),
        },
        {
          match: (request) => isPath(request, '/mdm/departments'),
          respond: () => jsonResponse(departmentsResponse()),
        },
      ]),
    },
  );

  return { ...view, sent, equipmentSent, codeValueSent, writes };
};

const lastWriteBody = async (writes: Request[]): Promise<Record<string, unknown>> => {
  const last = writes.at(-1);
  if (last === undefined) throw new Error('쓰기 요청이 한 번도 나가지 않았습니다.');
  return (await last.json()) as Record<string, unknown>;
};

const lastQuery = (sent: URL[]): URLSearchParams => {
  const last = sent.at(-1);
  if (last === undefined) throw new Error('목록 조회가 한 번도 나가지 않았습니다.');
  return last.searchParams;
};

describe('EquipmentMasterScreen', () => {
  it('주소의 조건을 그대로 서버로 보낸다', async () => {
    const { sent } = renderScreen({ route: '/?q=GRP&plant=12&inactive=1' });

    await screen.findByRole('button', { name: 'GRP-A' });

    const query = lastQuery(sent);
    expect(query.get('q')).toBe('GRP');
    expect(query.get('plantId')).toBe('12');
    expect(query.get('includeInactive')).toBe('true');
  });

  it('조건이 없으면 빈 값을 실어 보내지 않는다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });

    const query = lastQuery(sent);
    expect(query.has('q')).toBe(false);
    expect(query.has('plantId')).toBe(false);
    expect(query.get('includeInactive')).toBe('false');
  });

  it('읽을 수 없는 공장 조건은 조건이 없는 것으로 다룬다', async () => {
    const { sent } = renderScreen({ route: '/?plant=abc' });

    await screen.findByRole('button', { name: 'GRP-A' });

    expect(lastQuery(sent).has('plantId')).toBe(false);
  });

  it.each(['0', '-5'])('공장 조건이 %s 이면 조건이 없는 것으로 다룬다', async (value) => {
    const { sent } = renderScreen({ route: `/?plant=${value}` });

    await screen.findByRole('button', { name: 'GRP-A' });

    expect(lastQuery(sent).has('plantId')).toBe(false);
  });

  it('하위만 보는 조건(parentGroupId)은 보내지 않는다', async () => {
    const { sent } = renderScreen({ route: '/?q=GRP' });

    await screen.findByRole('button', { name: 'GRP-A' });

    expect(lastQuery(sent).has('parentGroupId')).toBe(false);
  });

  it('조회를 누르면 조건이 주소에 실리고 다시 조회한다', async () => {
    const user = userEvent.setup();
    const { sent } = renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });
    await user.type(screen.getByLabelText(t.filters.searchLabel), 'GRP-A');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(lastQuery(sent).get('q')).toBe('GRP-A');
    });
  });

  it('그룹 탭에서 조회를 눌러도 켜 둔 체크칸이 유지된다', async () => {
    const user = userEvent.setup();
    const { sent } = renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });
    await user.click(
      screen.getAllByRole('checkbox', { name: messages.common.includeInactive })[0] as HTMLElement,
    );

    await waitFor(() => {
      expect(lastQuery(sent).get('includeInactive')).toBe('true');
    });

    await user.type(screen.getByLabelText(t.filters.searchLabel), 'GRP-A');
    await user.click(
      screen.getAllByRole('button', { name: messages.common.search })[0] as HTMLElement,
    );

    await waitFor(() => {
      expect(lastQuery(sent).get('q')).toBe('GRP-A');
    });
    expect(lastQuery(sent).get('includeInactive')).toBe('true');
  });

  it('목록이 한 쪽을 넘으면 쪽 이동으로 다음 쪽을 부른다', async () => {
    const user = userEvent.setup();
    const { sent } = renderScreen({
      respondGroups: () => jsonResponse({ items: groupItems, page: pageOf(groupItems, 120) }),
    });

    await screen.findByRole('button', { name: 'GRP-A' });
    expect(lastQuery(sent).get('page')).toBe('1');
    expect(lastQuery(sent).get('size')).toBe('100');

    await user.click(screen.getByRole('button', { name: messages.screenPatterns.pageNav.next }));

    await waitFor(() => {
      expect(lastQuery(sent).get('page')).toBe('2');
    });
  });
});

const form = (mode: 'create' | 'edit' = 'edit') =>
  within(
    screen.getByRole('region', { name: mode === 'create' ? t.form.createTitle : t.form.editTitle }),
  );

const createDialog = () => within(screen.getByRole('dialog', { name: t.form.createTitle }));

const openGroup = async (user: ReturnType<typeof userEvent.setup>, code = 'GRP-A') => {
  await user.click(await screen.findByRole('button', { name: code }));
  await screen.findByRole('region', { name: t.form.editTitle });
  return form().getByRole('textbox', { name: new RegExp(t.fields.groupName) });
};

describe('EquipmentMasterScreen — 그룹 등록·수정', () => {
  it('수정 저장이 PUT 으로 나가고 상세의 잠금 토큰을 함께 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen();

    const nameInput = await openGroup(user);
    await user.clear(nameInput);
    await user.type(nameInput, '프레스 구역');
    await user.click(form().getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const request = writes[0] as Request;
    expect(request.method).toBe('PUT');
    expect(new URL(request.url).pathname).toBe('/mdm/equipment-groups/101');
    expect(request.headers.get('If-Match')).toBe('7');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
    await expect(lastWriteBody(writes)).resolves.toMatchObject({ groupName: '프레스 구역' });
  });

  it('담당 부서를 고르면 수정 본문에 departmentId 가 실린다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen();

    await openGroup(user);
    await user.click(form().getByRole('combobox', { name: t.fields.department }));
    const option = await screen.findByRole('option', { name: 'D-PRD1 · 생산1팀' });
    expect(screen.queryByRole('option', { name: /D-OLD/ })).toBeNull();
    await user.click(option);
    await user.click(form().getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    await expect(lastWriteBody(writes)).resolves.toMatchObject({ departmentId: 7 });
  });

  it('담당 부서를 지정 없음으로 바꾸면 해제(null)를 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({
      respondDetail: (request) =>
        jsonResponse(
          groupDetail({
            ...(groupById(idOf(request)) as EquipmentGroup),
            departmentId: 7,
            departmentName: '생산1팀',
          } as EquipmentGroup),
          { headers: { ETag: '7' } },
        ),
    });

    await openGroup(user);
    await user.click(form().getByRole('combobox', { name: t.fields.department }));
    await user.click(await screen.findByRole('option', { name: t.form.departmentNone }));
    await user.click(form().getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    await expect(lastWriteBody(writes)).resolves.toMatchObject({ departmentId: null });
  });

  it('코드가 잠기면 입력을 잠그고 사유를 보이며 본문에 코드를 싣지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({
      respondDetail: (request) => {
        const found = groupById(idOf(request)) as EquipmentGroup;
        return jsonResponse(groupDetail(found, { editability: lockedCode }), {
          headers: { ETag: '7' },
        });
      },
    });

    const nameInput = await openGroup(user);

    expect(form().getByRole('textbox', { name: new RegExp(t.fields.groupCode) })).toBeDisabled();
    expect(form().queryByText('변경 불가')).toBeNull();
    expect(
      form().getByRole('textbox', { name: new RegExp(t.fields.groupCode) }),
    ).toHaveAccessibleDescription(messages.editability.referenced(3));

    await user.clear(nameInput);
    await user.type(nameInput, '프레스 구역');
    await user.click(form().getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    const body = await lastWriteBody(writes);
    expect('groupCode' in body).toBe(false);
  });

  it('화면에서 잡히는 오류는 서버로 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen();

    const nameInput = await openGroup(user);
    await user.clear(nameInput);
    await user.click(form().getByRole('button', { name: messages.common.save }));

    expect(
      await form().findByText(messages.equipmentMaster.validation.required),
    ).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('등록 저장은 POST 로 나가고 성공하면 등록한 그룹의 상세로 옮긴다', async () => {
    const user = userEvent.setup();
    const created = makeGroup(901, 'GRP-NEW');
    const { writes } = renderScreen({
      respondDetail: (request) => {
        const id = idOf(request);
        const found = id === 901 ? created : groupById(id);
        return found === undefined
          ? jsonResponse({ message: '없는 그룹' }, { status: 404 })
          : jsonResponse(groupDetail(found), { headers: { ETag: '7' } });
      },
    });

    await screen.findByRole('button', { name: 'GRP-A' });
    await user.click(screen.getAllByRole('button', { name: '생산라인' })[0] as HTMLElement);

    await screen.findByRole('region', { name: t.form.createTitle });
    await user.type(
      form('create').getByRole('textbox', { name: new RegExp(t.fields.groupCode) }),
      'GRP-NEW',
    );
    await user.type(
      form('create').getByRole('textbox', { name: new RegExp(t.fields.groupName) }),
      '새 구역',
    );
    await user.click(form('create').getByRole('combobox', { name: t.fields.groupType }));
    await user.click(await screen.findByRole('option', { name: t.groupTypes.LINE }));
    await user.click(form('create').getByRole('combobox', { name: t.fields.plant }));
    await user.click(await screen.findByRole('option', { name: /제1공장/ }));
    await user.click(createDialog().getByRole('button', { name: t.actions.register }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const request = writes[0] as Request;
    expect(request.method).toBe('POST');
    expect(request.headers.get('If-Match')).toBeNull();
    await expect(lastWriteBody(writes)).resolves.toMatchObject({
      groupCode: 'GRP-NEW',
      groupName: '새 구역',
      plantId: 11,
    });

    expect(await screen.findByRole('region', { name: t.form.editTitle })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: t.form.createTitle })).toBeNull();
    expect(await screen.findByText(messages.common.created)).toBeInTheDocument();
  });

  it('등록 팝업 [취소]는 입력이 없으면 바로 닫고 고르던 그룹으로 돌아간다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen();

    await openGroup(user);
    await user.click(screen.getAllByRole('button', { name: '생산라인' })[0] as HTMLElement);
    await user.click(createDialog().getByRole('button', { name: messages.common.cancel }));

    expect(screen.queryByRole('dialog', { name: messages.common.unsavedLeave.title })).toBeNull();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.form.createTitle })).toBeNull();
    });
    await waitFor(() => {
      expect(form().getByRole('textbox', { name: new RegExp(t.fields.groupCode) })).toHaveValue(
        'GRP-A',
      );
    });
    expect(writes).toHaveLength(0);
  });

  it('등록 팝업 [취소]는 입력이 있으면 「입력한 내용을 버릴까요?」를 먼저 묻는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });
    await user.click(screen.getAllByRole('button', { name: '생산라인' })[0] as HTMLElement);
    const codeInput = form('create').getByRole('textbox', {
      name: new RegExp(t.fields.groupCode),
    });
    await user.type(codeInput, 'GRP-NEW');
    await user.click(createDialog().getByRole('button', { name: messages.common.cancel }));

    expect(
      await screen.findByRole('dialog', { name: messages.common.unsavedLeave.title }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages.common.unsavedLeave.keep }));
    expect(codeInput).toHaveValue('GRP-NEW');

    await user.click(createDialog().getByRole('button', { name: messages.common.cancel }));
    await user.click(
      await screen.findByRole('button', { name: messages.common.unsavedLeave.confirm }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.form.createTitle })).toBeNull();
    });
    expect(writes).toHaveLength(0);
  });
});

describe('EquipmentMasterScreen — 상위 그룹 선택지와 순환', () => {
  const openParentOptions = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'GRP-A' }));
    await screen.findByRole('region', { name: t.form.editTitle });
    await user.click(form().getByRole('combobox', { name: t.fields.parentGroup }));
    return screen.findAllByRole('option');
  };

  it('순환이 되는 상위가 폼에 남아 있으면 저장을 막고 사유를 낸다', async () => {
    const user = userEvent.setup();
    const selfParent = makeGroup(101, 'GRP-A', { parentGroupId: 101 });
    const { writes } = renderScreen({
      respondDetail: () => jsonResponse(groupDetail(selfParent), { headers: { ETag: '7' } }),
    });

    const nameInput = await openGroup(user);

    await user.clear(nameInput);
    await user.type(nameInput, '프레스 구역');
    await user.click(form().getByRole('button', { name: messages.common.save }));

    expect(
      await form().findByText(messages.equipmentMaster.validation.parentCycle),
    ).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });
});

describe('EquipmentMasterScreen — 그룹 사용 중지', () => {
  const deactivateT = messages.equipmentMaster.deactivate;

  it('확인하면 사용 중지 경로로 나가고 상세의 잠금 토큰을 함께 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen();

    await openGroup(user);
    await user.click(screen.getByRole('button', { name: messages.common.deactivate }));
    await user.click(
      within(await screen.findByRole('dialog', { name: deactivateT.title })).getByRole('button', {
        name: deactivateT.confirm,
      }),
    );

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const request = writes[0] as Request;
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe('/mdm/equipment-groups/101:deactivate');
    expect(request.headers.get('If-Match')).toBe('7');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
  });
});

describe('EquipmentMasterScreen — 설비 목록 탭', () => {
  const openEquipmentTab = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('tab', { name: t.views.equipment }));
    return screen.findByRole('region', { name: t.views.equipment });
  };

  const openMore = async (
    pane: ReturnType<typeof within>,
    user: ReturnType<typeof userEvent.setup>,
  ) => {
    if (pane.queryByRole('button', { name: messages.common.filterMore.open }) === null) return;
    await user.click(pane.getByRole('button', { name: messages.common.filterMore.open }));
  };

  it('생산라인을 고르지 않으면 생산라인 조건 없이 조회한다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen();

    await openEquipmentTab(user);

    expect(equipmentSent.at(-1)?.searchParams.has('productionLineId')).toBe(false);
  });

  it('주소의 생산라인 조건을 소속 생산라인 조건으로 보낸다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen({ route: '/?eqline=101' });

    await openEquipmentTab(user);

    expect(equipmentSent.at(-1)?.searchParams.get('productionLineId')).toBe('101');
  });

  it('주소의 설비 조건을 그대로 서버로 보낸다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen({
      route: '/?eq=EQ&eqtype=PRESS&calib=1&eqinactive=1',
    });

    await openEquipmentTab(user);

    const query = (equipmentSent.at(-1) as URL).searchParams;
    expect(query.get('q')).toBe('EQ');
    expect(query.get('equipmentTypeCode')).toBe('PRESS');
    expect(query.has('calibrationRequired')).toBe(false);
    expect(query.get('includeInactive')).toBe('true');
  });

  it('조건이 없으면 빈 값을 실어 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen();

    await openEquipmentTab(user);

    const query = (equipmentSent.at(-1) as URL).searchParams;
    expect(query.has('q')).toBe(false);
    expect(query.get('equipmentTypeCode')).toBe('INJECTION_MOLDING,PRESS,WATER_HEATER');
    expect(query.has('calibrationRequired')).toBe(false);
    expect(query.get('includeInactive')).toBe('false');
  });

  it('그룹에 값이 늘면 늘어난 값도 함께 나간다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen({
      respondCodeValues: () =>
        jsonResponse(
          codeValuesResponse([...equipmentTypeCodeValues, makeCodeValue('LATHE', '선반')]),
        ),
    });

    await openEquipmentTab(user);

    await waitFor(() => {
      expect((equipmentSent.at(-1) as URL).searchParams.get('equipmentTypeCode')).toContain(
        'LATHE',
      );
    });
  });

  it('고른 유형만 조건으로 나간다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen();

    const pane = within(await openEquipmentTab(user));

    await user.click(pane.getByRole('combobox', { name: t.fields.equipmentType }));
    await user.click(await screen.findByRole('option', { name: '프레스' }));
    await user.click(pane.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect((equipmentSent.at(-1) as URL).searchParams.get('equipmentTypeCode')).toBe('PRESS');
    });
  });

  it('설비 조건을 적용하면 주소에 실리고 다시 조회한다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen();

    const pane = within(await openEquipmentTab(user));
    await user.type(pane.getByLabelText(t.equipmentFilters.searchLabel), 'EQ-01');
    await user.click(pane.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect((equipmentSent.at(-1) as URL).searchParams.get('q')).toBe('EQ-01');
    });
  });

  it('설비 탭에서 조회를 눌러도 켜 둔 체크칸이 유지된다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen();

    const pane = within(await openEquipmentTab(user));
    await openMore(pane, user);
    await user.click(pane.getByRole('checkbox', { name: messages.common.includeInactive }));

    await waitFor(() => {
      expect((equipmentSent.at(-1) as URL).searchParams.get('includeInactive')).toBe('true');
    });

    await user.type(pane.getByLabelText(t.equipmentFilters.searchLabel), 'EQ-01');
    await user.click(pane.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect((equipmentSent.at(-1) as URL).searchParams.get('q')).toBe('EQ-01');
    });
    expect((equipmentSent.at(-1) as URL).searchParams.get('includeInactive')).toBe('true');
    expect(pane.getByRole('checkbox', { name: messages.common.includeInactive })).toBeChecked();
  });

  it('접힌 체크칸의 칩을 거둬도 적용된 검색어와 유형은 칸에 남는다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen();

    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('combobox', { name: t.fields.equipmentType }));
    await user.click(await screen.findByRole('option', { name: '프레스' }));
    await user.type(pane.getByLabelText(t.equipmentFilters.searchLabel), 'EQ-01');
    await user.click(pane.getByRole('button', { name: messages.common.search }));
    await openMore(pane, user);
    await user.click(pane.getByRole('checkbox', { name: messages.common.includeInactive }));
    await user.click(pane.getByRole('button', { name: messages.common.filterMore.close }));

    expect(pane.getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(1);
    await user.click(
      pane.getByRole('button', { name: t.equipmentFilters.chipRemoveIncludeInactive }),
    );

    await waitFor(() => {
      expect((equipmentSent.at(-1) as URL).searchParams.get('includeInactive')).toBe('false');
    });
    expect(pane.getByLabelText(t.equipmentFilters.searchLabel)).toHaveValue('EQ-01');
    expect(pane.getByRole('combobox', { name: t.fields.equipmentType })).toHaveTextContent(
      '프레스',
    );
  });

  it('설비 목록이 한 쪽을 넘으면 쪽 이동으로 다음 쪽을 부른다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen({
      respondEquipments: () =>
        jsonResponse({ items: equipmentItems, page: pageOf(equipmentItems, 300) }),
    });

    const pane = within(await openEquipmentTab(user));
    await pane.findByRole('button', { name: 'EQ-01' });
    expect((equipmentSent.at(-1) as URL).searchParams.get('size')).toBe('100');

    await user.click(pane.getByRole('button', { name: messages.screenPatterns.pageNav.next }));

    await waitFor(() => {
      expect((equipmentSent.at(-1) as URL).searchParams.get('page')).toBe('2');
    });
  });
});

describe('EquipmentMasterScreen — 설비 등록·수정', () => {
  const equipmentForm = (mode: 'create' | 'edit' = 'edit') =>
    within(
      screen.getByRole('dialog', {
        name: mode === 'create' ? t.equipmentForm.createTitle : t.equipmentForm.editTitle,
      }),
    );

  const openEquipmentTab = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('tab', { name: t.views.equipment }));
    return screen.findByRole('region', { name: t.views.equipment });
  };

  const openEquipment = async (user: ReturnType<typeof userEvent.setup>, code = 'EQ-01') => {
    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: code }));
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    await screen.findByRole('dialog', { name: t.equipmentForm.editTitle });
  };

  it('주기 단위 값 목록을 그룹 이름으로 부른다', async () => {
    const user = userEvent.setup();
    const { codeValueSent } = renderScreen();

    await openEquipment(user);

    const groups = codeValueSent.map((url) => url.searchParams.get('codeGroupCode'));
    expect(groups).toContain('CYCLE_TYPE');
    expect(groups).toContain('EQUIPMENT_STATUS');
    expect(codeValueSent.some((url) => url.searchParams.has('codeGroupId'))).toBe(false);
  });

  it('수정 저장이 PUT 으로 나가고 상세의 잠금 토큰을 함께 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen();

    await openEquipment(user);
    const nameInput = equipmentForm().getByRole('textbox', {
      name: new RegExp(t.fields.equipmentName),
    });
    await user.clear(nameInput);
    await user.type(nameInput, '프레스 1호기');
    await user.click(equipmentForm().getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const request = writes[0] as Request;
    expect(request.method).toBe('PUT');
    expect(new URL(request.url).pathname).toBe('/mdm/equipments/2001');
    expect(request.headers.get('If-Match')).toBe('9');
    await expect(lastWriteBody(writes)).resolves.toMatchObject({ equipmentName: '프레스 1호기' });
  });

  it('되돌려 보낼 값을 목록이 아니라 상세에서 뜬다', async () => {
    const user = userEvent.setup();
    const staleRow = makeEquipment(2001, 'EQ-01', {
      calibrationCycleTypeCode: 'DAY',
      calibrationCycleInterval: 1,
      precisionValue: 0.5,
    });
    const freshDetail = makeEquipment(2001, 'EQ-01', {
      calibrationCycleTypeCode: 'MONTH',
      calibrationCycleInterval: 12,
      precisionValue: 0.01,
    });
    const { writes } = renderScreen({
      respondEquipments: () => jsonResponse(equipmentsResponse([staleRow])),
      respondEquipmentDetail: () =>
        jsonResponse(equipmentDetail(freshDetail), { headers: { ETag: '9' } }),
    });

    await openEquipment(user);
    const nameInput = equipmentForm().getByRole('textbox', {
      name: new RegExp(t.fields.equipmentName),
    });
    await user.clear(nameInput);
    await user.type(nameInput, '프레스 1호기');
    await user.click(equipmentForm().getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    await expect(lastWriteBody(writes)).resolves.toMatchObject({
      calibrationCycleTypeCode: 'MONTH',
      calibrationCycleInterval: 12,
      precisionValue: 0.01,
    });
  });

  it('계측기 마스터가 정한 값을 지우지 않고 그대로 되돌려 보낸다', async () => {
    const user = userEvent.setup();
    const carried = makeEquipment(2001, 'EQ-01', {
      calibrationCycleTypeCode: 'MONTH',
      calibrationCycleInterval: 12,
      precisionValue: 0.01,
      precisionUomId: 31,
    });
    const { writes } = renderScreen({
      respondEquipments: () => jsonResponse({ items: [carried], page: pageOf([carried]) }),
      respondEquipmentDetail: () =>
        jsonResponse(equipmentDetail(carried), { headers: { ETag: '9' } }),
    });

    await openEquipment(user);
    const nameInput = equipmentForm().getByRole('textbox', {
      name: new RegExp(t.fields.equipmentName),
    });
    await user.clear(nameInput);
    await user.type(nameInput, '프레스 1호기');
    await user.click(equipmentForm().getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    await expect(lastWriteBody(writes)).resolves.toMatchObject({
      calibrationCycleTypeCode: 'MONTH',
      calibrationCycleInterval: 12,
      precisionValue: 0.01,
      precisionUomId: 31,
    });
  });

  it('등록은 POST 로 나가고 조건에 고른 생산라인과 공장을 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({ route: '/?plant=11&eqline=101' });

    const pane = within(await openEquipmentTab(user));
    await user.click(screen.getAllByRole('button', { name: '설비' })[0] as HTMLElement);
    await screen.findByRole('dialog', { name: t.equipmentForm.createTitle });

    await user.type(
      equipmentForm('create').getByRole('textbox', { name: new RegExp(t.fields.equipmentCode) }),
      'EQ-NEW',
    );
    await user.type(
      equipmentForm('create').getByRole('textbox', { name: new RegExp(t.fields.equipmentName) }),
      '새 설비',
    );
    await user.click(
      equipmentForm('create').getByRole('combobox', { name: t.fields.equipmentType }),
    );
    await user.click(await screen.findByRole('option', { name: '프레스' }));
    await user.click(equipmentForm('create').getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const request = writes[0] as Request;
    expect(request.method).toBe('POST');
    expect(request.headers.get('If-Match')).toBeNull();
    await expect(lastWriteBody(writes)).resolves.toMatchObject({
      equipmentCode: 'EQ-NEW',
      equipmentTypeCode: 'PRESS',
      plantId: 11,
      productionLineId: 101,
    });
  });

  it('등록 폼의 설비유형은 받아 온 코드값에서 고르고, 고르지 않으면 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen();

    const pane = within(await openEquipmentTab(user));
    await user.click(screen.getAllByRole('button', { name: '설비' })[0] as HTMLElement);
    await screen.findByRole('dialog', { name: t.equipmentForm.createTitle });

    expect(equipmentForm('create').queryByText(messages.pendingCode.note)).toBeNull();
    await user.click(
      equipmentForm('create').getByRole('combobox', { name: t.fields.equipmentType }),
    );
    expect(await screen.findAllByRole('option')).toHaveLength(3);
    for (const name of ['사출기', '프레스', '온수기']) {
      expect(screen.getByRole('option', { name })).toBeInTheDocument();
    }
    await user.keyboard('{Escape}');

    await user.type(
      equipmentForm('create').getByRole('textbox', { name: new RegExp(t.fields.equipmentCode) }),
      'EQ-NEW',
    );
    await user.type(
      equipmentForm('create').getByRole('textbox', { name: new RegExp(t.fields.equipmentName) }),
      '새 설비',
    );
    await user.click(equipmentForm('create').getByRole('button', { name: messages.common.save }));

    expect(
      await equipmentForm('create').findByText(messages.equipmentMaster.validation.required),
    ).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('화면에서 잡히는 오류는 서버로 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen();

    await openEquipment(user);
    const nameInput = equipmentForm().getByRole('textbox', {
      name: new RegExp(t.fields.equipmentName),
    });
    await user.clear(nameInput);
    await user.click(equipmentForm().getByRole('button', { name: messages.common.save }));

    expect(
      await equipmentForm().findByText(messages.equipmentMaster.validation.required),
    ).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });
});

describe('EquipmentMasterScreen — 설비 사용 중지·폐기', () => {
  const deactivateT = messages.equipmentMaster.deactivate;

  const openEquipmentTab = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('tab', { name: t.views.equipment }));
    return screen.findByRole('region', { name: t.views.equipment });
  };

  const openDeactivate = async (user: ReturnType<typeof userEvent.setup>) => {
    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    const form = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));
    await user.click(await form.findByRole('button', { name: messages.common.deactivate }));
  };

  const confirmDeactivate = async (user: ReturnType<typeof userEvent.setup>) => {
    const dialog = await screen.findByRole('dialog', { name: deactivateT.equipmentTitle });
    await user.click(within(dialog).getByRole('button', { name: deactivateT.confirm }));
  };

  it('확인이 설비 상세의 잠금 토큰을 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen({
      respondEquipments: () => jsonResponse(equipmentsResponse([equipmentItems[0]!])),
    });

    await openDeactivate(user);
    await confirmDeactivate(user);

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const request = writes[0] as Request;
    expect(new URL(request.url).pathname).toBe('/mdm/equipments/2001:deactivate');
    expect(request.headers.get('If-Match')).toBe('9');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('자산 상태 값 목록을 그룹 이름으로 부른다', async () => {
    const user = userEvent.setup();
    const { codeValueSent } = renderScreen();

    await openEquipmentTab(user);

    expect(codeValueSent.map((url) => url.searchParams.get('codeGroupCode'))).toContain(
      'EQUIPMENT_STATUS',
    );
    expect(codeValueSent.some((url) => url.searchParams.has('codeGroupId'))).toBe(false);
  });

  const disposeT = messages.equipmentMaster.dispose;

  it('확인하면 폐기 경로로 나가고 상세의 잠금 토큰을 함께 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen();

    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    const form = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));
    await user.click(await form.findByRole('button', { name: t.actions.disposeEquipment }));
    await user.click(
      within(await screen.findByRole('dialog', { name: disposeT.title })).getByRole('button', {
        name: disposeT.confirm,
      }),
    );

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const request = writes[0] as Request;
    expect(new URL(request.url).pathname).toBe('/mdm/equipments/2001:dispose');
    expect(request.headers.get('If-Match')).toBe('9');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('목록이 기본으로 운용 중인 설비만 부른다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen();

    await openEquipmentTab(user);

    expect((equipmentSent.at(-1) as URL).searchParams.get('statusCode')).toBe('IN_SERVICE');
  });

  it('「폐기 포함」을 켜면 상태 조건을 아예 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen({ route: '/?disposed=1' });

    await openEquipmentTab(user);

    expect((equipmentSent.at(-1) as URL).searchParams.has('statusCode')).toBe(false);
  });
});

describe('EquipmentMasterScreen — 생산라인에 설비 담기', () => {
  const elsewhere = makeEquipment(2003, 'EQ-03', { productionLineId: 102 });
  const loose = makeEquipment(2004, 'EQ-04', { productionLineId: null });

  const renderLine = () =>
    renderScreen({
      route: '/?grp=101&tab=equipment',
      respondEquipments: (request) => {
        const line = new URL(request.url).searchParams.get('productionLineId');
        return jsonResponse(
          equipmentsResponse(
            line === '101' ? equipmentItems : [...equipmentItems, elsewhere, loose],
          ),
        );
      },
      respondEquipmentDetail: (request) => {
        const id = Number(new URL(request.url).pathname.split('/').at(-1));
        const found = [...equipmentItems, elsewhere, loose].find((item) => item.equipmentId === id);
        return found === undefined
          ? jsonResponse({ message: '없는 설비' }, { status: 404 })
          : jsonResponse(equipmentDetail(found), { headers: { ETag: `"${String(id)}"` } });
      },
    });

  const pickDialog = () => within(screen.getByRole('dialog', { name: /설비 선택/ }));

  it('생산라인 상세의 설비 탭에 그 생산라인의 설비가 보인다', async () => {
    const { equipmentSent } = renderLine();

    const pane = within(await screen.findByRole('region', { name: t.tabs.equipment }));
    expect(await pane.findByRole('button', { name: 'EQ-01' })).toBeInTheDocument();
    expect(equipmentSent.at(-1)?.searchParams.get('productionLineId')).toBe('101');
    expect(pane.queryByRole('button', { name: t.actions.addEquipment })).toBeNull();
  });

  it('고른 설비를 등록하면 소속만 이 생산라인으로 바꿔 한 대씩 저장한다', async () => {
    const user = userEvent.setup();
    const { writes } = renderLine();

    await user.click(await screen.findByRole('button', { name: t.lineEquipment.pickAction }));
    await pickDialog().findByText('EQ-03');
    const rows = pickDialog().getAllByRole('checkbox');
    await user.click(rows[1] as HTMLElement);
    await user.click(rows[2] as HTMLElement);
    await user.click(pickDialog().getByRole('button', { name: t.lineEquipment.register }));

    expect(await screen.findByText(t.lineEquipment.done(2))).toBeInTheDocument();
    expect(writes).toHaveLength(2);
    const first = writes[0] as Request;
    expect(first.method).toBe('PUT');
    expect(first.headers.get('If-Match')).toBe('"2003"');
    const body = (await first.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ equipmentName: 'EQ-03 설비', productionLineId: 101 });
    expect(body).not.toHaveProperty('equipmentCode');
    expect(screen.queryByRole('dialog', { name: /설비 선택/ })).toBeNull();
  });
});
