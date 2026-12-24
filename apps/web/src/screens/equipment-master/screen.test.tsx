import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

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
import type { Equipment as EquipmentType, EquipmentGroup } from './types';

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
  it('설비 그룹 목록을 계층 순서로 그린다', async () => {
    renderScreen();

    expect(await screen.findByRole('button', { name: 'GRP-A' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: t.panes.groupList })).toBeInTheDocument();
    expect(screen.getByText(t.empty.groupNotSelected)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'GRP-A-01' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'GRP-A-02' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'GRP-B' })).toBeInTheDocument();
  });

  it('하위를 가진 그룹은 처음부터 펼쳐져 있다', async () => {
    renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });
    expect(screen.getByRole('button', { name: t.groupTable.collapse })).toBeInTheDocument();
  });

  it('접으면 하위가 사라지고 다시 펼치면 돌아온다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });
    await user.click(screen.getByRole('button', { name: t.groupTable.collapse }));

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'GRP-A-01' })).toBeNull();
    });
    expect(screen.getByRole('button', { name: 'GRP-A' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.groupTable.expand }));

    expect(await screen.findByRole('button', { name: 'GRP-A-01' })).toBeInTheDocument();
  });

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

  it('적용하지 않은 입력도 초기화가 거둔다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });

    const box = screen.getByLabelText(t.filters.searchLabel);
    await user.type(box, 'GRP-A');
    expect(box).toHaveValue('GRP-A');

    await user.click(
      screen.getAllByRole('button', { name: messages.common.reset })[0] as HTMLElement,
    );

    await waitFor(() => {
      expect(box).toHaveValue('');
    });
  });

  it('체크칸을 켜도 치던 검색어가 지워지지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });

    const box = screen.getByLabelText(t.filters.searchLabel);
    await user.type(box, 'GRP-A');
    await user.click(
      screen.getAllByRole('checkbox', { name: messages.common.includeInactive })[0] as HTMLElement,
    );

    await waitFor(() => {
      expect(box).toHaveValue('GRP-A');
    });
  });

  it('적용된 검색어는 체크칸을 켜도 칸에 남는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });

    const box = screen.getByLabelText(t.filters.searchLabel);
    await user.type(box, 'GRP-A');
    await user.click(
      screen.getAllByRole('button', { name: messages.common.search })[0] as HTMLElement,
    );
    await user.click(
      screen.getAllByRole('checkbox', { name: messages.common.includeInactive })[0] as HTMLElement,
    );

    await waitFor(() => {
      expect(box).toHaveValue('GRP-A');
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

  it('그룹을 고르면 주소에 그 그룹이 실린다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.click(await screen.findByRole('button', { name: 'GRP-A-01' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'GRP-A-01' })).toHaveAttribute(
        'aria-current',
        'true',
      );
    });
  });

  it('고른 그룹을 다시 누르면 선택이 풀린다(사용자 지시 2026-11-24)', async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.click(await screen.findByRole('button', { name: 'GRP-A-01' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'GRP-A-01' })).toHaveAttribute(
        'aria-current',
        'true',
      );
    });
    await user.click(screen.getByRole('button', { name: 'GRP-A-01' }));

    expect(await screen.findByText(t.empty.groupNotSelected)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'GRP-A-01' })).not.toHaveAttribute('aria-current');
  });

  it('그룹을 고르기 전에는 우측이 무엇을 기다리는지 밝힌다', async () => {
    renderScreen();

    expect(await screen.findByText(t.empty.groupNotSelected)).toBeInTheDocument();
  });

  it('조회에 실패하면 배너를 내고 빈 상태를 내지 않는다', async () => {
    renderScreen({
      respondGroups: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.groupNoneTitle)).toBeNull();
    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });

  it('권한 없음에는 「다시 시도」를 내지 않는다', async () => {
    renderScreen({
      respondGroups: () => jsonResponse({ message: '권한 없음' }, { status: 403 }),
    });

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).toBeNull();
  });

  it('목록이 한 쪽을 넘으면 쪽 이동으로 다음 쪽을 부른다', async () => {
    const user = userEvent.setup();
    const { sent } = renderScreen({
      respondGroups: () => jsonResponse({ items: groupItems, page: pageOf(groupItems, 120) }),
    });

    await screen.findByRole('button', { name: 'GRP-A' });
    expect(lastQuery(sent).get('page')).toBe('1');
    expect(lastQuery(sent).get('size')).toBe('50');

    await user.click(screen.getByRole('button', { name: messages.screenPatterns.pageNav.next }));

    await waitFor(() => {
      expect(lastQuery(sent).get('page')).toBe('2');
    });
  });

  it('선택 목록 조회가 실패하면 그 사실을 알린다', async () => {
    renderScreen({
      respondPlants: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    expect(await screen.findByText(t.optionsLoadFailed)).toBeInTheDocument();
  });

  it('공장 조회 실패 중인 조건은 내부 번호 대신 실패 상태를 표시한다', async () => {
    renderScreen({
      route: '/?plant=9999',
      respondPlants: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: t.fields.plant })).toHaveTextContent(
        messages.common.reference.failed,
      );
    });
    expect(screen.queryByText('9999')).not.toBeInTheDocument();
  });

  it('선택 목록이 잘리면 그 사실을 알린다', async () => {
    renderScreen({
      respondPlants: () => jsonResponse({ items: [], page: pageOf([], 40) }),
    });

    expect(await screen.findByText(t.optionsTruncated)).toBeInTheDocument();
  });

  it('순환이 든 응답에도 모든 그룹을 한 번씩 그린다', async () => {
    const cycled = [
      makeGroup(201, 'CYC-1', { parentGroupId: 202 }),
      makeGroup(202, 'CYC-2', { parentGroupId: 201 }),
    ];

    renderScreen({ respondGroups: () => jsonResponse({ items: cycled, page: pageOf(cycled) }) });

    expect(await screen.findByRole('button', { name: 'CYC-1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'CYC-2' })).toBeInTheDocument();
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
  it('그룹을 고르면 상세를 조회해 폼에 값을 싣는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openGroup(user);

    expect(form().getByRole('textbox', { name: new RegExp(t.fields.groupCode) })).toHaveValue(
      'GRP-A',
    );
    expect(form().getByRole('textbox', { name: new RegExp(t.fields.groupName) })).toHaveValue(
      'GRP-A 그룹',
    );
  });

  it('상세 조회에 실패하면 폼 대신 배너를 낸다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondDetail: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await user.click(await screen.findByRole('button', { name: 'GRP-A' }));

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.form.editTitle })).toBeNull();
  });

  it('「그룹 추가」를 누르면 빈 폼이 선다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });
    await user.click(screen.getAllByRole('button', { name: '생산라인' })[0] as HTMLElement);

    await screen.findByRole('region', { name: t.form.createTitle });
    expect(
      form('create').getByRole('textbox', { name: new RegExp(t.fields.groupCode) }),
    ).toHaveValue('');
    expect(
      form('create').getByRole('textbox', { name: new RegExp(t.fields.groupName) }),
    ).toHaveValue('');
  });

  it('등록 폼의 공장은 좌측에서 고른 그룹의 공장을 물려받지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openGroup(user);
    await user.click(screen.getAllByRole('button', { name: '생산라인' })[0] as HTMLElement);

    await screen.findByRole('region', { name: t.form.createTitle });
    expect(form('create').getByRole('combobox', { name: t.fields.plant })).not.toHaveTextContent(
      '제1공장',
    );
  });

  it('고친 것이 없으면 저장·취소를 누를 수 없다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openGroup(user);

    expect(form().getByRole('button', { name: messages.common.save })).toBeDisabled();
    expect(form().getByRole('button', { name: messages.common.cancel })).toBeDisabled();
  });

  it('취소는 기준값으로 되돌린다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const nameInput = await openGroup(user);
    await user.clear(nameInput);
    await user.type(nameInput, '고친 이름');
    expect(nameInput).toHaveValue('고친 이름');

    await user.click(form().getByRole('button', { name: messages.common.cancel }));

    expect(nameInput).toHaveValue('GRP-A 그룹');
  });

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

  it('공장은 수정에서 잠기고 사유가 보인다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openGroup(user);

    expect(form().getByRole('combobox', { name: t.fields.plant })).toBeDisabled();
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

  it('「그룹 추가」는 등록 팝업을 열고, 필수 칸이 다 차야 [등록]이 켜진다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });
    await user.click(screen.getAllByRole('button', { name: '생산라인' })[0] as HTMLElement);

    const register = createDialog().getByRole('button', { name: t.actions.register });
    expect(register).toBeDisabled();
    expect(createDialog().queryByRole('button', { name: messages.common.save })).toBeNull();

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
    expect(register).toBeDisabled();

    await user.click(form('create').getByRole('combobox', { name: t.fields.plant }));
    await user.click(await screen.findByRole('option', { name: /제1공장/ }));
    expect(register).toBeEnabled();
  });

  it('라인 기본 입고 위치에서 사용 중지된 위치는 고를 수 없고, 이미 저장된 값만 표시를 붙여 남긴다', async () => {
    const location = (locationId: number, isActive: boolean) => ({
      locationId,
      warehouseId: 70,
      locationCode: `LOC-${String(locationId)}`,
      locationName: `위치 ${String(locationId)}`,
      aliasName: null,
      isActive,
    });
    const user = userEvent.setup();
    renderScreen({
      respondDetail: () =>
        jsonResponse(groupDetail(makeGroup(101, 'GRP-A', { defaultFgLocationId: 702 })), {
          headers: { ETag: '7' },
        }),
      extraRoutes: [
        {
          match: (request) => isPath(request, '/mdm/warehouses'),
          respond: () =>
            jsonResponse({
              items: [
                {
                  warehouseId: 70,
                  plantId: 11,
                  warehouseCode: 'WH70',
                  warehouseName: '합성 창고',
                  warehouseTypeCode: 'PRODUCT',
                  isActive: true,
                },
              ],
              page: { page: 1, size: 200, total: 1 },
            }),
        },
        {
          match: (request) => isPath(request, '/mdm/locations'),
          respond: () =>
            jsonResponse({
              items: [location(701, true), location(702, false), location(703, false)],
              page: { page: 1, size: 200, total: 3 },
            }),
        },
      ],
    });

    await openGroup(user);
    const field = await screen.findByRole('combobox', { name: t.fields.defaultFgLocation });
    await waitFor(() => {
      expect(field).toHaveTextContent(
        `[합성 창고] 위치 702${messages.common.reference.inactiveSuffix}`,
      );
    });

    await user.click(field);
    expect(await screen.findByRole('option', { name: /위치 701/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /위치 703/ })).toBeNull();
  });

  it('등록 팝업을 연 동안과 닫은 뒤에도 목록에서 고른 그룹이 그대로다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openGroup(user);
    await user.click(screen.getAllByRole('button', { name: '생산라인' })[0] as HTMLElement);
    await screen.findByRole('dialog', { name: t.form.createTitle });

    expect(screen.getByRole('button', { name: 'GRP-A', hidden: true })).toHaveAttribute(
      'aria-current',
      'true',
    );

    await user.click(createDialog().getByRole('button', { name: messages.common.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.form.createTitle })).toBeNull();
    });
    expect(screen.getByRole('button', { name: 'GRP-A' })).toHaveAttribute('aria-current', 'true');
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

  it('서버가 칸에 붙여 보낸 오류는 그 칸을 고치면 사라진다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondWrite: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'groupCode',
                code: 'DUPLICATED',
                message: '이미 있는 코드입니다',
              },
            ],
          },
          { status: 400 },
        ),
    });

    const nameInput = await openGroup(user);
    await user.clear(nameInput);
    await user.type(nameInput, '프레스 구역');
    await user.click(form().getByRole('button', { name: messages.common.save }));

    expect(await form().findByText('이미 있는 코드입니다')).toBeInTheDocument();

    await user.type(form().getByRole('textbox', { name: new RegExp(t.fields.groupCode) }), '-2');

    await waitFor(() => {
      expect(form().queryByText('이미 있는 코드입니다')).toBeNull();
    });
  });

  it('고친 것이 있는 채로 다른 그룹을 고르면 먼저 확인한다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const nameInput = await openGroup(user);
    await user.clear(nameInput);
    await user.type(nameInput, '고친 이름');

    await user.click(screen.getByRole('button', { name: 'GRP-B' }));

    expect(
      await screen.findByRole('dialog', { name: messages.common.unsavedLeave.title }),
    ).toBeInTheDocument();
    expect(form().getByRole('textbox', { name: new RegExp(t.fields.groupName) })).toHaveValue(
      '고친 이름',
    );
  });

  it('「계속 편집」을 고르면 옮겨 가지 않고 고친 값이 남는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const nameInput = await openGroup(user);
    await user.clear(nameInput);
    await user.type(nameInput, '고친 이름');
    await user.click(screen.getByRole('button', { name: 'GRP-B' }));
    await user.click(
      await screen.findByRole('button', { name: messages.common.unsavedLeave.keep }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: messages.common.unsavedLeave.title })).toBeNull();
    });
    expect(form().getByRole('textbox', { name: new RegExp(t.fields.groupName) })).toHaveValue(
      '고친 이름',
    );
  });

  it('「변경 버리기」를 고르면 고른 그룹으로 옮겨 간다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const nameInput = await openGroup(user);
    await user.clear(nameInput);
    await user.type(nameInput, '고친 이름');
    await user.click(screen.getByRole('button', { name: 'GRP-B' }));
    await user.click(
      await screen.findByRole('button', { name: messages.common.unsavedLeave.confirm }),
    );

    await waitFor(() => {
      expect(form().getByRole('textbox', { name: new RegExp(t.fields.groupCode) })).toHaveValue(
        'GRP-B',
      );
    });
  });

  it('고친 것이 있는 채로 「그룹 추가」를 눌러도 먼저 확인한다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const nameInput = await openGroup(user);
    await user.clear(nameInput);
    await user.type(nameInput, '고친 이름');
    await user.click(screen.getAllByRole('button', { name: '생산라인' })[0] as HTMLElement);

    expect(
      await screen.findByRole('dialog', { name: messages.common.unsavedLeave.title }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.form.createTitle })).toBeNull();
  });

  it('고친 것이 없으면 확인 없이 바로 옮겨 간다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openGroup(user);
    await user.click(screen.getByRole('button', { name: 'GRP-B' }));

    expect(screen.queryByRole('dialog', { name: messages.common.unsavedLeave.title })).toBeNull();
    await waitFor(() => {
      expect(form().getByRole('textbox', { name: new RegExp(t.fields.groupCode) })).toHaveValue(
        'GRP-B',
      );
    });
  });

  it('저장 충돌에는 다시 불러오기를 낸다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondWrite: () =>
        jsonResponse(
          { conflictCause: 'user', message: '다른 사용자가 먼저 고쳤습니다' },
          { status: 409 },
        ),
    });

    const nameInput = await openGroup(user);
    await user.clear(nameInput);
    await user.type(nameInput, '프레스 구역');
    await user.click(form().getByRole('button', { name: messages.common.save }));

    expect(await form().findByText(messages.conflict.user)).toBeInTheDocument();
    expect(
      form().getByRole('button', { name: messages.conflict.reloadAction }),
    ).toBeInTheDocument();
  });
});

