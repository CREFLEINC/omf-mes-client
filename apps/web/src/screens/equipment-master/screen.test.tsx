import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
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

/** 경로 끝의 식별자. 스텁이 늘 같은 건을 돌려주지 않게 한다. */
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
}

/** 요청이 실제로 무엇을 실어 갔는지 본다 — 주소가 조건을 몰았음을 그것으로 증명한다. */
const renderScreen = (options: RenderOptions = {}) => {
  const sent: URL[] = [];
  /** 설비 목록 조회가 실어 간 조건 */
  const equipmentSent: URL[] = [];
  /** 코드값 조회가 실어 간 조건 — 그룹을 이름으로 부르는지 본다 */
  const codeValueSent: URL[] = [];
  /** 쓰기 요청 원본 — 본문과 헤더를 그대로 본다 */
  const writes: Request[] = [];

  /* 사용 중지가 나간 뒤의 재조회는 «바뀐» 상태를 돌려줘야 한다 — 늘 같은 것을 주면 갱신 경로가 헛통과한다. */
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
          /*
           * ⚠ 자원을 함께 못박는다. `endsWith(':deactivate')` 만 보면 «설비» 사용 중지까지
           * 이 스텁이 삼켜, 설비 쪽 감지기가 그룹 응답을 받고 헛통과한다.
           */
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

            /* ⛔ 그룹마다 다른 값을 준다 — 한 벌로 답하면 계열 조건이 헛통과한다. */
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

/** 마지막 쓰기 요청의 본문. 무엇을 실어 갔는지는 이것으로만 증명된다. */
const lastWriteBody = async (writes: Request[]): Promise<Record<string, unknown>> => {
  const last = writes.at(-1);
  if (last === undefined) throw new Error('쓰기 요청이 한 번도 나가지 않았습니다.');
  return (await last.json()) as Record<string, unknown>;
};

/** 마지막으로 나간 목록 조회의 질의 문자열. */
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
    /* 상세 제목은 두지 않는다 — 품목 탭처럼 고르기 전 안내가 선다(2026-12-11). */
    expect(screen.getByText(t.empty.groupNotSelected)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'GRP-A-01' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'GRP-A-02' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'GRP-B' })).toBeInTheDocument();
  });

  /*
   * 하위를 가진 노드를 기본으로 펼쳐 둔다. 접힌 상태를 기본으로 두면 조회 결과에 있는
   * 하위 그룹이 표에 나오지 않아 사용자가 「없다」는 잘못된 답을 얻는다.
   */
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
    // 접혔어도 상위는 그대로 있고 펼칠 수단이 남는다.
    expect(screen.getByRole('button', { name: 'GRP-A' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.groupTable.expand }));

    expect(await screen.findByRole('button', { name: 'GRP-A-01' })).toBeInTheDocument();
  });

  /* 조회 조건은 URL이 소유한다 — 새로고침·뒤로가기·공유가 같은 결과를 내야 한다. */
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

  /*
   * 계층 전체를 받아 화면이 접었다 편다. 좁혀 받으면 상위가 빠져 계층이 성립하지 않는다.
   */
  /*
   * 조회 조건을 URL이 소유하므로 사람이 손으로 고친 주소가 그대로 들어온다.
   * 읽을 수 없는 값을 그대로 실어 보내면 서버가 거절하고, 사용자는 자기가 무엇을
   * 잘못 적었는지 모르는 채 조회 실패만 본다.
   */
  it('읽을 수 없는 공장 조건은 조건이 없는 것으로 다룬다', async () => {
    const { sent } = renderScreen({ route: '/?plant=abc' });

    await screen.findByRole('button', { name: 'GRP-A' });

    expect(lastQuery(sent).has('plantId')).toBe(false);
  });

  /*
   * 식별자는 양의 정수다. 0·음수는 어느 공장도 가리키지 않으므로 「읽을 수 없는 값」과
   * 같은 갈래로 다룬다 — 실어 보내면 서버가 거절하거나 빈 결과를 돌려주고, 사용자는
   * 조건이 걸린 줄 모르는 채 「없다」를 본다.
   */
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

  /*
   * ⛔ **아직 적용하지 않은 입력도 초기화가 거둬야 한다**(client#316).
   * 적용된 값을 보고 칸을 맞추는 것만으로는 부족하다 — 적용된 값이 이미 비어 있으면
   * 「달라진 것이 없다」가 되어 칸에 남은 낱말을 아무도 지우지 않는다. 그 상태로 「조회」를
   * 누르면 초기화한 줄 알았던 조건이 되살아난다.
   */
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

  /*
   * ⛔ **즉시 적용되는 조건이 아직 적용하지 않은 입력을 지우면 안 된다**(client#316).
   * 초안 한 벌이 두 축을 함께 품으면 되맞춤 효과가 돌면서 사용자가 치던 낱말이 사라진다 —
   * W-05-11 이 반대 방향으로 무너졌던 것과 같은 뿌리다(client#314).
   */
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

  /*
   * ⭐ **되맞춤은 «적용된 값»으로 한다.** 적용된 검색어가 있는데 체크칸을 켰다고 칸을 비우면,
   * 사용자가 보는 칸과 목록의 조건이 어긋나고 다음 「조회」가 조건을 지운다.
   */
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

  /* ⭐ 반대 방향 — 검색어를 친 뒤 「조회」를 눌러도 켜 둔 체크칸이 꺼지지 않는다. */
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

  /* 아직 상세 페인이 없다 — 무엇을 해야 하는지 빈 자리 문구로 밝힌다. */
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

  /*
   * 같은 권한으로 다시 불러도 같은 답이 온다 — 누를 수 있는 조치를 주면 사용자를 헛돌게 하고
   * 정작 해야 할 일(담당자 문의)을 가린다.
   */
  it('권한 없음에는 「다시 시도」를 내지 않는다', async () => {
    renderScreen({
      respondGroups: () => jsonResponse({ message: '권한 없음' }, { status: 403 }),
    });

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).toBeNull();
  });

  /* 품목 탭처럼 쪽 이동(사용자 지시 2026-12-11) — 처음엔 1쪽 20건을 부르고, [다음]이 2쪽을 부른다. */
  it('목록이 한 쪽을 넘으면 쪽 이동으로 다음 쪽을 부른다', async () => {
    const user = userEvent.setup();
    const { sent } = renderScreen({
      respondGroups: () => jsonResponse({ items: groupItems, page: pageOf(groupItems, 120) }),
    });

    await screen.findByRole('button', { name: 'GRP-A' });
    expect(lastQuery(sent).get('page')).toBe('1');
    expect(lastQuery(sent).get('size')).toBe('20');

    await user.click(screen.getByRole('button', { name: messages.screenPatterns.pageNav.next }));

    await waitFor(() => {
      expect(lastQuery(sent).get('page')).toBe('2');
    });
  });

  /* 선택 목록 실패를 삼키면 공장 칸이 이유 없이 비어 보인다. */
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

    /* 공장은 조회 줄에 보이는 칸이라 칩 대신 칸이 실패 상태를 말한다(C-6). */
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

  /*
   * ⚠ 데이터베이스는 직계 자기참조만 막는다 — A→B→A 는 실제로 내려올 수 있다(스펙 §8-4).
   * 화면이 멈추거나 항목을 잃으면 안 된다.
   */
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