describe('EquipmentMasterScreen — 상위 그룹 선택지와 순환', () => {
  const openParentOptions = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'GRP-A' }));
    await screen.findByRole('region', { name: t.form.editTitle });
    await user.click(form().getByRole('combobox', { name: t.fields.parentGroup }));
    return screen.findAllByRole('option');
  };

  it('상위 그룹 선택지에서 자기 자신과 후손을 뺀다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const labels = (await openParentOptions(user)).map((node) => node.textContent);

    expect(labels.some((label) => label?.includes('GRP-A ·'))).toBe(false);
    expect(labels.some((label) => label?.includes('GRP-A-01'))).toBe(false);
    expect(labels.some((label) => label?.includes('GRP-A-02'))).toBe(false);
  });

  it('고를 수 없는 값이 있다는 사실을 밝힌다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.click(await screen.findByRole('button', { name: 'GRP-A' }));

    await screen.findByRole('region', { name: t.form.editTitle });
    expect(
      form().getByRole('button', { name: t.actionReasons.parentExcludesSelfAndDescendants }),
    ).toBeInTheDocument();
  });

  it('최상위로 두는 선택지가 첫 줄에 있다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const labels = (await openParentOptions(user)).map((node) => node.textContent);

    expect(labels[0]).toContain(t.form.parentNone);
  });

  it('자기 자신이 상위로 매여 있으면 이름과 순환 표식을 함께 보인다', async () => {
    const user = userEvent.setup();
    const selfParent = makeGroup(101, 'GRP-A', { parentGroupId: 101 });

    renderScreen({
      respondGroups: () => jsonResponse({ items: [selfParent], page: pageOf([selfParent]) }),
      respondDetail: () => jsonResponse(groupDetail(selfParent), { headers: { ETag: '7' } }),
    });

    const labels = (await openParentOptions(user)).map((node) => node.textContent);

    expect(labels.some((label) => label?.trim() === '101')).toBe(false);
    expect(
      labels.some(
        (label) => label?.includes('GRP-A') && label.includes(t.values.parentCycleSuffix.trim()),
      ),
    ).toBe(true);
  });

  it('이름을 풀지 못한 상위는 내부 번호 대신 미확인 상태를 밝힌다', async () => {
    const user = userEvent.setup();
    const orphanParent = makeGroup(101, 'GRP-A', { parentGroupId: 777 });

    renderScreen({
      respondGroups: () => jsonResponse({ items: [orphanParent], page: pageOf([orphanParent]) }),
      respondDetail: () => jsonResponse(groupDetail(orphanParent), { headers: { ETag: '7' } }),
    });

    const labels = (await openParentOptions(user)).map((node) => node.textContent);

    expect(labels.some((label) => label?.includes(messages.common.reference.unknown))).toBe(true);
    expect(labels.some((label) => label?.includes('777'))).toBe(false);
  });

  it('상위 그룹 선택지는 좌측 검색으로 좁혀지지 않는다', async () => {
    const user = userEvent.setup();
    const sibling = makeGroup(150, 'ZZZ-OTHER', { plantId: 11 });

    renderScreen({
      route: '/?q=GRP-A',
      respondGroups: (request) => {
        const hasKeyword = new URL(request.url).searchParams.has('q');
        const items = hasKeyword
          ? groupItems.filter((item) => item.groupCode.startsWith('GRP-A'))
          : [...groupItems, sibling];
        return jsonResponse({ items, page: pageOf(items) });
      },
    });

    const labels = (await openParentOptions(user)).map((node) => node.textContent);

    expect(labels.some((label) => label?.includes('ZZZ-OTHER'))).toBe(true);
  });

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

  it('사용 중지를 누르면 대상과 소속 설비 건수를 함께 보이고 먼저 확인한다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondDetail: (request) => {
        const found = groupById(idOf(request)) as EquipmentGroup;
        return jsonResponse(groupDetail(found, { memberEquipmentCount: 12 }), {
          headers: { ETag: '7' },
        });
      },
    });

    await openGroup(user);
    await user.click(form().getByRole('button', { name: messages.common.deactivate }));

    const dialog = within(await screen.findByRole('dialog', { name: deactivateT.title }));
    expect(dialog.getByText('GRP-A 그룹')).toBeInTheDocument();
    expect(dialog.getByText('GRP-A')).toBeInTheDocument();
    expect(dialog.getByText(deactivateT.question)).toBeInTheDocument();
    expect(dialog.getByText(deactivateT.members(12))).toBeInTheDocument();
  });

  it('확인하면 사용 중지 경로로 나가고 상세의 잠금 토큰을 함께 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen();

    await openGroup(user);
    await user.click(form().getByRole('button', { name: messages.common.deactivate }));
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

  it('성공하면 확인 창이 닫힌다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openGroup(user);
    await user.click(form().getByRole('button', { name: messages.common.deactivate }));
    await user.click(
      within(await screen.findByRole('dialog', { name: deactivateT.title })).getByRole('button', {
        name: deactivateT.confirm,
      }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: deactivateT.title })).toBeNull();
    });
  });

  it('업무 규칙에 막히면 창을 닫지 않고 창 안에 이유를 낸다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondDeactivate: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'screen',
                code: 'HAS_REFERENCE',
                message: '소속 설비가 있어 중지할 수 없습니다',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await openGroup(user);
    await user.click(form().getByRole('button', { name: messages.common.deactivate }));
    await user.click(
      within(await screen.findByRole('dialog', { name: deactivateT.title })).getByRole('button', {
        name: deactivateT.confirm,
      }),
    );

    const dialog = within(await screen.findByRole('dialog', { name: deactivateT.title }));
    expect(await dialog.findByText('소속 설비가 있어 중지할 수 없습니다')).toBeInTheDocument();
  });

  it('창을 닫았다 다시 열면 지난 회차의 실패 표시가 남지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondDeactivate: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'screen',
                code: 'HAS_REFERENCE',
                message: '소속 설비가 있어 중지할 수 없습니다',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await openGroup(user);
    await user.click(form().getByRole('button', { name: messages.common.deactivate }));
    await user.click(
      within(await screen.findByRole('dialog', { name: deactivateT.title })).getByRole('button', {
        name: deactivateT.confirm,
      }),
    );
    await screen.findByText('소속 설비가 있어 중지할 수 없습니다');

    await user.click(
      within(screen.getByRole('dialog', { name: deactivateT.title })).getByRole('button', {
        name: messages.common.cancel,
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: deactivateT.title })).toBeNull();
    });

    await user.click(form().getByRole('button', { name: messages.common.deactivate }));

    const reopened = within(await screen.findByRole('dialog', { name: deactivateT.title }));
    expect(reopened.queryByText('소속 설비가 있어 중지할 수 없습니다')).toBeNull();
  });

  it('서버가 칸에 붙여 보낸 오류도 창 안 배너에 낸다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondDeactivate: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'groupCode',
                code: 'HAS_REFERENCE',
                message: '참조가 있어 중지할 수 없습니다',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await openGroup(user);
    await user.click(form().getByRole('button', { name: messages.common.deactivate }));
    await user.click(
      within(await screen.findByRole('dialog', { name: deactivateT.title })).getByRole('button', {
        name: deactivateT.confirm,
      }),
    );

    const dialog = within(await screen.findByRole('dialog', { name: deactivateT.title }));
    expect(await dialog.findByText('참조가 있어 중지할 수 없습니다')).toBeInTheDocument();
  });

  it('저장하지 않은 변경이 있으면 사용 중지를 누를 수 없고 사유가 보인다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const nameInput = await openGroup(user);
    await user.clear(nameInput);
    await user.type(nameInput, '고친 이름');

    expect(form().getByRole('button', { name: messages.common.deactivate })).toBeDisabled();
    expect(form().getByText(t.actionReasons.deactivateNeedsCleanForm)).toBeInTheDocument();
  });

  it('취소로 되돌리면 사용 중지가 다시 열린다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const nameInput = await openGroup(user);
    await user.clear(nameInput);
    await user.type(nameInput, '고친 이름');
    await user.click(form().getByRole('button', { name: messages.common.cancel }));

    expect(form().getByRole('button', { name: messages.common.deactivate })).toBeEnabled();
    expect(form().queryByText(t.actionReasons.deactivateNeedsCleanForm)).toBeNull();
  });

  it('사용 중지가 끝나면 다시 조회해 사용 중지 단추가 사라진다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openGroup(user);
    await user.click(form().getByRole('button', { name: messages.common.deactivate }));
    await user.click(
      within(await screen.findByRole('dialog', { name: deactivateT.title })).getByRole('button', {
        name: deactivateT.confirm,
      }),
    );

    await waitFor(
      () => {
        expect(form().queryByRole('button', { name: messages.common.deactivate })).toBeNull();
      },
      { timeout: 3000 },
    );
    expect(form().queryByText(messages.common.usage.inactive)).toBeNull();
  });

  it('이미 중지된 그룹에는 사용 중지 버튼을 두지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondDetail: (request) => {
        const found = groupById(idOf(request)) as EquipmentGroup;
        return jsonResponse(groupDetail({ ...found, isActive: false }), {
          headers: { ETag: '7' },
        });
      },
    });

    await openGroup(user);

    expect(form().queryByRole('button', { name: messages.common.deactivate })).toBeNull();
  });
});

describe('EquipmentMasterScreen — 나가는 중인 쓰기', () => {
  it('저장이 나가는 중에 옮겨 가도 그 저장의 결과가 사라지지 않는다', async () => {
    const user = userEvent.setup();

    let releaseWrite: () => void = () => undefined;
    const writeHeld = new Promise<void>((resolve) => {
      releaseWrite = () => {
        resolve();
      };
    });

    const fetchStub = async (request: Request): Promise<Response> => {
      const url = new URL(request.url);

      if (request.method === 'PUT' && url.pathname.startsWith('/mdm/equipment-groups/')) {
        await writeHeld;
        return jsonResponse(makeGroup(101, 'GRP-A'));
      }
      if (request.method === 'GET' && url.pathname === '/mdm/plants') {
        return jsonResponse(plantsResponse());
      }
      if (request.method === 'GET' && url.pathname === '/mdm/equipment-groups') {
        return jsonResponse(groupsResponse());
      }
      if (request.method === 'GET' && url.pathname.startsWith('/mdm/equipment-groups/')) {
        const found = groupById(Number(url.pathname.split('/').at(-1)));
        return found === undefined
          ? jsonResponse({ message: '없는 그룹' }, { status: 404 })
          : jsonResponse(groupDetail(found), { headers: { ETag: '7' } });
      }

      throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
    };

    renderWithProviders(
      <SessionProvider>
        <EquipmentMasterScreen />
      </SessionProvider>,
      { session: null, route: '/', fetch: fetchStub },
    );

    const nameInput = await openGroup(user);
    await user.clear(nameInput);
    await user.type(nameInput, '프레스 구역');
    await user.click(form().getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(form().getByRole('button', { name: messages.common.save })).toBeDisabled();
    });
    await user.click(screen.getByRole('button', { name: 'GRP-B' }));
    await user.click(
      await screen.findByRole('button', { name: messages.common.unsavedLeave.confirm }),
    );

    releaseWrite();

    expect(await screen.findByText(messages.common.saved)).toBeInTheDocument();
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

  it('그룹을 고른 뒤 설비 탭에서 그 그룹의 설비를 본다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));

    expect(pane.getByText('EQ-01')).toBeInTheDocument();
    expect(pane.getByText('EQ-02')).toBeInTheDocument();
  });

  it('점검 항목 탭에 다녀와도 설비 탭에 적어 둔 검색어가 남는다', async () => {
    const user = userEvent.setup();
    renderScreen();
    const pane = within(await openEquipmentTab(user));
    await user.type(pane.getByLabelText(t.equipmentFilters.searchLabel), 'EQ-0');

    await user.click(screen.getByRole('tab', { name: t.inspectionItem.tabLabel }));
    await user.click(screen.getByRole('tab', { name: t.views.equipment }));

    const back = within(await screen.findByRole('region', { name: t.views.equipment }));
    expect(back.getByLabelText(t.equipmentFilters.searchLabel)).toHaveValue('EQ-0');
  });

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

  it('설비 탭을 열기 전에는 설비를 조회하지 않는다', async () => {
    const { equipmentSent } = renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });

    expect(equipmentSent).toHaveLength(0);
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

  it('유형 목록을 받기 전에는 설비를 조회하지 않는다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen({
      respondCodeValues: () => jsonResponse({ errors: [] }, { status: 500 }),
    });

    await openEquipmentTab(user);
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: messages.common.retry }).length).toBeGreaterThan(
        0,
      );
    });

    expect(equipmentSent).toHaveLength(0);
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

  it('설비 탭에서도 적용하지 않은 입력을 초기화가 거둔다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));
    const box = pane.getByLabelText(t.equipmentFilters.searchLabel);
    await user.type(box, 'EQ-01');
    expect(box).toHaveValue('EQ-01');

    await user.click(pane.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(box).toHaveValue('');
    });
  });

  it('설비 탭에서 체크칸을 켜도 치던 검색어가 지워지지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));
    const box = pane.getByLabelText(t.equipmentFilters.searchLabel);
    await user.type(box, 'EQ-01');
    await openMore(pane, user);
    await user.click(pane.getByRole('checkbox', { name: messages.common.includeInactive }));

    await waitFor(() => {
      expect(box).toHaveValue('EQ-01');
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

  it('설비 탭에서 적용된 검색어는 체크칸을 켜도 칸에 남는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));
    const box = pane.getByLabelText(t.equipmentFilters.searchLabel);
    await user.type(box, 'EQ-01');
    await user.click(pane.getByRole('button', { name: messages.common.search }));
    await openMore(pane, user);
    await user.click(pane.getByRole('checkbox', { name: messages.common.includeInactive }));

    await waitFor(() => {
      expect(box).toHaveValue('EQ-01');
    });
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
    expect((equipmentSent.at(-1) as URL).searchParams.get('size')).toBe('50');

    await user.click(pane.getByRole('button', { name: messages.screenPatterns.pageNav.next }));

    await waitFor(() => {
      expect((equipmentSent.at(-1) as URL).searchParams.get('page')).toBe('2');
    });
  });

  it('설비 조회에 실패하면 배너를 내고 빈 상태를 내지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondEquipments: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    const pane = within(await openEquipmentTab(user));

    expect(await pane.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(pane.queryByText(t.empty.equipmentNoneTitle)).toBeNull();
  });

  it('화면 탭과 생산라인 상세 탭이 나뉘어 선다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.click(await screen.findByRole('button', { name: 'GRP-A' }));
    await screen.findByRole('tab', { name: t.tabs.group });

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      t.views.assets,
      t.views.equipment,
      t.itemLines.tabLabel,
      t.inspectionItem.tabLabel,
      t.tabs.group,
      t.tabs.equipment,
      t.tabs.items,
      t.tabs.inspection,
    ]);
  });

  it('주소가 설비 탭을 가리키면 생산라인을 고르지 않아도 그 탭이 열린 채로 뜬다', async () => {
    renderScreen({ route: '/?view=equipment' });

    const pane = within(await screen.findByRole('region', { name: t.views.equipment }));
    expect(await pane.findByText('EQ-01')).toBeInTheDocument();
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

  it('설비 줄을 고르면 상세 격자 표가 선다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));
    expect(pane.getByText(t.empty.equipmentNotSelected)).toBeInTheDocument();
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));

    const facts = within(await pane.findByLabelText(t.panes.equipmentFacts));
    expect(facts.getByText('EQ-01 설비')).toBeInTheDocument();
    expect(pane.getByRole('tab', { name: t.inspection.equipmentPaneTitle })).toBeInTheDocument();
  });

  it('설비 코드를 누르면 그 설비의 폼이 뜬다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openEquipment(user);

    expect(
      equipmentForm().getByRole('textbox', { name: new RegExp(t.fields.equipmentCode) }),
    ).toHaveValue('EQ-01');
    expect(
      equipmentForm().getByRole('textbox', { name: new RegExp(t.fields.equipmentName) }),
    ).toHaveValue('EQ-01 설비');
  });

  it('설비 위치를 상세 응답의 재료로 그린다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openEquipment(user);

    expect(equipmentForm().getByText('제1공장 > GRP-A 그룹 > EQ-01 설비')).toBeInTheDocument();
  });

  it('소속 그룹이 없으면 빈칸이 아니라 그 사실을 밝힌다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondEquipmentDetail: () =>
        jsonResponse(
          equipmentDetail(makeEquipment(2001, 'EQ-01', { productionLineId: null }), {
            hierarchy: {
              plantName: '제1공장',
              groupNames: [],
              equipmentName: 'EQ-01 설비',
              groupAssigned: false,
            },
          }),
          { headers: { ETag: '9' } },
        ),
    });

    await openEquipment(user);

    expect(equipmentForm().getByText(t.values.noGroupAssigned)).toBeInTheDocument();
    expect(equipmentForm().getByText('제1공장 > EQ-01 설비')).toBeInTheDocument();
  });

  it('주기 단위 값 목록을 그룹 이름으로 부른다', async () => {
    const user = userEvent.setup();
    const { codeValueSent } = renderScreen();

    await openEquipment(user);

    const groups = codeValueSent.map((url) => url.searchParams.get('codeGroupCode'));
    expect(groups).toContain('CYCLE_TYPE');
    expect(groups).toContain('EQUIPMENT_STATUS');
    expect(codeValueSent.some((url) => url.searchParams.has('codeGroupId'))).toBe(false);
  });

  it('운용 상태를 값으로만 보이고 사유는 라벨 옆 ⓘ 로 내고 검교정 칸은 두지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openEquipment(user);

    expect(
      equipmentForm().getByRole('button', { name: t.actionReasons.statusNotEditableHere }),
    ).toBeInTheDocument();
    expect(
      equipmentForm().queryByRole('switch', { name: t.fields.calibrationRequired }),
    ).toBeNull();
    expect(equipmentForm().queryByText(t.fields.lastCalibrationDate)).toBeNull();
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

  it('등록 폼에는 계층 텍스트를 그리지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));
    await user.click(screen.getAllByRole('button', { name: '설비' })[0] as HTMLElement);
    await screen.findByRole('dialog', { name: t.equipmentForm.createTitle });

    expect(equipmentForm('create').queryByText(t.fields.hierarchy)).toBeNull();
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

  it('코드가 잠기면 입력을 잠그고 사유를 보인다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondEquipmentDetail: () =>
        jsonResponse(equipmentDetail(makeEquipment(2001, 'EQ-01'), { editability: lockedCode }), {
          headers: { ETag: '9' },
        }),
    });

    await openEquipment(user);

    expect(
      equipmentForm().getByRole('textbox', { name: new RegExp(t.fields.equipmentCode) }),
    ).toBeDisabled();
    expect(equipmentForm().queryByText('변경 불가')).toBeNull();
    expect(
      equipmentForm().getByRole('textbox', { name: new RegExp(t.fields.equipmentCode) }),
    ).toHaveAccessibleDescription(messages.editability.referenced(3));
  });

  it('상세를 받지 못하면 상세 자리에 그 사실을 내고 수정 창을 열 길을 두지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondEquipmentDetail: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));

    expect(await pane.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(pane.queryByRole('button', { name: t.detail.edit })).toBeNull();
  });

  it('등록 폼의 코드는 잠기지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));
    await user.click(screen.getAllByRole('button', { name: '설비' })[0] as HTMLElement);
    await screen.findByRole('dialog', { name: t.equipmentForm.createTitle });

    expect(
      equipmentForm('create').getByRole('textbox', { name: new RegExp(t.fields.equipmentCode) }),
    ).toBeEnabled();
    expect(equipmentForm('create').queryByText(t.actionReasons.codeLockUnknown)).toBeNull();
  });

  it('저장이 끝나면 창이 닫힌다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openEquipment(user);
    const nameInput = equipmentForm().getByRole('textbox', {
      name: new RegExp(t.fields.equipmentName),
    });
    await user.clear(nameInput);
    await user.type(nameInput, '프레스 1호기');
    await user.click(equipmentForm().getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.equipmentForm.editTitle })).toBeNull();
    });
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

  it('수정 창에서 중지할 수 있고 무엇이 달라지는지 먼저 밝힌다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondEquipments: () => jsonResponse(equipmentsResponse([equipmentItems[0]!])),
    });

    await openDeactivate(user);

    const dialog = within(await screen.findByRole('dialog', { name: deactivateT.equipmentTitle }));
    expect(dialog.getByText('EQ-01 설비')).toBeInTheDocument();
    expect(dialog.getByText('EQ-01')).toBeInTheDocument();
    expect(dialog.getByText(deactivateT.equipmentQuestion)).toBeInTheDocument();
    expect(dialog.getByText(deactivateT.equipmentImpact)).toBeInTheDocument();
    expect(dialog.getByText(deactivateT.notReversibleHere)).toBeInTheDocument();
  });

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

  it('성공하면 확인 창이 닫힌다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondEquipments: () => jsonResponse(equipmentsResponse([equipmentItems[0]!])),
    });

    await openDeactivate(user);
    await confirmDeactivate(user);

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: deactivateT.equipmentTitle })).toBeNull();
    });
  });

  it('업무 규칙에 막히면 창을 닫지 않고 이유를 낸다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondEquipments: () => jsonResponse(equipmentsResponse([equipmentItems[0]!])),
      respondEquipmentDeactivate: () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'IN_USE', message: '진행 중인 작업이 있습니다' }] },
          { status: 400 },
        ),
    });

    await openDeactivate(user);
    await confirmDeactivate(user);

    const dialog = within(await screen.findByRole('dialog', { name: deactivateT.equipmentTitle }));
    expect(await dialog.findByText('진행 중인 작업이 있습니다')).toBeInTheDocument();
  });

  it('상세가 도착하기 전에는 수명주기 액션이 서지 않는다', async () => {
    const user = userEvent.setup();

    let releaseDetail: () => void = () => undefined;
    const detailHeld = new Promise<void>((resolve) => {
      releaseDetail = () => {
        resolve();
      };
    });

    const fetchStub = async (request: Request): Promise<Response> => {
      const url = new URL(request.url);
      const only = [equipmentItems[0] as EquipmentType];

      if (url.pathname === '/mdm/plants') return jsonResponse(plantsResponse());
      if (url.pathname === '/mdm/processes') return jsonResponse(processesResponse());
      if (url.pathname === '/mdm/equipment-groups') return jsonResponse(groupsResponse());
      if (url.pathname.startsWith('/mdm/equipment-groups/')) {
        return jsonResponse(groupDetail(groupById(idOf(request)) as EquipmentGroup), {
          headers: { ETag: '7' },
        });
      }
      if (url.pathname === '/mdm/code-values') {
        return jsonResponse(
          codeValuesResponse(
            url.searchParams.get('codeGroupCode') === 'EQUIPMENT_TYPE'
              ? equipmentTypeCodeValues
              : statusCodeValues,
          ),
        );
      }
      if (url.pathname === '/mdm/equipments') return jsonResponse(equipmentsResponse(only));
      if (url.pathname.startsWith('/mdm/equipments/')) {
        await detailHeld;
        return jsonResponse(equipmentDetail(only[0] as EquipmentType), { headers: { ETag: '9' } });
      }

      throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
    };

    renderWithProviders(
      <SessionProvider>
        <EquipmentMasterScreen />
      </SessionProvider>,
      { session: null, route: '/', fetch: fetchStub },
    );

    await user.click(await screen.findByRole('tab', { name: t.views.equipment }));
    const pane = within(await screen.findByRole('region', { name: t.views.equipment }));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));

    expect(
      await pane.findByRole('status', { name: t.loading.equipmentDetail }),
    ).toBeInTheDocument();
    expect(pane.queryByRole('button', { name: t.detail.edit })).toBeNull();

    releaseDetail();

    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    const form = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));
    expect(
      await form.findByRole('button', { name: messages.common.deactivate }),
    ).toBeInTheDocument();
  });

  it('서버가 칸에 붙여 보낸 오류도 창 안 배너에 낸다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondEquipments: () => jsonResponse(equipmentsResponse([equipmentItems[0]!])),
      respondEquipmentDeactivate: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'equipmentCode',
                code: 'IN_USE',
                message: '진행 중인 작업이 있습니다',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await openDeactivate(user);
    await confirmDeactivate(user);

    const dialog = within(await screen.findByRole('dialog', { name: deactivateT.equipmentTitle }));
    expect(await dialog.findByText('진행 중인 작업이 있습니다')).toBeInTheDocument();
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

  it('상태를 코드가 아니라 이름으로 보인다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));

    expect(await pane.findByText('운용')).toBeInTheDocument();
    expect(pane.queryByText('IN_SERVICE')).toBeNull();
  });

  it('값 목록을 못 받으면 상태를 코드 그대로 보인다', async () => {
    const user = userEvent.setup();
    renderScreen({ respondCodeValues: () => jsonResponse(codeValuesResponse([])) });

    const pane = within(await openEquipmentTab(user));

    expect(await pane.findByText('IN_SERVICE')).toBeInTheDocument();
    expect(pane.queryByText('알 수 없음')).toBeNull();
  });

  it('값 목록을 받으면 폐기를 쓸 수 있다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    const dialog = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));

    expect(await dialog.findByRole('button', { name: t.actions.disposeEquipment })).toBeEnabled();
  });

  it('값 목록을 못 받으면 폐기를 잠근다', async () => {
    const user = userEvent.setup();
    renderScreen({ respondCodeValues: () => jsonResponse(codeValuesResponse([])) });

    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    const dialog = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));

    const dispose = dialog.getByRole('button', { name: t.actions.disposeEquipment });
    expect(dispose).toBeDisabled();
    expect(dialog.queryByText('등록된 자산 상태가 없어 폐기할 수 없습니다.')).toBeNull();
  });

  it('이미 폐기된 설비에는 폐기 버튼을 두지 않는다', async () => {
    const user = userEvent.setup();
    const disposed = makeEquipment(2001, 'EQ-01', { statusCode: 'DISPOSED' });
    renderScreen({
      respondEquipments: () => jsonResponse(equipmentsResponse([disposed])),
      respondEquipmentDetail: () =>
        jsonResponse(equipmentDetail(disposed), { headers: { ETag: '9' } }),
    });

    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    const dialog = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));

    await waitFor(() => {
      expect(dialog.queryByRole('button', { name: t.actions.disposeEquipment })).toBeNull();
    });
  });

  it('이미 폐기된 설비의 수정 창은 저장을 잠그고 이유를 단다', async () => {
    const user = userEvent.setup();
    const disposed = makeEquipment(2001, 'EQ-01', { statusCode: 'DISPOSED' });
    renderScreen({
      respondEquipments: () => jsonResponse(equipmentsResponse([disposed])),
      respondEquipmentDetail: () =>
        jsonResponse(equipmentDetail(disposed), { headers: { ETag: '9' } }),
    });

    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    const dialog = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));

    const save = await dialog.findByRole('button', { name: messages.common.save });
    await waitFor(() => expect(save).toBeDisabled());
    expect(save.closest('span')).toHaveAttribute('title', t.dispose.lockedReason);
  });

  const disposeT = messages.equipmentMaster.dispose;

  it('폐기 확인이 사용 중지와 다른 문장을 낸다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    const form = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));
    await user.click(await form.findByRole('button', { name: t.actions.disposeEquipment }));

    const dialog = within(await screen.findByRole('dialog', { name: disposeT.title }));
    expect(dialog.getByText(disposeT.impact)).toBeInTheDocument();
    expect(dialog.getByText(disposeT.notReversible)).toBeInTheDocument();
    expect(dialog.queryByText(deactivateT.notReversibleHere)).toBeNull();
  });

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

  it('폐기가 끝나면 확인 창과 폼 창이 함께 닫힌다', async () => {
    const user = userEvent.setup();
    renderScreen();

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
      expect(screen.queryByRole('dialog', { name: disposeT.title })).toBeNull();
    });
    expect(screen.queryByRole('dialog', { name: t.equipmentForm.editTitle })).toBeNull();
  });

  it('폐기가 저장 충돌에 막히면 다시 불러올 길을 낸다', async () => {
    const user = userEvent.setup();
    renderScreen({
      respondDispose: () =>
        jsonResponse(
          { conflictCause: 'user', message: '다른 사용자가 먼저 고쳤습니다' },
          { status: 409 },
        ),
    });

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

    const dialog = within(await screen.findByRole('dialog', { name: disposeT.title }));
    expect(await dialog.findByText(messages.conflict.user)).toBeInTheDocument();
    expect(
      dialog.getByRole('button', { name: messages.conflict.reloadAction }),
    ).toBeInTheDocument();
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

  it('등록 폼에는 폐기 버튼을 두지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));
    await user.click(screen.getAllByRole('button', { name: '설비' })[0] as HTMLElement);
    const dialog = within(await screen.findByRole('dialog', { name: t.equipmentForm.createTitle }));

    expect(dialog.queryByRole('button', { name: t.actions.disposeEquipment })).toBeNull();
  });
});