/**
 * 폼 안만 본다. 좌측 필터 바에도 같은 이름의 공장 선택칸이 있어,
 * 화면 전체에서 찾으면 두 칸이 함께 잡혀 무엇을 잰 것인지 알 수 없다.
 */
const form = (mode: 'create' | 'edit' = 'edit') =>
  within(
    screen.getByRole('region', { name: mode === 'create' ? t.form.createTitle : t.form.editTitle }),
  );

/** 등록 팝업 — 단추 줄([취소][등록])은 팝업에 있다. */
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

  /* 상세를 받지 못한 채 빈 폼을 보이면 사용자가 그것을 자료로 읽는다. */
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

  /* 등록 후에는 바꿀 수 없는 값이라 사용자가 고른 적 없는 값이 조용히 굳으면 안 된다. */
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
    // 잠금 토큰은 상세 경로에 보관된다 — 요청 경로로 꺼내면 언제나 비어 있다.
    expect(request.headers.get('If-Match')).toBe('7');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
    await expect(lastWriteBody(writes)).resolves.toMatchObject({ groupName: '프레스 구역' });
  });

  /* 001 W-05-12 — 사용 중인 부서만 고를 수 있고, 고른 부서가 본문에 숫자로 실린다. */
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

  /*
   * ⭐ 계약이 「groupCode 는 참조가 0일 때만 보낼 수 있다」로 정했다.
   * 잠긴 코드를 되돌려 보내면 값이 같아도 서버가 거절할 수 있다.
   */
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
    /* 칸 이름 옆 「변경 불가」 라벨은 두지 않는다(omf-all-around#360) — 사유는 숨긴 설명으로만. */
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
      // 등록한 그룹의 상세도 답해야 「옮겨 갔다」를 잴 수 있다. 없는 번호는 그대로 404다.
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
    /* 그룹유형은 계약이 닫은 두 값 중 하나를 골라야 저장이 열린다(코드 사전 2026-09-03). */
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
    // 등록에는 낙관적 잠금이 없다 — 계약이 If-Match를 요구하지 않는다.
    expect(request.headers.get('If-Match')).toBeNull();
    await expect(lastWriteBody(writes)).resolves.toMatchObject({
      groupCode: 'GRP-NEW',
      groupName: '새 구역',
      plantId: 11,
    });

    // 등록 응답(201)에는 ETag가 없다 — 상세로 옮겨야 이어서 수정할 수 있다.
    expect(await screen.findByRole('region', { name: t.form.editTitle })).toBeInTheDocument();
    /* 등록이 끝나면 팝업을 닫고 토스트로 알린다(omf-all-around#360). */
    expect(screen.queryByRole('dialog', { name: t.form.createTitle })).toBeNull();
    expect(await screen.findByText(messages.common.created)).toBeInTheDocument();
  });

  /* omf-all-around#360 — 그룹 추가는 등록 팝업으로 연다. */
  it('「그룹 추가」는 등록 팝업을 열고, 필수 칸이 다 차야 [등록]이 켜진다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });
    await user.click(screen.getAllByRole('button', { name: '생산라인' })[0] as HTMLElement);

    const register = createDialog().getByRole('button', { name: t.actions.register });
    expect(register).toBeDisabled();
    /* 본문 폼의 [저장]·[취소] 줄은 팝업 안에 두지 않는다 — 팝업 단추 줄이 대신한다. */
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

  /* 고른 그룹을 두고 「그룹 추가」를 눌러도 목록의 고른 줄이 풀리지 않는다(#360). */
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
    /* [계속 편집]이면 친 값이 그대로 남는다. */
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

  /*
   * 서버가 칸에 붙여 보낸 오류는 그 칸을 고치는 즉시 사라져야 한다.
   *
   * ⭐ **이 성질이 「로컬 오류와 서버 오류가 같은 칸에서 겹치지 않는다」를 만든다.**
   * 겹치지 않으므로 둘을 합치는 차례는 결과를 바꾸지 못한다 — 뒤집는 뮤턴트가 살아남는
   * 이유가 그것이며, 그때 재야 할 것은 합치는 차례가 아니라 이 성질이다.
   */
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

  /*
   * ⭐ 옮겨 가면 지금 폼이 통째로 버려진다. 사용자가 폼을 생각하지 않는 채 다른 그룹을
   * 누르는 자리라, 확인 없이 사라지면 무엇을 잃었는지도 알 수 없다.
   */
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
    // 아직 옮겨 가지 않았다 — 고친 값이 그대로 남아 있다.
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

  /* 고친 것이 없으면 확인은 방해다 — 누를 때마다 창이 서면 아무도 읽지 않게 된다. */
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

  /* 저장 충돌은 최신 값을 받아 다시 입력하는 수밖에 없다 — 그 길을 배너가 낸다. */
  it('저장 충돌에는 다시 불러오기를 낸다', async () => {
    const user = userEvent.setup();
    renderScreen({
      /* 계약이 충돌 원인을 함께 내린다 — 원인마다 안내가 다르다. */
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

  /*
   * ⭐ 데이터베이스는 직계 자기참조만 막는다. 자기 자신과 후손을 선택지에 남기면
   * 사용자가 순환을 만들 수 있고, 그렇게 저장된 계층은 아무도 되돌리지 못한다.
   */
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

    // 선택지 줄에는 체크 표식이 함께 그려진다 — 문구가 담겨 있는지로 잰다.
    expect(labels[0]).toContain(t.form.parentNone);
  });

  /*
   * ⭐ **지금 매여 있는 값은 선택지에 남되 번호만 덩그러니 두지 않는다.**
   *
   * 데이터베이스가 순환을 막지 않아 자기 자신이 상위인 자료가 실제로 내려온다(스펙 §8-4).
   * 그 값은 고를 수 있는 목록에서 빠지는데, 코드만 되살리면 화면에 **내부 번호**가 그대로
   * 나온다 — 사용자는 그것이 무엇인지도, 왜 고칠 수 없는지도 알 수 없다.
   * (브라우저 확인에서 실제로 `1001` 이 그대로 보여 드러난 자리다.)
   */
  it('자기 자신이 상위로 매여 있으면 이름과 순환 표식을 함께 보인다', async () => {
    const user = userEvent.setup();
    const selfParent = makeGroup(101, 'GRP-A', { parentGroupId: 101 });

    renderScreen({
      respondGroups: () => jsonResponse({ items: [selfParent], page: pageOf([selfParent]) }),
      respondDetail: () => jsonResponse(groupDetail(selfParent), { headers: { ETag: '7' } }),
    });

    const labels = (await openParentOptions(user)).map((node) => node.textContent);

    // 내부 번호가 그대로 서면 안 된다.
    expect(labels.some((label) => label?.trim() === '101')).toBe(false);
    expect(
      labels.some(
        (label) => label?.includes('GRP-A') && label.includes(t.values.parentCycleSuffix.trim()),
      ),
    ).toBe(true);
  });

  it('이름을 풀지 못한 상위는 내부 번호 대신 미확인 상태를 밝힌다', async () => {
    const user = userEvent.setup();
    // 상위가 다른 공장의 그룹이라 이 공장 목록에 없다.
    const orphanParent = makeGroup(101, 'GRP-A', { parentGroupId: 777 });

    renderScreen({
      respondGroups: () => jsonResponse({ items: [orphanParent], page: pageOf([orphanParent]) }),
      respondDetail: () => jsonResponse(groupDetail(orphanParent), { headers: { ETag: '7' } }),
    });

    const labels = (await openParentOptions(user)).map((node) => node.textContent);

    expect(labels.some((label) => label?.includes(messages.common.reference.unknown))).toBe(true);
    expect(labels.some((label) => label?.includes('777'))).toBe(false);
  });

  /*
   * ⭐ 좌측 목록은 검색으로 좁혀져 있다. 그것을 상위 선택지로 재사용하면 조건에
   * 안 걸린 정상 그룹이 사라지고, 후손이 빠져 순환을 못 막는다.
   */
  it('상위 그룹 선택지는 좌측 검색으로 좁혀지지 않는다', async () => {
    const user = userEvent.setup();
    const sibling = makeGroup(150, 'ZZZ-OTHER', { plantId: 11 });

    renderScreen({
      route: '/?q=GRP-A',
      // 검색이 걸린 조회에는 GRP-A 계열만, 조건 없는 조회(선택지용)에는 형제까지 내려준다.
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

  /*
   * 선택지가 만들어진 뒤 목록이 갱신돼 낡았을 수 있다 — 선택지에서 빼는 것만으로 끝내지 않는다.
   * 서버가 순환을 막지 않으므로 여기가 마지막 방어선이다.
   */
  it('순환이 되는 상위가 폼에 남아 있으면 저장을 막고 사유를 낸다', async () => {
    const user = userEvent.setup();
    // 자기 자신을 상위로 갖는 그룹을 상세로 내려준다 — 서버가 막지 못한 상태다.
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
    // 건수를 화면이 세지 않는다 — 상세 응답이 내려 준 값을 그대로 보인다.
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
    // 잠금 토큰은 상세 경로에 보관돼 있다 — 요청 경로로 꺼내면 언제나 비어 있다.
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

  /*
   * 업무 규칙 위반(참조 존재·상태 잠김)은 400 이다 — 409 가 아니다.
   * 창을 닫아 버리면 사용자는 왜 막혔는지 보지 못한 채 같은 일을 되풀이한다.
   */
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

  /*
   * 창을 다시 열었을 때 지난 회차의 실패가 남아 있으면, 사용자는 방금 누른 것이 또 막힌 줄 안다.
   * ⚠ 다만 **나가는 중인 요청은 거두지 않는다**(`resetIfIdle`) — 끊으면 그 요청의 되먹임이 사라진다.
   */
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

  /*
   * ⭐ **이 창에는 대응하는 입력칸이 없다.** 서버가 필드에 붙여 보낸 오류를 인라인으로 돌리면
   * 그것을 낼 자리가 없어 **어디에도 보이지 않는 오류**가 된다 — 전부 배너로 올려야 한다.
   */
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

  /*
   * ⭐ **사용 중지는 상세를 다시 불러온다.** 그때 폼이 새로 세워지므로, 저장하지 않은 입력이
   * 있으면 그것이 말없이 사라진다. 막지 않고 사유를 밝힌다 — 사용자가 무엇을 먼저 해야
   * 하는지(저장 또는 취소) 알아야 한다.
   */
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

  /*
   * 사용 중지 뒤의 재조회는 «바뀐» 상태를 돌려준다. 같은 것을 돌려주는 스텁으로 재면
   * 「갱신됐다」를 재는 감지기가 부분 견줌으로 헛통과한다.
   */
  /* 상세에는 사용 값 표시가 없다 — 다시 조회한 뒤 [사용 중지] 단추가 사라지는 것으로 안다(사용자 지시 2026-12-06). */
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

  /* 이미 중지된 것을 다시 중지할 수는 없다 — 누를 것이 없는 컨트롤을 두지 않는다. */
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
  /**
   * ⭐ **끝난 쓰기만 거둔다**(`resetIfIdle` · client#96).
   *
   * 저장이 나가는 중에 다른 그룹으로 옮겨 가면 편집 상태를 거두는데, 그때 나가는 중인 요청까지
   * 함께 끊으면 **그 요청의 되먹임이 사라진다** — 화면은 아무 일도 없었다고 믿고 서버는 이미
   * 처리한 상태가 된다. 여기서는 저장을 붙잡아 둔 채 옮겨 간 뒤 응답을 풀어, 성공 알림이
   * 그대로 도착하는지 본다.
   */
  it('저장이 나가는 중에 옮겨 가도 그 저장의 결과가 사라지지 않는다', async () => {
    const user = userEvent.setup();

    /* 저장을 붙잡아 둘 손잡이. 초기값을 두어 「비어 있을 수 있는 값」이 되지 않게 한다. */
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

    // 저장이 아직 나가는 중이다 — 이 상태에서 다른 그룹으로 옮겨 간다.
    await waitFor(() => {
      expect(form().getByRole('button', { name: messages.common.save })).toBeDisabled();
    });
    await user.click(screen.getByRole('button', { name: 'GRP-B' }));
    await user.click(
      await screen.findByRole('button', { name: messages.common.unsavedLeave.confirm }),
    );

    releaseWrite();

    // 되먹임이 끊기지 않았다면 성공 알림이 도착한다.
    expect(await screen.findByText(messages.common.saved)).toBeInTheDocument();
  });
});

describe('EquipmentMasterScreen — 설비 목록 탭', () => {
  const openEquipmentTab = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('tab', { name: t.views.equipment }));
    return screen.findByRole('region', { name: t.views.equipment });
  };

  /** 설비 탭의 체크칸 셋은 「조건 더보기」 안에 접혀 있다(C-6) — 만지기 전에 편다. */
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

  /* 점검 항목 탭을 보는 동안에도 자산 뷰를 내리지 않는다 — 적어 두고 조회하지 않은 검색어가 남는다(#350 리뷰). */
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

  /* 설비 탭은 생산라인을 고르지 않아도 공장의 설비 전부를 본다(사용자 결정 2026-11-30). */
  it('생산라인을 고르지 않으면 생산라인 조건 없이 조회한다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen();

    await openEquipmentTab(user);

    expect(equipmentSent.at(-1)?.searchParams.has('productionLineId')).toBe(false);
  });

  /*
   * ⭐ 계약의 조건 이름은 `productionLineId` 이고 값은 생산라인 식별자와 «같다» —
   * 저장처의 이름이 `production_line` 이라 필드가 그것을 따르고 있을 뿐이다.
   */
  it('주소의 생산라인 조건을 소속 생산라인 조건으로 보낸다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen({ route: '/?eqline=101' });

    await openEquipmentTab(user);

    expect(equipmentSent.at(-1)?.searchParams.get('productionLineId')).toBe('101');
  });

  /* 설비 탭을 보기 전에는 부르지 않는다 — 생산라인 탭만 보는 사람에게 쓸모없는 조회다. */
  it('설비 탭을 열기 전에는 설비를 조회하지 않는다', async () => {
    const { equipmentSent } = renderScreen();

    await screen.findByRole('button', { name: 'GRP-A' });

    expect(equipmentSent).toHaveLength(0);
  });

  /* 조회 조건은 URL이 소유한다 — 새로고침·뒤로가기·공유가 같은 결과를 낸다. */
  it('주소의 설비 조건을 그대로 서버로 보낸다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen({
      route: '/?eq=EQ&eqtype=PRESS&calib=1&eqinactive=1',
    });

    await openEquipmentTab(user);

    const query = (equipmentSent.at(-1) as URL).searchParams;
    expect(query.get('q')).toBe('EQ');
    expect(query.get('equipmentTypeCode')).toBe('PRESS');
    /* 검교정 조건은 화면에서 감췄다 — 예전 주소에 남은 값으로 몰래 거르지 않는다. */
    expect(query.has('calibrationRequired')).toBe(false);
    expect(query.get('includeInactive')).toBe('true');
  });

  it('조건이 없으면 빈 값을 실어 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen();

    await openEquipmentTab(user);

    const query = (equipmentSent.at(-1) as URL).searchParams;
    expect(query.has('q')).toBe(false);
    /*
     * ⭐ **유형은 «빈 조건»이 아니다** — 고르지 않았으면 설비 계열 그룹의 값 전부가 실린다
     * (통지 `client#415`). 그래서 이 목록에는 계측기가 섞이지 않는다.
     */
    expect(query.get('equipmentTypeCode')).toBe('INJECTION_MOLDING,PRESS,WATER_HEATER');
    // 켜지 않은 해제 조건은 아예 싣지 않는다 — 서버 기본을 뒤집지 않는다.
    expect(query.has('calibrationRequired')).toBe(false);
    expect(query.get('includeInactive')).toBe('false');
  });

  /**
   * ⭐ **값을 코드에 박지 않는다** — 서버가 준 그룹을 그대로 실으므로 고객이 유형을 늘려도
   * 이 화면은 손대지 않는다(계측기 화면과 같은 방법 · 통지 `client#415`).
   */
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

  /**
   * ⛔ **코드 목록을 받기 «전»에는 조회하지 않는다.** 먼저 조건 없이 나가면 계측기가 섞인
   * 목록이 잠깐 서고, 그것을 본 사용자는 이 화면을 「전체 설비 목록」으로 읽는다.
   */
  it('유형 목록을 받기 전에는 설비를 조회하지 않는다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen({
      respondCodeValues: () => jsonResponse({ errors: [] }, { status: 500 }),
    });

    await openEquipmentTab(user);
    /* 실패가 확정될 만큼 기다린 뒤에 잰다 — 바로 재면 아직 안 나간 것과 구별되지 않는다. */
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

  /* ⛔ 아직 적용하지 않은 입력도 초기화가 거둔다(client#316). */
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

  /* ⛔ 즉시 적용되는 체크칸이 치던 검색어를 지우면 안 된다(client#316). */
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

  /*
   * ⭐ 반대 방향도 함께 잰다 — 검색어를 친 뒤 「조회」를 눌러도 켜 둔 체크칸이 꺼지지 않는다.
   * 두 축이 서로를 되돌리지 않는다는 것이 이 구조의 요지다.
   */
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

  /* ⭐ 되맞춤은 «적용된 값»으로 한다 — 적용된 검색어가 체크칸 때문에 지워지면 안 된다. */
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

  /*
   * ⭐ 접힌 체크칸의 칩을 거둬도 **적용된 검색어와 유형은 칸에 남는다** — 칩 × 는 그 조건만 푼다.
   * 보이는 칸(검색 · 유형)은 칩으로 겹쳐 적지 않는다(C-6).
   */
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
    expect((equipmentSent.at(-1) as URL).searchParams.get('size')).toBe('20');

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

  /* 공장 전체 설비는 화면 수준 탭, 이 생산라인의 설비는 상세의 안쪽 탭이 맡는다. */
  it('화면 탭과 생산라인 상세 탭이 나뉘어 선다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.click(await screen.findByRole('button', { name: 'GRP-A' }));
    await screen.findByRole('tab', { name: t.tabs.group });

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      t.views.assets,
      t.views.equipment,
      t.inspectionItem.tabLabel,
      t.tabs.group,
      t.tabs.equipment,
      t.tabs.inspection,
    ]);
  });

  /* 탭 선택도 주소가 소유한다 — 공유한 주소가 같은 화면을 연다. */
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
    /* 줄을 고르면 상세가 서고, 수정 창은 상세 [수정]이 연다(품목 탭처럼 · 2026-12-11). */
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    await screen.findByRole('dialog', { name: t.equipmentForm.editTitle });
  };

  /* 품목 탭처럼 줄을 고르면 오른쪽 상세에 격자 표와 「점검 항목」 탭이 선다(사용자 지시 2026-12-11). */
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

  /*
   * ⭐ 계층 텍스트를 화면이 잇지 않는다 — 상세 응답이 준 재료를 그대로 그린다(이슈 §6).
   */
  it('설비 위치를 상세 응답의 재료로 그린다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openEquipment(user);

    expect(equipmentForm().getByText('제1공장 > GRP-A 그룹 > EQ-01 설비')).toBeInTheDocument();
  });

  /*
   * ⚠ 빈칸으로 두지 않는다(G-9 · 이슈 §6). 알람 화면에서 위치가 공장으로만 나오면 찾아갈 수
   * 없으므로 여기서 비어 있음이 보여야 채운다.
   */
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

  /*
   * ⚠ 계약이 「대상이 참이면 주기 두 칸이 함께 필요하다」로 짝을 묶었는데 주기 단위의
   * 값 목록이 아직 없다(omf-mes#185). 열어 두면 켜는 순간 반드시 저장이 실패한다 —
   * 감추지 않고 사유를 밝힌다(G-2).
   */
  /*
   * ⭐ **주기 단위도 그룹을 이름으로 부른다.** 검교정 주기와 점검 부여 주기가 한 그룹을 쓴다
   * (설계 omf-mes#188) — 같은 종류의 값이라 어휘를 두 벌 만들지 않는다.
   * ⛔ 검사 «유형»은 종류가 달라 가른다 — 「이름이 다르면 가른다」가 아니다.
   */
  it('주기 단위 값 목록을 그룹 이름으로 부른다', async () => {
    const user = userEvent.setup();
    const { codeValueSent } = renderScreen();

    await openEquipment(user);

    const groups = codeValueSent.map((url) => url.searchParams.get('codeGroupCode'));
    expect(groups).toContain('CYCLE_TYPE');
    expect(groups).toContain('EQUIPMENT_STATUS');
    expect(codeValueSent.some((url) => url.searchParams.has('codeGroupId'))).toBe(false);
  });

  /* 이 화면이 영영 정하지 않는 값은 잠긴 입력칸이 아니라 값 표기로 낸다. */
  it('운용 상태를 값으로만 보이고 사유는 라벨 옆 ⓘ 로 내고 검교정 칸은 두지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await openEquipment(user);

    expect(
      equipmentForm().getByRole('button', { name: t.actionReasons.statusNotEditableHere }),
    ).toBeInTheDocument();
    // 계측기 메뉴가 감춰져 있어 검교정 칸은 두지 않는다(사용자 결정 2026-11-30).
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

  /*
   * ⭐ **낡은 값을 되돌려 보내지 않는다.** 목록은 캐시라 낡을 수 있고, 낡은 주기를 되돌려
   * 보내면 그 사이 계측기 마스터가 정한 값을 **덮어쓴다** — 잠금 토큰은 상세에서 온 최신이라
   * **충돌로도 걸리지 않는다.** 목록과 상세가 다른 값을 줄 때 상세를 실어야 한다.
   */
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

  /*
   * ⭐ 이 화면이 소유하지 않는 값(주기·정밀도)을 그대로 되돌려 보낸다. PUT 이 전체 교체라
   * 빼면 계측기 마스터가 정한 것이 지워진다 — 보이지도 고치지도 않지만 지우지도 않는다.
   */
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
    // 등록에는 낙관적 잠금이 없다.
    expect(request.headers.get('If-Match')).toBeNull();
    await expect(lastWriteBody(writes)).resolves.toMatchObject({
      equipmentCode: 'EQ-NEW',
      equipmentTypeCode: 'PRESS',
      plantId: 11,
      // 조건에 고른 생산라인 아래에 등록한다 — 다시 고르게 하지 않는다.
      productionLineId: 101,
    });
  });

  /*
   * 설비유형은 공통코드(EQUIPMENT_TYPE)에서 받아 고른다. 받았으면 「준비 중」이 남지 않고,
   * 고르지 않은 채 저장하면 화면이 막는다 — 선택지에 없는 값이 서버로 나가지 않는다.
   */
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

  /* 등록 중에는 아직 위치가 없다 — 지어내지 않는다. */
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
    /* 칸 이름 옆 「변경 불가」 라벨은 두지 않는다(omf-all-around#360) — 사유는 숨긴 설명으로만. */
    expect(equipmentForm().queryByText('변경 불가')).toBeNull();
    expect(
      equipmentForm().getByRole('textbox', { name: new RegExp(t.fields.equipmentCode) }),
    ).toHaveAccessibleDescription(messages.editability.referenced(3));
  });

  /*
   * ⭐ **모르면 잠근다.** 상세를 받지 못했으면 코드 편집 가부를 알 수 없다 —
   * 열어 두면 사용자가 고친 값이 저장 시점에야 거부되고 그 사유를 화면이 말할 수 없다.
   */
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

  /* 신규에는 참조가 있을 수 없어 코드가 언제나 열려 있다 — 없는 제약을 말하면 안 된다. */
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

  /** 수명주기 액션은 수정 창 안에 있다 — 그 창의 버튼은 상세가 도착해야 선다. */
  const openDeactivate = async (user: ReturnType<typeof userEvent.setup>) => {
    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));
    /* 줄을 고르면 상세가 서고, 수정 창은 상세 [수정]이 연다(품목 탭처럼 · 2026-12-11). */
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
    // 되돌릴 수 없다는 사실은 그룹과 같은 문장을 쓴다.
    expect(dialog.getByText(deactivateT.notReversibleHere)).toBeInTheDocument();
  });

  /*
   * ⭐ 목록 행에는 잠금 토큰이 없다 — 상세 조회가 그것을 가져온다.
   * 수명주기 액션이 수정 창 안에만 있어, 눌릴 때에는 토큰이 이미 와 있다.
   */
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

  /* 업무 규칙 위반은 400 이다 — 창을 닫으면 왜 막혔는지 보지 못한다. */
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

  /*
   * ⭐ 목록 행에는 잠금 토큰이 없다. 토큰이 도착하기 전에 확인을 열면 사용자는 눌러 놓고
   * 「토큰이 없다」는 화면 오류만 받는다 — 무엇을 해야 하는지 알 수 없는 자리다.
   */
  /*
   * ⭐ **토큰이 있다는 것이 자리로 보장된다.** 이 액션은 수정 창 안에만 있고 그 창의 버튼은
   * 상세가 도착해야 선다 — 목록 줄에 두었을 때 필요했던 「토큰이 오기 전」 방어가
   * 여기서는 필요 없다. 그 사실을 재 둔다.
   */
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
      /* 설비 목록 조건이 이 그룹의 값을 기다린다 — 없으면 목록 조회가 열리지 않는다. */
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

    /* 상세가 오기 전에는 [수정]도 서지 않는다 — 수정 창(그 안의 수명주기 액션)은 잠금 토큰을 받은 뒤에만 열린다. */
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

  /*
   * ⭐ 이 창에는 대응하는 입력칸이 없다 — 서버가 칸에 붙여 보낸 오류를 인라인으로 돌리면
   * 그것을 낼 자리가 없어 어디에도 보이지 않는 오류가 된다.
   */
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

  /*
   * ⭐ **그룹을 이름으로 부른다.** `codeGroupId` 정수는 환경마다 달라 코드에 박을 수 없다
   * (설계 omf-mes#179). 계약이 둘 중 «정확히 하나»만 받는다.
   */
  it('자산 상태 값 목록을 그룹 이름으로 부른다', async () => {
    const user = userEvent.setup();
    const { codeValueSent } = renderScreen();

    await openEquipmentTab(user);

    expect(codeValueSent.map((url) => url.searchParams.get('codeGroupCode'))).toContain(
      'EQUIPMENT_STATUS',
    );
    // ⛔ 정수 id 는 환경마다 달라 코드에 박을 수 없다 — 어느 조회에도 실리면 안 된다.
    expect(codeValueSent.some((url) => url.searchParams.has('codeGroupId'))).toBe(false);
  });

  it('상태를 코드가 아니라 이름으로 보인다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));

    expect(await pane.findByText('운용')).toBeInTheDocument();
    expect(pane.queryByText('IN_SERVICE')).toBeNull();
  });

  /*
   * ⚠ 시드가 아직 들어가지 않아 목록이 빌 수 있다(설계 omf-mes#182).
   * 그때 「알 수 없음」으로 그리면 모르는 값과 없는 값이 같은 모양이 된다(G-9).
   */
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
    /* 줄을 고르면 상세가 서고, 수정 창은 상세 [수정]이 연다(품목 탭처럼 · 2026-12-11). */
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    const dialog = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));

    expect(await dialog.findByRole('button', { name: t.actions.disposeEquipment })).toBeEnabled();
  });

  /*
   * ⚠ 목록을 못 받으면 **이미 폐기된 자산인지 판정할 수 없다** — 열어 두면 이미 끝난
   * 자산에도 눌리는 컨트롤이 된다. 잠긴 까닭 문장은 내지 않는다(사용자 지시 · #360).
   */
  it('값 목록을 못 받으면 폐기를 잠근다', async () => {
    const user = userEvent.setup();
    renderScreen({ respondCodeValues: () => jsonResponse(codeValuesResponse([])) });

    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));
    /* 줄을 고르면 상세가 서고, 수정 창은 상세 [수정]이 연다(품목 탭처럼 · 2026-12-11). */
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    const dialog = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));

    const dispose = dialog.getByRole('button', { name: t.actions.disposeEquipment });
    expect(dispose).toBeDisabled();
    expect(dialog.queryByText('등록된 자산 상태가 없어 폐기할 수 없습니다.')).toBeNull();
  });

  /* 이미 끝난 자산에는 폐기할 대상이 없다 — 누를 것이 없는 컨트롤을 두지 않는다. */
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
    /* 줄을 고르면 상세가 서고, 수정 창은 상세 [수정]이 연다(품목 탭처럼 · 2026-12-11). */
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    const dialog = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));

    await waitFor(() => {
      expect(dialog.queryByRole('button', { name: t.actions.disposeEquipment })).toBeNull();
    });
  });

  /* 서버가 폐기한 설비의 수정을 거절한다(STATE_LOCKED) — 누르면 실패할 [저장] 을 잠그고 이유를 단다(#360 점검). */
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
    /* 줄을 고르면 상세가 서고, 수정 창은 상세 [수정]이 연다(품목 탭처럼 · 2026-12-11). */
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
    /* 줄을 고르면 상세가 서고, 수정 창은 상세 [수정]이 연다(품목 탭처럼 · 2026-12-11). */
    await user.click(await pane.findByRole('button', { name: t.detail.edit }));
    const form = within(await screen.findByRole('dialog', { name: t.equipmentForm.editTitle }));
    await user.click(await form.findByRole('button', { name: t.actions.disposeEquipment }));

    const dialog = within(await screen.findByRole('dialog', { name: disposeT.title }));
    expect(dialog.getByText(disposeT.impact)).toBeInTheDocument();
    // 되돌릴 수 없음의 무게가 다르다 — 사용 중지의 문장을 그대로 쓰지 않는다.
    expect(dialog.getByText(disposeT.notReversible)).toBeInTheDocument();
    expect(dialog.queryByText(deactivateT.notReversibleHere)).toBeNull();
  });

  it('확인하면 폐기 경로로 나가고 상세의 잠금 토큰을 함께 싣는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderScreen();

    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));
    /* 줄을 고르면 상세가 서고, 수정 창은 상세 [수정]이 연다(품목 탭처럼 · 2026-12-11). */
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

  /*
   * ⛔ 폐기된 자산은 편집이 풀리지 않는다 — 열린 폼을 남기면 사용자가 고칠 수 있다고 믿고
   * 치다가 저장에서 거절당한다. 확인 창과 폼 창을 **둘 다** 닫는다.
   */
  it('폐기가 끝나면 확인 창과 폼 창이 함께 닫힌다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const pane = within(await openEquipmentTab(user));
    await user.click(pane.getByRole('button', { name: 'EQ-01' }));
    /* 줄을 고르면 상세가 서고, 수정 창은 상세 [수정]이 연다(품목 탭처럼 · 2026-12-11). */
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

  /*
   * ⭐ **「최신 내용을 불러오세요」라고 말하면 누를 자리가 있어야 한다.** 저장 충돌은 상세를
   * 다시 받아 잠금 토큰을 갱신하면 풀리는데, 그 길을 주지 않으면 사용자는 무엇을 해야 하는지
   * 듣고도 할 수 없다.
   */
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
    /* 줄을 고르면 상세가 서고, 수정 창은 상세 [수정]이 연다(품목 탭처럼 · 2026-12-11). */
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

  /* ⭐ 기본은 운용 중인 것만 부른다(설계 omf-mes#185). */
  it('목록이 기본으로 운용 중인 설비만 부른다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen();

    await openEquipmentTab(user);

    expect((equipmentSent.at(-1) as URL).searchParams.get('statusCode')).toBe('IN_SERVICE');
  });

  /*
   * ⭐ **마스터는 폐기된 자산도 볼 수 있어야 한다** — 감추기만 하면 폐기 처리의 결과를
   * 아무 데서도 확인할 수 없다. 켜면 조건을 아예 뺀다(「폐기만 보기」 조건은 계약에 없다).
   */
  it('「폐기 포함」을 켜면 상태 조건을 아예 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { equipmentSent } = renderScreen({ route: '/?disposed=1' });

    await openEquipmentTab(user);

    expect((equipmentSent.at(-1) as URL).searchParams.has('statusCode')).toBe(false);
  });

  /* 아직 등록되지 않은 설비에는 폐기할 대상이 없다. */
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
  /* 다른 생산라인(102)에 있는 설비와 소속이 없는 설비 — 고를 수 있는 후보다. */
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
    // 새 설비 등록은 화면 수준 「설비」 탭만 한다 — 생산라인에서는 고르기만 한다.
    expect(pane.queryByRole('button', { name: t.actions.addEquipment })).toBeNull();
  });

  /* 이미 이 생산라인에 있는 설비는 고를 대상이 아니다 — 다른 생산라인 것은 현재 생산라인과 함께 보인다. */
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

  /* 담는 전용 경로가 없어 설비 수정을 한 대씩 보낸다 — 상세 값 그대로에 소속만 바꾸고 상세의 잠금 토큰을 싣는다. */
  it('고른 설비를 등록하면 소속만 이 생산라인으로 바꿔 한 대씩 저장한다', async () => {
    const user = userEvent.setup();
    const { writes } = renderLine();

    await user.click(await screen.findByRole('button', { name: t.lineEquipment.pickAction }));
    await pickDialog().findByText('EQ-03');
    const rows = pickDialog().getAllByRole('checkbox');
    /* 첫 칸은 전체 선택이다. */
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
    // 코드는 건드리지 않는다.
    expect(body).not.toHaveProperty('equipmentCode');
    expect(screen.queryByRole('dialog', { name: /설비 선택/ })).toBeNull();
  });

  /* 중간에 막히면 거기서 멈추고, 몇 대를 담았는지와 막힌 설비를 밝힌다. */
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