describe('EquipmentMasterScreen — 목록 접기(#350)', () => {
  afterEach(() => {
    window.localStorage.removeItem('omf-mes:equipment-master:split:collapsed');
  });

  it('접으면 「목록 N건」 탭이 서고, 펼쳐도 고른 그룹 · 적던 값 · 검색어가 그대로다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const name = await openGroup(user);
    await user.type(name, ' 수정');
    await user.type(screen.getByLabelText(t.filters.searchLabel), 'GRP');
    const split = document.querySelector('.board-frame-split')!;

    await user.click(
      screen.getAllByRole('button', { name: messages.common.inspectionHub.listCollapse })[0]!,
    );
    expect(split).toHaveAttribute('data-left-collapsed', 'true');
    const tab = split.querySelector<HTMLElement>('.po-board-list-tab');
    expect(tab).toHaveTextContent('목록4건');

    await user.click(tab!);
    expect(split).not.toHaveAttribute('data-left-collapsed');
    expect(screen.getByRole('button', { name: 'GRP-A' })).toHaveAttribute('aria-current', 'true');
    expect(form().getByRole('textbox', { name: new RegExp(t.fields.groupName) })).toHaveValue(
      'GRP-A 그룹 수정',
    );
    expect(screen.getByLabelText(t.filters.searchLabel)).toHaveValue('GRP');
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

  it('설비 선택 창은 이 생산라인에 없는 설비만 후보로 보인다', async () => {
    const user = userEvent.setup();
    renderLine();

    await user.click(await screen.findByRole('button', { name: t.lineEquipment.pickAction }));

    expect(await pickDialog().findByText('EQ-03')).toBeInTheDocument();
    expect(pickDialog().getByText('EQ-04')).toBeInTheDocument();
    expect(pickDialog().queryByText('EQ-01')).toBeNull();
    expect(pickDialog().getByText(t.equipmentForm.groupNone)).toBeInTheDocument();
    expect(pickDialog().getByRole('button', { name: t.lineEquipment.register })).toBeDisabled();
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

  it('저장이 막히면 창을 닫지 않고 어디서 멈췄는지 밝힌다', async () => {
    const user = userEvent.setup();
    renderScreen({
      route: '/?grp=101&tab=equipment',
      respondEquipments: () => jsonResponse(equipmentsResponse([elsewhere])),
      respondEquipmentDetail: () =>
        jsonResponse(equipmentDetail(elsewhere), { headers: { ETag: '"1"' } }),
      respondEquipmentWrite: () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '잠겼습니다.' }] },
          { status: 400 },
        ),
    });

    await user.click(await screen.findByRole('button', { name: t.lineEquipment.pickAction }));
    await pickDialog().findByText('EQ-03');
    await user.click(pickDialog().getAllByRole('checkbox')[1] as HTMLElement);
    await user.click(pickDialog().getByRole('button', { name: t.lineEquipment.register }));

    expect(await pickDialog().findByText(t.lineEquipment.stopped(0, 'EQ-03'))).toBeInTheDocument();
  });
});