/* 설비 쓰기는 그룹 상세의 소속 설비 수(그룹 사용 중지 확인 창)를 바꾼다 — 그룹 캐시도 함께 무효화한다(omf-all-around#388). */
describe('EquipmentMasterScreen — 설비 쓰기 뒤 그룹 캐시(#388)', () => {
  const deactivateT = messages.equipmentMaster.deactivate;
  const GROUP_DETAIL_KEY = ['equipment-groups', 'detail', 101];

  const deactivateFrom = async (
    user: ReturnType<typeof userEvent.setup>,
    region: HTMLElement,
  ): Promise<void> => {
    await user.click(await within(region).findByRole('button', { name: 'EQ-01' }));
    /* 설비 탭은 줄을 고른 뒤 상세 [수정]이 창을 연다. 생산라인 상세의 설비 탭은 줄의 코드가 바로 연다. */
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
    /* 중지 뒤 상세는 소속 설비 수가 줄어 «다른» 응답이 된다 — 다시 받으면 폼이 다시 세워진다. */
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

    /* 편집을 되돌리면(고친 것 없음) 미뤄 둔 그룹 갱신을 그때 받는다. */
    await user.clear(groupName);
    await user.type(groupName, originalName);
    await waitFor(() => {
      expect(detailCalls).toBeGreaterThan(callsWhileEditing);
    });
  });
});