describe('EquipmentMasterScreen — 설비 쓰기 뒤 그룹 캐시(#388)', () => {
  const deactivateT = messages.equipmentMaster.deactivate;
  const GROUP_DETAIL_KEY = ['equipment-groups', 'detail', 101];

  const deactivateFrom = async (
    user: ReturnType<typeof userEvent.setup>,
    region: HTMLElement,
  ): Promise<void> => {
    await user.click(await within(region).findByRole('button', { name: 'EQ-01' }));
    if (region.classList.contains('equipment-master-view')) {
      await user.click(await within(region).findByRole('button', { name: t.detail.edit }));
    }
    const dialog = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));
    await user.click(await dialog.findByRole('button', { name: messages.common.deactivate }));
    const confirm = await screen.findByRole('dialog', { name: deactivateT.equipmentTitle });
    await user.click(within(confirm).getByRole('button', { name: deactivateT.confirm }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: deactivateT.equipmentTitle })).toBeNull();
    });
  };

  it('설비를 사용 중지하면 그룹 상세(소속 설비 수)도 무효화한다', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderScreen({
      respondEquipments: () => jsonResponse(equipmentsResponse([equipmentItems[0]!])),
    });
    queryClient.setQueryData(GROUP_DETAIL_KEY, groupDetail(groupById(101)!));

    await user.click(await screen.findByRole('tab', { name: t.views.equipment }));
    await deactivateFrom(user, await screen.findByRole('region', { name: t.views.equipment }));

    expect(queryClient.getQueryState(GROUP_DETAIL_KEY)?.isInvalidated).toBe(true);
  });

  it('그룹 폼을 고치는 중이면 그룹 상세를 낡음 표시만 해 입력이 남고, 편집을 되돌리면 다시 받는다', async () => {
    const user = userEvent.setup();
    let memberEquipmentCount = 1;
    let detailCalls = 0;
    const { queryClient } = renderScreen({
      respondEquipments: () => jsonResponse(equipmentsResponse([equipmentItems[0]!])),
      respondDetail: () => {
        detailCalls += 1;
        return jsonResponse(groupDetail(groupById(101)!, { memberEquipmentCount }), {
          headers: { ETag: '7' },
        });
      },
      respondEquipmentDeactivate: () => {
        memberEquipmentCount = 0;
        return jsonResponse(equipmentItems[0]!);
      },
    });

    const nameInput = await openGroup(user);
    const originalName = (nameInput as HTMLInputElement).value;
    await user.clear(nameInput);
    await user.type(nameInput, '고치는 중');

    const detailTabs = (): HTMLElement =>
      screen.getAllByRole('tablist', { name: t.title }).at(-1) as HTMLElement;
    await user.click(within(detailTabs()).getByRole('tab', { name: t.tabs.equipment }));
    await deactivateFrom(user, await screen.findByRole('region', { name: t.tabs.equipment }));

    const callsWhileEditing = detailCalls;
    expect(queryClient.getQueryState(GROUP_DETAIL_KEY)?.isInvalidated).toBe(true);
    await user.click(within(detailTabs()).getByRole('tab', { name: t.tabs.group }));
    const groupName = form().getByRole('textbox', { name: new RegExp(t.fields.groupName) });
    expect(groupName).toHaveValue('고치는 중');
    expect(detailCalls).toBe(callsWhileEditing);

    await user.clear(groupName);
    await user.type(groupName, originalName);
    await waitFor(() => {
      expect(detailCalls).toBeGreaterThan(callsWhileEditing);
    });
  });
});
