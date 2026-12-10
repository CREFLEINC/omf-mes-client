import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import {
  closedPlant,
  codeValuesOfGroup,
  codeValuesResponse,
  labelIssuedCode,
  makeCodeValue,
  makeTool,
  pageOf,
  plantItems,
  plantsResponse,
  referencedCode,
  toolDetail,
  toolItems,
  toolNotRequired,
  toolsResponse,
} from './fixtures';
import { ToolMasterScreen } from './screen';

const t = messages.toolMaster;

const isPath = (request: Request, pathname: string): boolean =>
  new URL(request.url).pathname === pathname;

interface RenderOptions {
  respondTools?: (request: Request) => Response;
  respondPlants?: () => Response;
  respondCodeValues?: () => Response;
  respondDetail?: (request: Request) => Response;
  respondWrite?: (request: Request) => Response;
  respondImport?: (request: Request) => Response;
}

/** 나간 쓰기 하나. 없으면 시험이 거기서 멈추는 편이 낫다 — 다음 단언이 헛통과하지 않는다. */
const onlyWrite = (writes: readonly Request[]): Request => {
  const [first] = writes;

  if (first === undefined) throw new Error('나간 쓰기가 없습니다.');

  return first;
};

/** 경로 끝의 식별자. 스텁이 늘 같은 건을 돌려주지 않게 한다. */
const idOf = (request: Request): number => Number(new URL(request.url).pathname.split('/').at(-1));

/** 요청이 실제로 무엇을 실어 갔는지 본다 — 조건을 서버로 몰았음을 그것으로 증명한다. */
const renderScreen = (options: RenderOptions = {}) => {
  const sent: URL[] = [];
  const codeValueSent: URL[] = [];
  /** 공장 조회가 실어 간 조건 — 문 닫은 공장까지 받아 오는지 본다 */
  const plantSent: URL[] = [];

  /** 쓰기 요청 원본 — 본문과 헤더를 그대로 본다 */
  const writes: Request[] = [];

  const defaultDetail = (request: Request): Response => {
    const found = toolItems.find((item) => item.moldId === idOf(request));

    return found === undefined
      ? jsonResponse({ message: '없는 툴' }, { status: 404 })
      : jsonResponse(toolDetail(found), { headers: { ETag: '9' } });
  };

  const fetch = createStubFetch([
    {
      match: (request) => isPath(request, '/mdm/molds:import'),
      respond: (request) => {
        writes.push(request.clone());

        return (options.respondImport ?? (() => jsonResponse({ succeeded: 2, failed: [] })))(
          request,
        );
      },
    },
    {
      match: (request) => isPath(request, '/mdm/molds') && request.method !== 'GET',
      respond: (request) => {
        writes.push(request.clone());

        return (options.respondWrite ?? (() => jsonResponse(toolNotRequired, { status: 201 })))(
          request,
        );
      },
    },
    {
      match: (request) => isPath(request, '/mdm/molds'),
      respond: (request) => {
        sent.push(new URL(request.url));

        return (options.respondTools ?? (() => jsonResponse(toolsResponse())))(request);
      },
    },
    {
      match: (request) =>
        new URL(request.url).pathname.startsWith('/mdm/molds/') && request.method !== 'GET',
      respond: (request) => {
        writes.push(request.clone());

        return (options.respondWrite ?? (() => jsonResponse(toolNotRequired)))(request);
      },
    },
    {
      match: (request) => new URL(request.url).pathname.startsWith('/mdm/molds/'),
      respond: (request) => (options.respondDetail ?? defaultDetail)(request),
    },
    {
      match: (request) => isPath(request, '/mdm/plants'),
      respond: (request) => {
        plantSent.push(new URL(request.url));

        return (options.respondPlants ?? (() => jsonResponse(plantsResponse())))();
      },
    },
    {
      match: (request) => isPath(request, '/mdm/code-values'),
      respond: (request) => {
        codeValueSent.push(new URL(request.url));

        return (
          options.respondCodeValues ??
          ((req: Request) =>
            jsonResponse(
              codeValuesResponse(
                codeValuesOfGroup(new URL(req.url).searchParams.get('codeGroupCode')),
              ),
            ))
        )(request);
      },
    },
  ]);

  const user = userEvent.setup();
  const view = renderWithProviders(
    <SessionProvider>
      <ToolMasterScreen />
    </SessionProvider>,
    { session: null, fetch },
  );

  return { ...view, user, sent, plantSent, codeValueSent, writes };
};

const listPane = () => screen.getByRole('region', { name: t.paneTitle });
/* 조회 줄 · 조건 더보기 · 관리 액션은 목록 위 조회 조건 상자에 선다(#350). */
const filterBox = () => screen.getByRole('region', { name: messages.common.paneList.filter });

/** 정렬과 체크칸 셋은 「조건 더보기」 안에 접혀 있다(C-6) — 만지기 전에 편다. */
const openMore = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    within(filterBox()).getByRole('button', { name: messages.common.filterMore.open }),
  );
};

const rowOf = async (code: string) => {
  const cell = await screen.findByRole('cell', { name: code });

  return cell.closest('tr') as HTMLElement;
};

describe('W-05-13 툴 마스터 — 목록', () => {
  it('툴을 조회해 목록에 보인다', async () => {
    renderScreen();

    expect(await screen.findByRole('cell', { name: 'TL-01' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: t.paneTitle })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'TL-06' })).toBeInTheDocument();
  });

  it('툴명을 함께 보인다', async () => {
    renderScreen();

    expect(within(await rowOf('TL-01')).getByText('TL-01 툴')).toBeInTheDocument();
  });

  /*
   * ⭐ 이 화면의 본론 하나 — 예방보전이 **서로 다른 말**로 선다.
   * 「판정 없음」이 「도래 전」과 같은 말이면 모르는 툴이 정상으로 보이고 그대로 돈다.
   */
  it('예방보전을 네 모양으로 갈라 그린다 — 대상 아님·도래·도래 전·판정 없음', async () => {
    renderScreen();

    expect(within(await rowOf('TL-01')).getByText(t.pm.notRequired)).toBeInTheDocument();
    expect(
      within(await rowOf('TL-02')).getByText(t.pm.dueByAxis(t.pm.axis.shot)),
    ).toBeInTheDocument();
    expect(
      within(await rowOf('TL-03')).getByText(t.pm.dueByAxis(t.pm.axis.date)),
    ).toBeInTheDocument();
    expect(within(await rowOf('TL-04')).getByText(t.pm.beforeDue)).toBeInTheDocument();
    expect(within(await rowOf('TL-05')).getByText(t.pm.unknown)).toBeInTheDocument();
  });

  it('「판정 없음」과 「도래 전」은 다른 말이다', () => {
    expect(t.pm.unknown).not.toBe(t.pm.beforeDue);
    expect(t.pm.notRequired).not.toBe(t.pm.beforeDue);
  });

  /* ⭐ 판정은 서버가 한다 — 축이 둘이고 타발수는 화면이 가진 값이 아니다. */
  it('도래 판정을 화면이 다시 세지 않는다 — 서버가 준 값을 그대로 그린다', async () => {
    renderScreen({
      respondTools: () =>
        jsonResponse(
          toolsResponse([
            /* 누계가 적정에 한참 못 미쳐도 서버가 도래라 하면 도래다. */
            makeTool(7101, 'TL-11', {
              pmTriggerTypeCode: 'SHOT',
              pmDue: true,
              pmDueAxisCode: 'SHOT',
              guaranteedShotCount: 900_000,
              currentShotCount: 10,
              availableShotCount: 899_990,
              shotUsageRatio: 0.001,
            }),
          ]),
        ),
    });

    expect(
      within(await rowOf('TL-11')).getByText(t.pm.dueByAxis(t.pm.axis.shot)),
    ).toBeInTheDocument();
  });

  it('사용 가능 타수를 세 자리마다 끊어 보인다', async () => {
    renderScreen();

    expect(within(await rowOf('TL-01')).getByText('371,600')).toBeInTheDocument();
  });

  /* 적정타수를 넘겨 쓰면 사용 가능 타수가 음수다 — 감추지 않는다. */
  it('사용 가능 타수가 음수면 음수로 보인다', async () => {
    renderScreen();

    expect(within(await rowOf('TL-02')).getByText('-2,500')).toBeInTheDocument();
  });

  /*
   * ⛔ **없는 값을 0 으로 채우지 않는다.** 사용 가능 타수 0 은 「다 썼다」는 사실이라
   * 예방보전이 즉시 도래한 것처럼 보인다.
   * ⭐ 못 세는 이유가 「적정타수가 비어서」이면 그렇게 말한다 — 채우면 풀리는 것이다.
   */
  it('적정타수가 비면 「적정타수 미입력」으로 그린다', async () => {
    renderScreen();

    const row = within(await rowOf('TL-04'));

    expect(row.getAllByText(t.shots.guaranteedMissing)).toHaveLength(2);
    expect(row.queryByText('0')).not.toBeInTheDocument();
  });

  it('적정타수는 있는데 셈이 안 오면 「산출 불가」로 그린다', async () => {
    renderScreen();

    const row = within(await rowOf('TL-05'));

    expect(row.getAllByText(t.shots.notCalculable)).toHaveLength(2);
    expect(row.queryByText(t.shots.guaranteedMissing)).not.toBeInTheDocument();
  });

  it('사용 가능 타수 0 은 0 으로 보인다 — 「산출 불가」가 아니다', async () => {
    renderScreen();

    const row = within(await rowOf('TL-06'));

    expect(row.getByText('0')).toBeInTheDocument();
    expect(row.queryByText(t.shots.notCalculable)).not.toBeInTheDocument();
  });

  it('초과율을 소수 한 자리까지 보인다', async () => {
    renderScreen();

    expect(within(await rowOf('TL-02')).getByText(t.shots.percent('102.5'))).toBeInTheDocument();
  });

  /* 적정타수를 다 쓴 것은 수치 자체가 말하되, 눈에 먼저 띄게 한다. */
  it('적정타수를 다 쓴 초과율은 글자로 짚어 준다', async () => {
    renderScreen();

    expect(within(await rowOf('TL-02')).getByText(t.shots.percent('102.5'))).toHaveClass(
      'figure-alert',
    );
    expect(within(await rowOf('TL-01')).getByText(t.shots.percent('25.7'))).not.toHaveClass(
      'figure-alert',
    );
  });

  it('운용상태 코드를 이름으로 푼다', async () => {
    renderScreen();

    expect(within(await rowOf('TL-01')).getByText('사용중')).toBeInTheDocument();
    expect(within(await rowOf('TL-06')).getByText('폐기')).toBeInTheDocument();
  });

  it('코드 그룹을 이름으로 부른다 — 정수 식별자를 싣지 않는다', async () => {
    const { codeValueSent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });

    const groups = codeValueSent.map((url) => url.searchParams.get('codeGroupCode'));

    expect(groups).toContain('EQUIPMENT_STATUS');
    /* ⛔ 사용 중지된 값까지 받는다 — 빼면 그 값을 가진 자료의 이름이 코드로 떨어진다. */
    expect(codeValueSent.every((url) => url.searchParams.get('includeInactive') === 'true')).toBe(
      true,
    );
    /* ⛔ 도구 유형을 서버에 묻는다 — 상수로 돌아가면 값이 있어도 등록이 막힌다(#52). */
    expect(groups).toContain('TOOL_TYPE');
    expect(codeValueSent.every((url) => url.searchParams.get('codeGroupId') === null)).toBe(true);
  });

  it('이름을 못 푸는 상태 코드는 코드를 그대로 보인다', async () => {
    renderScreen({
      respondTools: () =>
        jsonResponse(toolsResponse([makeTool(7009, 'TL-09', { statusCode: 'MYSTERY' })])),
    });

    expect(within(await rowOf('TL-09')).getByText('MYSTERY')).toBeInTheDocument();
  });

  /*
   * ⛔ 이름 풀이표를 `isActive` 로 거르면 **쓰지 않기로 한 코드값을 가진 툴의 이름이 사라진다.**
   * 좁힘은 «고를 목록» 한 자리에만 건다.
   */
  it('쓰지 않기로 한 상태 코드도 이름으로 푼다', async () => {
    renderScreen({
      respondTools: () =>
        jsonResponse(toolsResponse([makeTool(7010, 'TL-10', { statusCode: 'RETIRED_CODE' })])),
    });

    expect(within(await rowOf('TL-10')).getByText('쓰지 않는 상태')).toBeInTheDocument();
  });

  it('상태 코드의 이름이 비면 코드를 그대로 보인다', async () => {
    renderScreen({
      respondTools: () =>
        jsonResponse(toolsResponse([makeTool(7012, 'TL-12', { statusCode: 'BLANK_NAME' })])),
      respondCodeValues: () =>
        jsonResponse(codeValuesResponse([makeCodeValue('BLANK_NAME', '   ')])),
    });

    expect(within(await rowOf('TL-12')).getByText('BLANK_NAME')).toBeInTheDocument();
  });

  /* ⭐ 건수는 서버가 센 전체다 — 한 쪽에 다 담기지 않아도 받은 줄 수로 세지 않는다. */
  it('결과 건수를 서버가 센 전체로 보인다', async () => {
    renderScreen({
      respondTools: () =>
        jsonResponse({
          ...toolsResponse([makeTool(7015, 'TL-15')]),
          page: { page: 1, size: 50, total: 1200 },
        }),
    });

    /* 목록 제목 줄의 건수 — 받은 줄 수(1)가 아니라 전체(1200)다(#350). */
    expect(
      await within(listPane()).findByText(messages.common.paneList.count(1200)),
    ).toBeInTheDocument();
  });

  /*
   * ⭐ 체크칸 셋은 「추가 필터」라는 **이름 붙은 한 무리**다 — 검색칸 밑에 붙어 검색의 일부로
   *   읽히지 않게, 상자 대신 이름으로 묶었다(사용자 지정). 보이는 칸은 셋이라(C-6) 정렬과 함께
   *   「조건 더보기」에 접히고, 건수는 접어도 표 위에 남는다.
   */
  it('정렬과 「추가 필터」 체크칸 셋은 조건 더보기 안에 있고 건수는 늘 보인다', async () => {
    const { user } = renderScreen();

    expect(await within(listPane()).findByText(messages.common.paneList.count(6))).toBeVisible();
    expect(within(filterBox()).queryByRole('group', { name: t.filters.extraLabel })).toBeNull();
    expect(within(filterBox()).queryByRole('combobox', { name: t.filters.sortLabel })).toBeNull();

    await openMore(user);

    const group = within(filterBox()).getByRole('group', { name: t.filters.extraLabel });
    expect(within(group).getAllByRole('checkbox')).toHaveLength(3);
    expect(within(filterBox()).getByRole('combobox', { name: t.filters.sortLabel })).toBeVisible();
  });

  /*
   * ⭐ 등록·올리기는 조회 조건이 아니다 — 조회·초기화와 한 무리에 섞이면 「무엇을 누르면 목록이
   *   바뀌는가」가 흐려진다. 두 무리가 서로 다른 자리에 선다.
   */
  it('관리 액션을 조회 액션과 다른 자리에 둔다', async () => {
    renderScreen();

    const search = await within(filterBox()).findByRole('button', { name: messages.common.search });
    const add = screen.getByRole('button', { name: t.actions.addToolTarget });
    const upload = within(filterBox()).getByRole('button', { name: t.actions.importTools });

    /* 한 건 추가는 목록 제목 줄 「+ 툴」, 엑셀 올리기는 조회 줄 구분선 너머(사용자 결정 2026-12-05). */
    expect(filterBox().contains(add)).toBe(false);
    expect(upload.parentElement).not.toBe(search.parentElement);
  });

  /*
   * ⭐ 값이 아니라 «값이 없는 사유»는 흐린 글자로 — 실제 수치가 먼저 읽히게 한다.
   * ⛔ 두 사유를 한 말로 합치지 않는다 — 적정타수를 채우면 풀리는 것과 그렇지 않은 것이다.
   */
  it('수치가 없는 사유는 흐린 글자로 보이고 뜻은 그대로 남긴다', async () => {
    renderScreen({
      respondTools: () =>
        jsonResponse(
          toolsResponse([
            makeTool(7016, 'TL-16', {
              guaranteedShotCount: null,
              availableShotCount: null,
              shotUsageRatio: null,
            }),
            makeTool(7017, 'TL-17', { guaranteedShotCount: 1000, shotUsageRatio: null }),
          ]),
        ),
    });

    const missing = within(await rowOf('TL-16')).getAllByText(t.shots.guaranteedMissing);
    const notCalculable = within(await rowOf('TL-17')).getAllByText(t.shots.notCalculable);

    expect(missing.every((cell) => cell.classList.contains('tool-master-figure-missing'))).toBe(
      true,
    );
    expect(
      notCalculable.every((cell) => cell.classList.contains('tool-master-figure-missing')),
    ).toBe(true);
  });

  it('도구 유형을 서버 공통코드의 이름으로 보인다', async () => {
    renderScreen();

    expect(within(await rowOf('TL-01')).getByText('금형')).toBeInTheDocument();
  });

  /* ⛔ 「알 수 없음」으로 덮지 않는다 — 무엇이 걸려 있는지조차 사라지면 고칠 값을 못 찾는다. */
  it('도구 유형은 이름을 못 풀면 코드를 그대로 보인다', async () => {
    renderScreen({
      respondTools: () =>
        jsonResponse(toolsResponse([makeTool(7013, 'TL-13', { toolTypeCode: 'MYSTERY' })])),
    });

    expect(within(await rowOf('TL-13')).getByText('MYSTERY')).toBeInTheDocument();
  });

  /*
   * ⭐ 「미사용 포함」을 켜면 **그 조건이 무엇을 데려왔는지 알 수 있어야 한다.**
   * 표식이 없으면 미사용 툴이 쓰는 툴과 같은 모양으로 서고, 조건이 아무 뜻도 갖지 못한다.
   */
  it('미사용 툴은 이름 옆에 「미사용」 라벨을 붙인다', async () => {
    renderScreen();

    expect(within(await rowOf('TL-06')).getByText('TL-06 툴')).toBeInTheDocument();
    expect(within(await rowOf('TL-06')).getByText('미사용')).toBeInTheDocument();
    expect(within(await rowOf('TL-01')).getByText('TL-01 툴')).toBeInTheDocument();
    expect(within(await rowOf('TL-01')).queryByText('미사용')).not.toBeInTheDocument();
  });

  /*
   * **좁힘은 «고를 목록» 한 자리에만 건다** — 받아 오는 자리에는 걸지 않는다.
   * 문 닫은 공장에 매인 툴을 열었을 때 선택칸이 비어 보이지 않으려면 이름이 있어야 한다.
   */
  it('공장을 받아 올 때 문 닫은 것까지 함께 받는다', async () => {
    const { plantSent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });

    expect(plantSent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
  });

  /*
   * 공장은 **거르는 축으로 남기고** 표에 칸은 두지 않는다 — 조회 줄의 공장 칸이 이름으로 말한다.
   * 보이는 칸의 값은 칩으로 겹쳐 적지 않는다(C-6).
   */
  it('고른 공장은 조회 줄의 칸이 이름으로 말하고 칩으로 겹쳐 적지 않는다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await user.click(within(filterBox()).getByRole('combobox', { name: t.fields.plant }));
    await user.click(await screen.findByRole('option', { name: '제2공장' }));
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.search }));

    expect(within(filterBox()).getByRole('combobox', { name: t.fields.plant })).toHaveTextContent(
      '제2공장',
    );
    expect(
      within(filterBox()).queryByRole('button', {
        name: messages.common.filterMore.remove('공장'),
      }),
    ).toBeNull();
    expect(within(filterBox()).queryByText(/공장: /)).toBeNull();
  });

  /* 좁힘은 «고를 목록» 한 자리에만 건다 — 이름 풀이와 고를 목록이 다른 규율을 쓴다. */
  it('문 닫은 공장은 고를 목록에 내지 않는다', async () => {
    const { user } = renderScreen({
      respondPlants: () => jsonResponse(plantsResponse([...plantItems, closedPlant])),
    });

    await screen.findByRole('cell', { name: 'TL-01' });
    await user.click(within(filterBox()).getByRole('combobox', { name: t.fields.plant }));

    expect(await screen.findByRole('option', { name: '제1공장' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /제3공장/ })).not.toBeInTheDocument();
  });
});

describe('W-05-13 툴 마스터 — 조회 조건', () => {
  it('검색어를 서버 조건으로 싣는다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await user.type(within(filterBox()).getByLabelText(t.filters.searchLabel), '프레스{Enter}');

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('프레스');
    });
  });

  it('공장을 서버 조건으로 싣는다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await user.click(within(filterBox()).getByRole('combobox', { name: t.fields.plant }));
    await user.click(await screen.findByRole('option', { name: '제2공장' }));
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('plantId')).toBe('12');
    });
  });

  /* ⭐ **거르는 일을 서버가 한다** — 받아 온 것만 거르면 잘린 쪽이 없는 것처럼 보인다. */
  it('적정타수 없는 것만 조건을 서버로 보낸다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(
      within(filterBox()).getByRole('checkbox', { name: t.filters.guaranteedMissingOnly }),
    );

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('guaranteedShotCountMissing')).toBe('true');
    });
  });

  it('예방보전 도래만 조건을 서버로 보낸다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBe('true');
    });
  });

  /* ⛔ 끈 조건을 거짓으로 실으면 서버 기본값과 다툰다 — 뺀다. */
  it('끈 조건은 아예 싣지 않는다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });

    expect(sent.at(-1)?.searchParams.get('guaranteedShotCountMissing')).toBeNull();
    expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBeNull();
  });

  it('처음에는 사용 중인 것만 조회한다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });

    expect(sent.at(-1)?.searchParams.get('includeInactive')).toBe('false');
  });

  it('미사용 포함을 켜면 조건이 함께 나간다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(
      within(filterBox()).getByRole('checkbox', { name: messages.common.includeInactive }),
    );

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
    });
  });

  it('처음 차례는 코드 순이다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });

    expect(sent.at(-1)?.searchParams.get('sort')).toBe('CODE');
  });

  /* 정렬은 목록을 좁히지 않는다 — 모아서 적용할 이유가 없어 고르는 즉시 나간다. */
  it('정렬을 고르면 곧바로 서버 조건이 바뀐다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('combobox', { name: t.filters.sortLabel }));
    await user.click(await screen.findByRole('option', { name: t.filters.sort.shotUsageDesc }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('sort')).toBe('SHOT_USAGE_DESC');
    });
  });

  /*
   * ⛔ **모아서 내는 조건이 즉시 적용된 조건을 되돌리면 안 된다.**
   * 검색칸은 「조회」를 눌러야 나가고 체크칸은 바꾸는 즉시 나간다 — 두 축이 한 벌을 공유하면
   * 나중에 누른 쪽이 앞서 켠 것을 조용히 끈다(client#314 에서 실제로 났던 결함).
   */
  it('도래만을 켠 뒤 검색어로 조회해도 도래만이 유지된다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBe('true');
    });

    await user.type(within(filterBox()).getByLabelText(t.filters.searchLabel), '프레스');
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('프레스');
    });
    expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBe('true');
    expect(within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly })).toBeChecked();
  });

  /* 정렬도 같은 축이다 — 「조회」가 앞서 고른 차례를 되돌리면 안 된다. */
  it('정렬을 바꾼 뒤 검색어로 조회해도 정렬이 유지된다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('combobox', { name: t.filters.sortLabel }));
    await user.click(await screen.findByRole('option', { name: t.filters.sort.nextPmAsc }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('sort')).toBe('NEXT_PM_ASC');
    });

    await user.type(within(filterBox()).getByLabelText(t.filters.searchLabel), '프레스{Enter}');

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('프레스');
    });
    expect(sent.at(-1)?.searchParams.get('sort')).toBe('NEXT_PM_ASC');
  });

  /* 보이는 칸(검색 · 공장 · 유형)의 값은 칸이 말한다 — 칩은 접힌 칸에 걸린 조건만 알린다(C-6). */
  it('접힌 체크칸에 걸린 조건만 칩이 되고, 펼치면 칩을 거둔다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await user.type(within(filterBox()).getByLabelText(t.filters.searchLabel), '프레스{Enter}');
    await openMore(user);
    await user.click(within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly }));

    /* 펼쳐 있으면 칸에 값이 보이므로 칩이 없다. */
    expect(
      within(filterBox()).queryByRole('button', { name: t.filters.chipRemovePmDue }),
    ).toBeNull();

    await user.click(
      within(filterBox()).getByRole('button', { name: messages.common.filterMore.close }),
    );

    expect(
      await within(filterBox()).findByRole('button', { name: t.filters.chipRemovePmDue }),
    ).toBeInTheDocument();
    /* 검색어는 보이는 칸이라 칩이 없다 — 칩은 하나뿐이다. */
    expect(within(filterBox()).getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(1);
  });

  it('칩으로 도래만 조건을 거둔다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly }));
    await user.click(
      within(filterBox()).getByRole('button', { name: messages.common.filterMore.close }),
    );

    await user.click(await screen.findByRole('button', { name: t.filters.chipRemovePmDue }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBeNull();
    });
  });

  /*
   * ⛔ **아직 적용하지 않은 입력도 초기화가 거둬야 한다.**
   * 적용된 값을 보고 칸을 맞추는 것만으로는 부족하다 — 적용된 값이 이미 비어 있으면
   * 「달라진 것이 없다」가 되어 칸에 남은 낱말을 아무도 지우지 않는다(client#316 계열).
   */
  it('초기화는 처음 값과 달라진 것이 있을 때만 보인다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    expect(within(filterBox()).queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.type(within(filterBox()).getByLabelText(t.filters.searchLabel), '프');

    expect(within(filterBox()).getByRole('button', { name: messages.common.reset })).toBeVisible();
  });

  it('적용하지 않은 입력도 초기화가 거둔다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });

    const box = within(filterBox()).getByLabelText(t.filters.searchLabel);
    await user.type(box, '프레스');
    expect(box).toHaveValue('프레스');

    await user.click(within(filterBox()).getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(box).toHaveValue('');
    });
  });

  it('초기화는 즉시 적용된 조건까지 되돌린다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBe('true');
    });

    await user.click(within(filterBox()).getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('pmDueOnly')).toBeNull();
    });
    expect(
      within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly }),
    ).not.toBeChecked();
  });
});

describe('W-05-13 툴 마스터 — 빈 상태와 실패', () => {
  it('아무것도 없으면 등록을 권한다', async () => {
    renderScreen({ respondTools: () => jsonResponse(toolsResponse([])) });

    expect(await screen.findByText(t.empty.noneTitle)).toBeInTheDocument();
  });

  /* 조건이 걸려 있으면 「없다」가 아니라 「조건에 맞는 것이 없다」다 — 할 일이 다르다. */
  it('조건이 걸려 있으면 조건을 줄이라고 말한다', async () => {
    const { user } = renderScreen({
      respondTools: (request) =>
        jsonResponse(
          toolsResponse(
            new URL(request.url).searchParams.get('pmDueOnly') === null ? toolItems : [],
          ),
        ),
    });

    await screen.findByRole('cell', { name: 'TL-01' });
    await openMore(user);
    await user.click(within(filterBox()).getByRole('checkbox', { name: t.filters.pmDueOnly }));

    expect(await screen.findByText(t.empty.noMatchTitle)).toBeInTheDocument();
  });

  it('조회가 실패하면 다시 시도할 자리를 준다', async () => {
    renderScreen({ respondTools: () => jsonResponse({ message: '서버 오류' }, { status: 500 }) });

    expect(await screen.findByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });

  /* ⭐ 「다시 시도」를 누르면 실제로 다시 나가야 한다 — 누를 자리만 있으면 안 된다(G-23). */
  it('「다시 시도」가 조회를 다시 낸다', async () => {
    const { user, sent } = renderScreen({
      respondTools: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await user.click(await screen.findByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(sent.length).toBeGreaterThan(1);
    });
  });

  /* 권한 부족은 다시 시도해도 같은 답이 온다 — 누를 자리를 두지 않는다(G-23). */
  it('권한이 없으면 다시 시도를 권하지 않는다', async () => {
    renderScreen({ respondTools: () => jsonResponse({ message: '권한 없음' }, { status: 403 }) });

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  /*
   * 목록은 서버가 쪽으로 나눠 준다(사용자 지시 2026-12-11) — 「전체 N건 중 M건을 표시합니다」 잘림 안내 대신 쪽 이동이 선다.
   */
  it('전체가 받은 건수보다 많아도 잘림 안내를 세우지 않고 쪽 이동을 세운다', async () => {
    renderScreen({
      respondTools: () => jsonResponse({ items: toolItems, page: pageOf(toolItems, 99) }),
    });

    await screen.findByRole('cell', { name: 'TL-01' });
    expect(screen.queryByText(/조건을 좁혀 조회하세요/)).not.toBeInTheDocument();
    expect(within(listPane()).getByRole('button', { name: '다음' })).toBeInTheDocument();
  });

  it('처음에는 첫 쪽 20건을 묻는다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('cell', { name: 'TL-01' });
    expect(sent.at(-1)?.searchParams.get('page')).toBe('1');
    expect(sent.at(-1)?.searchParams.get('size')).toBe('20');
  });

  it('다음 쪽을 누르면 그 쪽을 서버에 묻는다', async () => {
    const { user, sent } = renderScreen({
      respondTools: (request) => {
        const page = Number(new URL(request.url).searchParams.get('page'));
        return jsonResponse({ items: toolItems, page: { page, size: 20, total: 45 } });
      },
    });

    await screen.findByRole('cell', { name: 'TL-01' });
    await user.click(within(listPane()).getByRole('button', { name: '다음' }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('page')).toBe('2');
    });
  });

  it('조건을 바꿔 조회하면 첫 쪽으로 돌아간다', async () => {
    const { user, sent } = renderScreen({
      respondTools: (request) => {
        const page = Number(new URL(request.url).searchParams.get('page'));
        return jsonResponse({ items: toolItems, page: { page, size: 20, total: 45 } });
      },
    });

    await screen.findByRole('cell', { name: 'TL-01' });
    await user.click(within(listPane()).getByRole('button', { name: '다음' }));
    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('page')).toBe('2');
    });

    await user.type(within(filterBox()).getByLabelText(t.filters.searchLabel), 'TL{Enter}');

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('TL');
    });
    expect(sent.at(-1)?.searchParams.get('page')).toBe('1');
  });

  it('선택 목록을 못 불러오면 그 사실을 밝힌다', async () => {
    const { user } = renderScreen({
      respondPlants: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    expect(await screen.findByText(t.optionsLoadFailed)).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'TL-01' }));

    expect(statusValue(t.fields.plant)).toHaveTextContent(messages.common.reference.failed);
    expect(statusValue(t.fields.plant)).not.toHaveTextContent('11');
  });

  it('선택 목록이 잘리면 그 사실을 밝힌다', async () => {
    renderScreen({
      respondPlants: () => jsonResponse({ items: plantItems, page: pageOf(plantItems, 99) }),
    });

    expect(await screen.findByText(t.optionsTruncated)).toBeInTheDocument();
  });
});

/** 지금 떠 있는 폼 창. 필터 바에도 같은 이름의 선택칸이 있어 **범위를 좁혀 찾는다.** */
const formDialog = () => screen.getByRole('dialog');

/** 오른쪽 상세 구획(입고 관리 짜임 · 2026-12-11). */
const detailPane = () => screen.getByRole('region', { name: t.detail.title });

/** 상세 격자 표에서 이름 옆 값 칸. */
const statusValue = (label: string): HTMLElement => {
  const term = within(detailPane()).getByText(label, { selector: 'dt' });
  return term.nextElementSibling as HTMLElement;
};

/** 목록에서 툴을 골라 상세가 다 설 때까지 기다린다. */
const pickTool = async (user: ReturnType<typeof userEvent.setup>, code: string): Promise<void> => {
  await user.click(await screen.findByRole('button', { name: code }));
  await within(detailPane()).findByRole('button', { name: t.detail.edit });
};

/** 수정 창은 상세 위 [수정]이 연다. */
const openEditOf = async (
  user: ReturnType<typeof userEvent.setup>,
  code: string,
): Promise<void> => {
  await pickTool(user, code);
  await user.click(within(detailPane()).getByRole('button', { name: t.detail.edit }));
  await screen.findByRole('dialog', { name: t.form.editTitle });
};

const openCreate = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await screen.findByRole('cell', { name: 'TL-01' });
  await user.click(screen.getByRole('button', { name: t.actions.addToolTarget }));
  await screen.findByRole('dialog', { name: t.form.createTitle });
};

describe('W-05-13 툴 마스터 — 등록·수정 창', () => {
  it('상세 위 [수정]을 누르면 수정 창이 열린다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-01');

    expect(screen.getByRole('textbox', { name: /툴코드/ })).toHaveValue('TL-01');
  });

  /*
   * 줄 아무 곳이나 눌러 고르면 오른쪽 상세에 선다 — 창은 열리지 않는다(입고 관리 짜임 · 2026-12-11).
   * 고른 줄을 다시 누르면 푼다(사용자 지시 2026-11-27 · #360).
   */
  it('줄의 빈 칸을 눌러도 고르고 상세가 서며, 고른 줄을 다시 누르면 풀린다', async () => {
    const { user } = renderScreen();

    expect(within(detailPane()).getByText(t.detail.notSelectedTitle)).toBeInTheDocument();

    await user.click(within(await rowOf('TL-01')).getByText('TL-01 툴'));
    await within(detailPane()).findByRole('button', { name: t.detail.edit });
    expect(screen.getByRole('button', { name: 'TL-01' })).toHaveAttribute('aria-current', 'true');
    expect(statusValue(t.fields.toolCode)).toHaveTextContent('TL-01');
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(within(await rowOf('TL-01')).getByText('TL-01 툴'));
    expect(screen.getByRole('button', { name: 'TL-01' })).not.toHaveAttribute('aria-current');
    expect(within(detailPane()).getByText(t.detail.notSelectedTitle)).toBeInTheDocument();
  });

  it('툴 등록을 누르면 빈 창이 열린다', async () => {
    const { user } = renderScreen();

    await openCreate(user);

    expect(screen.getByRole('textbox', { name: /툴코드/ })).toHaveValue('');
  });

  /* 계약의 기본값이고, 금형이 아닌 도구도 하나로 센다. */
  it('등록 창의 캐비티 수는 1 로 시작한다', async () => {
    const { user } = renderScreen();

    await openCreate(user);

    expect(screen.getByRole('textbox', { name: /^캐비티 수/ })).toHaveValue('1');
  });

  /*
   * ⛔ **누계 타발수에 입력칸을 만들지 않는다**(스펙 §6). 더하는 것은 툴 사용실적 입력이고
   * 되돌리는 것은 툴 예방보전 실적 등록이다 — 여기서 고칠 수 있으면 실적과 마스터가 어긋난다.
   */
  it('누계 타발수는 고칠 수 없고 상세에 값으로 선다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-01');

    expect(
      screen.queryByRole('textbox', { name: new RegExp(t.fields.currentShotCount) }),
    ).not.toBeInTheDocument();
    expect(statusValue(t.fields.currentShotCount)).toHaveTextContent('128,400');
  });

  /* 마지막 시행일도 같다 — 예방보전 실적 등록이 정한다(스펙 §6). */
  it('마지막 예방보전일은 고칠 수 없고 상세에 값으로 선다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-03');

    expect(
      screen.queryByRole('textbox', { name: new RegExp(t.fields.lastPmDate) }),
    ).not.toBeInTheDocument();
    expect(statusValue(t.fields.lastPmDate)).toHaveTextContent('2026-01-02');
    expect(statusValue(t.fields.lastPmDate)).toBeInTheDocument();
  });

  /* ⛔ 없는 값을 빈칸으로 두면 「없다」와 「아직 안 불러왔다」가 같은 모양이 된다(G-9). */
  it('마지막 예방보전일이 없으면 「—」로 밝힌다', async () => {
    const { user } = renderScreen();

    await pickTool(user, 'TL-01');

    expect(statusValue(t.fields.lastPmDate)).toHaveTextContent('—');
  });

  /* 보기만 하는 값은 상세 구획이 맡는다 — 창에 「현재 상태」를 또 두지 않는다(같은 값이 두 번 선다). */
  it('수정 창에는 「현재 상태」 구획이 없고 운용상태는 상세가 이름으로 보인다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-01');

    expect(screen.queryByRole('region', { name: t.form.sections.status })).not.toBeInTheDocument();
    expect(statusValue(t.fields.status)).toHaveTextContent('사용중');
  });

  /* 「금형에만 적용됩니다.」 도움말은 걷었다(사용자 지시 2026-11-27 · #360) — 칸은 그대로 필수다. */
  it('금형이 아닌 유형에서도 캐비티 수 칸에 도움말이 붙지 않는다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-01');

    expect(screen.getByRole('textbox', { name: /^캐비티 수/ })).toBeInTheDocument();
    expect(screen.queryByText('금형에만 적용됩니다.')).toBeNull();
  });

  it('사용 가능 타수와 초과율을 상세에서도 셈한 대로 보인다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-04');

    expect(statusValue(t.fields.availableShotCount)).toHaveTextContent(t.shots.guaranteedMissing);
    expect(statusValue(t.fields.shotUsageRatio)).toHaveTextContent(t.shots.guaranteedMissing);
  });

  /*
   * ⭐ **참조 건수가 0인데도 코드가 잠긴다**(스펙 §6). 참조 0은 「시스템 안에서 아무도 안 쓴다」
   * 이지 「현장에 아무것도 없다」가 아니다 — 라벨이 이미 나가 있으면 코드를 바꿀 수 없다.
   */
  it('라벨이 발행됐으면 참조 0이어도 코드를 잠근다', async () => {
    const { user } = renderScreen({
      respondDetail: () =>
        jsonResponse(
          toolDetail(toolNotRequired, { editability: labelIssuedCode, labelIssueCount: 2 }),
          { headers: { ETag: '9' } },
        ),
    });

    await openEditOf(user, 'TL-01');

    expect(screen.getByRole('textbox', { name: /툴코드/ })).toBeDisabled();
    /* 칸 이름 옆 「변경 불가」 라벨은 두지 않는다(omf-all-around#360) — 사유는 숨긴 설명으로만. */
    expect(screen.queryByText('변경 불가')).toBeNull();
    expect(screen.getByRole('textbox', { name: /툴코드/ })).toHaveAccessibleDescription(
      messages.editability.labelIssued(null),
    );
  });

  /* 잠금 사유 문구만으로는 「몇 장이 현장에 나가 있는가」를 알 수 없다. */
  it('발행한 라벨 회차를 밝힌다', async () => {
    const { user } = renderScreen({
      respondDetail: () =>
        jsonResponse(
          toolDetail(toolNotRequired, { editability: labelIssuedCode, labelIssueCount: 2 }),
          { headers: { ETag: '9' } },
        ),
    });

    await openEditOf(user, 'TL-01');

    expect(statusValue(t.fields.labelIssueCount)).toHaveTextContent(t.form.labelIssued(2));
  });

  it('참조가 있어도 코드를 잠그고 건수를 밝힌다', async () => {
    const { user } = renderScreen({
      respondDetail: () =>
        jsonResponse(toolDetail(toolNotRequired, { editability: referencedCode }), {
          headers: { ETag: '9' },
        }),
    });

    await openEditOf(user, 'TL-01');

    expect(screen.getByRole('textbox', { name: /툴코드/ })).toBeDisabled();
    /* 칸 이름 옆 「변경 불가」 라벨은 두지 않는다(omf-all-around#360) — 사유는 숨긴 설명으로만. */
    expect(screen.queryByText('변경 불가')).toBeNull();
    expect(screen.getByRole('textbox', { name: /툴코드/ })).toHaveAccessibleDescription(
      messages.editability.referenced(3),
    );
  });

  /* 공장을 옮기는 것은 자산을 옮기는 일이라 이 화면의 일이 아니다 — 계약도 받지 않는다. */
  it('수정에서는 공장을 고르지 않고 읽는다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-01');

    expect(within(formDialog()).queryByRole('combobox', { name: /공장/ })).not.toBeInTheDocument();
    /* 공장은 오른쪽 상세가 글자로 보인다. */
    expect(statusValue(t.fields.plant)).toHaveTextContent('제1공장');
  });

  /*
   * ⭐ 비어 있는 필수 칸은 저장 전에도 빨간 테두리로 보인다(사용자 지정) — 채우면 사라진다.
   *   문구는 여전히 저장 때 검증이 낸다.
   */
  it('비어 있는 필수 칸을 표시하고 채우면 거둔다', async () => {
    const { user } = renderScreen();

    await openCreate(user);

    const name = screen.getByRole('textbox', { name: /툴명/ });
    const type = within(formDialog()).getByRole('combobox', { name: /도구 유형/ });

    expect(name.closest('.tool-form-empty-required')).not.toBeNull();
    expect(type).toHaveAttribute('aria-invalid', 'true');

    await user.type(name, '신규 금형');
    await user.click(type);
    await user.click(await screen.findByRole('option', { name: '금형' }));

    expect(name.closest('.tool-form-empty-required')).toBeNull();
    expect(type).not.toHaveAttribute('aria-invalid', 'true');
  });

  /* ⭐ 선택칸의 * 도 공용 필수 표시(빨강)를 입는다 — 빠져 있어 흰색으로 보였다. */
  it('선택칸의 필수 표시가 공용 빨강 표식을 입는다', async () => {
    const { user } = renderScreen();

    await openCreate(user);

    const typeLabel = within(formDialog()).getByText(t.fields.toolType, { selector: 'label' });

    expect(typeLabel.nextElementSibling).toHaveClass('required-mark');
  });

  it('등록에서는 공장을 고른다', async () => {
    const { user } = renderScreen();

    await openCreate(user);

    expect(within(formDialog()).getByRole('combobox', { name: /공장/ })).toBeInTheDocument();
  });

  /* 등록에는 아직 실적도 상태도 없다 — 빈 읽기 전용 칸을 늘어놓지 않는다. */
  it('등록 창에는 읽기 전용 칸을 그리지 않는다', async () => {
    const { user } = renderScreen();

    await openCreate(user);

    expect(screen.queryByLabelText(t.fields.currentShotCount)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t.fields.lastPmDate)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t.fields.labelIssueCount)).not.toBeInTheDocument();
  });
});

describe('W-05-13 툴 마스터 — 예방보전 주기 짝', () => {
  /* 감추지 않고 잠그고 사유를 붙인다(G-2) — 사라진 칸은 「원래 없는 것」과 구분되지 않는다. */
  /*
   * 감추지 않고 잠근다(G-2) — 사라진 칸은 「원래 없는 것」과 구분되지 않는다. 잠긴 까닭은 글로
   * 쓰지 않고 잠긴 칸의 모양으로 전한다(사용자 지정 2026-09-22).
   */
  it('날짜 축을 쓰지 않으면 주기 두 칸을 감추지 않고 잠근다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-01');

    expect(screen.getByRole('textbox', { name: /예방보전 주기 간격/ })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: /예방보전 주기 단위/ })).toBeDisabled();
  });

  it('날짜 축을 고르면 주기 두 칸이 열린다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-01');
    await user.click(screen.getByRole('combobox', { name: /예방보전 판정 기준/ }));
    await user.click(await screen.findByRole('option', { name: t.pmTrigger.date }));

    expect(screen.getByRole('textbox', { name: /예방보전 주기 간격/ })).toBeEnabled();
    expect(screen.getByRole('combobox', { name: /예방보전 주기 단위/ })).toBeEnabled();
    /* 안내 문장 대신 **채울 칸 표식**이 뜬다 — 비어 있는 필수 칸이 된 순간이다(사용자 지정). */
    expect(
      screen
        .getByRole('textbox', { name: /예방보전 주기 간격/ })
        .closest('.tool-form-empty-required'),
    ).not.toBeNull();
  });

  /*
   * ⭐ 상태를 바꾸는 두 액션은 **정보 목록 밖**에 선다 — 목록의 한 항목처럼 읽히지 않게(사용자 지정).
   */
  it('사용 중지·폐기는 상세 격자 표 밖에 선다', async () => {
    const { user } = renderScreen();

    await pickTool(user, 'TL-01');

    const grid = statusValue(t.fields.toolCode).closest('dl');

    expect(grid).not.toBeNull();
    expect(grid).not.toContainElement(
      within(detailPane()).getByRole('button', { name: t.retire.deactivateConfirm }),
    );
  });

  /*
   * ⭐ **적힌 값을 지우지 않는다** — 다시 날짜 축으로 바꾸면 방금 적은 것이 그대로 있어야 한다.
   * 비우는 자리는 보낼 때 하나다(`toToolUpdate`).
   */
  it('축을 바꿔도 적어 둔 주기를 지우지 않는다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-03');
    expect(screen.getByRole('textbox', { name: /예방보전 주기 간격/ })).toHaveValue('6');

    await user.click(screen.getByRole('combobox', { name: /예방보전 판정 기준/ }));
    await user.click(await screen.findByRole('option', { name: t.pmTrigger.none }));

    expect(screen.getByRole('textbox', { name: /예방보전 주기 간격/ })).toHaveValue('6');
  });

  /* 적정타수 칸 아래 안내 문구는 두지 않는다(사용자 지시 · #360) — 비워 두는 것은 종전처럼 막지 않는다. */
  it('적정타수가 비어도 칸 아래 안내 문구를 붙이지 않는다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-04');

    expect(within(formDialog()).getByRole('textbox', { name: /적정타수/ })).toHaveValue('');
    expect(screen.queryByText(/사용 가능 타수와 초과율을 셀 수 없고/u)).not.toBeInTheDocument();
  });

  /*
   * ⭐ **저장된 값이 선택지에 없어도 칸이 비어 보이면 안 된다.** 계약이 좁힌 둘 밖의 단위가
   * 서버 자료에 남아 있을 수 있고, 그때 빼 버리면 사용자가 값이 사라진 줄 알고 다시 고른다 —
   * 원래 값은 그렇게 조용히 바뀐다(W-05-11 에서 브라우저 확인으로 잡혔던 결함과 같은 갈래).
   */
  it('계약 밖 단위가 걸려 있어도 그 값을 보인다', async () => {
    const week = makeTool(7001, 'TL-01', {
      pmTriggerTypeCode: 'DATE',
      pmCycleInterval: 2,
      pmCycleUnitCode: 'WEEK',
    });
    const { user } = renderScreen({
      respondTools: () => jsonResponse(toolsResponse([week])),
      respondDetail: () => jsonResponse(toolDetail(week), { headers: { ETag: '9' } }),
    });

    await openEditOf(user, 'TL-01');

    expect(
      within(formDialog()).getByRole('combobox', { name: /예방보전 주기 단위/ }),
    ).toHaveTextContent('WEEK');
  });

  /* 도구 유형도 같다 — 값 목록이 자리표시뿐이라 저장된 코드는 늘 목록 밖이다. */
  it('도구 유형 선택칸이 서버 공통코드의 이름을 보인다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-01');

    expect(within(formDialog()).getByRole('combobox', { name: /도구 유형/ })).toHaveTextContent(
      '금형',
    );
  });

  /*
   * ⛔ 사용 중지된 유형이 걸린 툴을 열어도 **칸이 비어 보이면 안 된다** — 비면 사용자가 값이
   *    사라진 줄 알고 다시 고르고, 원래 값은 그렇게 조용히 바뀐다.
   */
  it('사용 중지된 도구 유형이 걸려 있어도 그 값을 남긴다', async () => {
    const retired = makeTool(7014, 'TL-14', { toolTypeCode: 'RETIRED_TYPE' });
    const { user } = renderScreen({
      respondTools: () => jsonResponse(toolsResponse([retired])),
      respondDetail: () => jsonResponse(toolDetail(retired), { headers: { ETag: '9' } }),
    });

    await openEditOf(user, 'TL-14');

    expect(within(formDialog()).getByRole('combobox', { name: /도구 유형/ })).toHaveTextContent(
      '쓰지 않는 유형',
    );
  });

  /* ⛔ 계약이 좁힌 두 값만 낸다 — 고를 수 있는데 저장이 안 되는 선택지는 두지 않는다. */
  it('주기 단위 선택지는 계약이 정한 둘뿐이다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-03');
    await user.click(screen.getByRole('combobox', { name: /예방보전 주기 단위/ }));

    const options = await screen.findAllByRole('option');

    expect(options).toHaveLength(2);
    expect(screen.getByRole('option', { name: t.pmCycleUnit.day })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: t.pmCycleUnit.month })).toBeInTheDocument();
  });
});

describe('W-05-13 툴 마스터 — 저장', () => {
  it('등록은 멱등 키만 싣고 잠금 토큰은 싣지 않는다', async () => {
    const { user, writes } = renderScreen();

    await openCreate(user);
    await user.type(screen.getByRole('textbox', { name: /툴코드/ }), 'TL-90');
    await user.type(screen.getByRole('textbox', { name: /툴명/ }), '신규 금형');
    await user.click(within(formDialog()).getByRole('combobox', { name: /공장/ }));
    await user.click(await screen.findByRole('option', { name: '제1공장' }));
    await user.click(within(formDialog()).getByRole('combobox', { name: /도구 유형/ }));
    await user.click(await screen.findByRole('option', { name: '금형' }));
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const request = onlyWrite(writes);

    expect(request.method).toBe('POST');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
    expect(request.headers.get('If-Match')).toBeNull();
    expect(await request.json()).toMatchObject({
      moldCode: 'TL-90',
      plantId: 11,
      cavityCount: 1,
      /* ⛔ 고른 값이 그대로 실린다 — 자리표시자를 실으면 서버가 거절한다(#52). */
      toolTypeCode: 'MOLD',
    });
  });

  /* ⭐ 잠금 토큰은 상세 응답의 ETag 에서 온다 — 목록만으로는 저장을 시작할 수 없다. */
  it('수정은 상세가 준 잠금 토큰을 그대로 싣는다', async () => {
    const { user, writes } = renderScreen();

    await openEditOf(user, 'TL-01');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const request = onlyWrite(writes);

    expect(request.method).toBe('PUT');
    expect(request.headers.get('If-Match')).toBe('9');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
  });

  /* 샷 환산 화면이 툴 목록을 제 키로 들고 있다 — 저장 뒤 함께 무효화한다(omf-all-around#388). */
  it('저장에 성공하면 샷 환산 화면의 툴 목록도 무효화한다(#388)', async () => {
    const { user, queryClient } = renderScreen();
    const moldsKey = ['lookups', 'molds'];
    queryClient.setQueryData(moldsKey, { items: [], page: { page: 1, size: 20, total: 0 } });

    await openEditOf(user, 'TL-01');
    await user.click(screen.getByRole('button', { name: messages.common.save }));
    await screen.findByText(messages.common.saved);

    expect(queryClient.getQueryState(moldsKey)?.isInvalidated).toBe(true);
  });

  it('수정 본문에 공장을 싣지 않는다', async () => {
    const { user, writes } = renderScreen();

    await openEditOf(user, 'TL-01');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    expect(await onlyWrite(writes).json()).not.toHaveProperty('plantId');
  });

  it('코드가 잠겨 있으면 본문에 코드를 싣지 않는다', async () => {
    const { user, writes } = renderScreen({
      respondDetail: () =>
        jsonResponse(toolDetail(toolNotRequired, { editability: labelIssuedCode }), {
          headers: { ETag: '9' },
        }),
    });

    await openEditOf(user, 'TL-01');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    expect(await onlyWrite(writes).json()).not.toHaveProperty('moldCode');
  });

  /* 화면에서 잡을 수 있는 것은 보내기 전에 잡는다 — 헛되이 왕복하지 않는다. */
  it('검증에 걸리면 저장이 나가지 않는다', async () => {
    const { user, writes } = renderScreen();

    await openEditOf(user, 'TL-01');
    await user.clear(screen.getByRole('textbox', { name: /툴명/ }));
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    expect(await screen.findByText(t.validation.required)).toBeInTheDocument();
    expect(writes.length).toBe(0);
  });

  it('고치는 순간 그 칸의 오류가 사라진다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-01');
    await user.clear(screen.getByRole('textbox', { name: /툴명/ }));
    await user.click(screen.getByRole('button', { name: messages.common.save }));
    await screen.findByText(t.validation.required);

    await user.type(screen.getByRole('textbox', { name: /툴명/ }), '새 이름');

    expect(screen.queryByText(t.validation.required)).not.toBeInTheDocument();
  });

  /*
   * ⭐ **서버가 준 오류도 고치는 순간 낡은 말이 된다.** 로컬 검증만 거두면 서버 오류가 칸에
   * 눌어붙어, 사용자가 이미 고친 값을 두고 「이미 쓰는 코드입니다」가 계속 서 있게 된다.
   */
  it('서버가 준 오류도 그 칸을 고치면 사라진다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          {
            errors: [
              { scope: 'field', field: 'moldCode', code: 'DUP', message: '이미 쓰는 코드입니다.' },
            ],
          },
          { status: 400 },
        ),
    });

    await openEditOf(user, 'TL-01');
    await user.click(screen.getByRole('button', { name: messages.common.save }));
    await screen.findByText('이미 쓰는 코드입니다.');

    await user.type(within(formDialog()).getByRole('textbox', { name: /툴코드/ }), '-A');

    expect(screen.queryByText('이미 쓰는 코드입니다.')).not.toBeInTheDocument();
  });

  /* 서버가 준 필드 오류는 그 칸 옆에 선다 — 배너로만 내면 어느 칸을 고쳐야 할지 모른다. */
  it('서버가 준 필드 오류를 그 칸 옆에 낸다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          {
            errors: [
              { scope: 'field', field: 'moldCode', code: 'DUP', message: '이미 쓰는 코드입니다.' },
            ],
          },
          { status: 400 },
        ),
    });

    await openEditOf(user, 'TL-01');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    expect(await screen.findByText('이미 쓰는 코드입니다.')).toBeInTheDocument();
    /* ⭐ **그 칸에 붙었는지까지 본다** — 배너에만 서면 어느 칸을 고쳐야 할지 알 수 없다. */
    expect(within(formDialog()).getByRole('textbox', { name: /툴코드/ })).toBeInvalid();
  });

  /* ⛔ 화면이 모르는 필드명을 버리면 어디에도 표시되지 않는 오류가 생긴다. */
  it('화면이 모르는 필드의 오류는 배너로 올린다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'mysteryField',
                code: 'X',
                message: '알 수 없는 칸이 잘못됐습니다.',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await openEditOf(user, 'TL-01');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    expect(await screen.findByText('알 수 없는 칸이 잘못됐습니다.')).toBeInTheDocument();
    /* 어느 입력칸에도 붙지 않았다 — 붙일 자리가 없는 오류는 배너가 받는다. */
    expect(within(formDialog()).getByRole('textbox', { name: /툴코드/ })).not.toBeInvalid();
  });

  it('저장에 성공하면 창이 닫히고 목록을 다시 읽는다', async () => {
    const { user, sent } = renderScreen();

    await openEditOf(user, 'TL-01');
    const before = sent.length;
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(sent.length).toBeGreaterThan(before);
    });
  });
});

const openRetire = async (
  user: ReturnType<typeof userEvent.setup>,
  code: string,
  action: 'deactivate' | 'dispose',
): Promise<void> => {
  await pickTool(user, code);
  await user.click(
    within(detailPane()).getByRole('button', {
      name: action === 'dispose' ? t.retire.disposeConfirm : t.retire.deactivateConfirm,
    }),
  );
  await screen.findByRole('dialog', {
    name: action === 'dispose' ? t.retire.disposeTitle : t.retire.deactivateTitle,
  });
};

/** 확인 창 — 가장 나중에 열린 창을 고른다. */
const confirmDialog = () => screen.getAllByRole('dialog').at(-1) as HTMLElement;

describe('W-05-13 툴 마스터 — 사용 중지·폐기', () => {
  /* 사용 중지 · 폐기는 상세 위 [수정] 옆에 선다(입고 관리 짜임 · 2026-12-11). 수정 창에는 서지 않는다. */
  it('상세 위에 두 조작이 서고 수정 창에는 서지 않는다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'TL-01');

    expect(
      within(detailPane()).getByRole('button', { name: t.retire.deactivateConfirm }),
    ).toBeEnabled();
    expect(
      within(detailPane()).getByRole('button', { name: t.retire.disposeConfirm }),
    ).toBeEnabled();
    expect(
      within(formDialog()).queryByRole('button', { name: t.retire.deactivateConfirm }),
    ).not.toBeInTheDocument();
  });

  it('등록 창에는 두 조작이 서지 않는다', async () => {
    const { user } = renderScreen();

    await openCreate(user);

    expect(
      within(formDialog()).queryByRole('button', { name: t.retire.deactivateConfirm }),
    ).not.toBeInTheDocument();
  });

  /* 감추지 않고 잠근다(G-2) — 잠긴 단추 아래 까닭 문장은 걷었다(#360). */
  it('이미 중지된 툴은 사용 중지를 잠근다(사유 문장 없음)', async () => {
    const { user } = renderScreen();

    await pickTool(user, 'TL-06');

    expect(
      within(detailPane()).getByRole('button', { name: t.retire.deactivateConfirm }),
    ).toBeDisabled();
    expect(screen.queryByText(t.actionReasons.alreadyInactive)).not.toBeInTheDocument();
  });

  it('이미 폐기된 툴은 폐기를 잠근다(사유 문장 없음)', async () => {
    const { user } = renderScreen();

    await pickTool(user, 'TL-06');

    expect(
      within(detailPane()).getByRole('button', { name: t.retire.disposeConfirm }),
    ).toBeDisabled();
    expect(screen.queryByText(t.actionReasons.alreadyDisposed)).not.toBeInTheDocument();
  });

  /*
   * ⛔ 「받지 못했다」와 「서버에 값이 없다」를 **갈라 말한다** — 사용자가 할 일이 다르다.
   *    앞은 다시 시도하거나 담당자에게 알릴 일이고, 뒤는 공통코드에 값을 등록할 일이다.
   */
  it('도구 유형 값이 0건이면 어디서 등록하는지 말한다', async () => {
    renderScreen({ respondCodeValues: () => jsonResponse(codeValuesResponse([])) });

    expect(await screen.findByText(t.typeOptionsEmpty)).toBeInTheDocument();
  });

  it('도구 유형을 받지 못하면 값이 없다고 말하지 않는다', async () => {
    renderScreen({ respondCodeValues: () => new Response('', { status: 500 }) });

    expect(await screen.findByText(t.optionsLoadFailed)).toBeInTheDocument();
    expect(screen.queryByText(t.typeOptionsEmpty)).not.toBeInTheDocument();
  });

  /* 폐기 코드값이 없으면 이미 폐기된 자산인지 판정할 수 없다 — 판정 없이 열지 않는다. */
  it('자산 상태 값 목록에 폐기 코드가 없으면 폐기를 잠근다', async () => {
    const { user } = renderScreen({
      respondCodeValues: () =>
        jsonResponse(codeValuesResponse([makeCodeValue('IN_SERVICE', '사용중')])),
    });

    await pickTool(user, 'TL-01');

    expect(
      within(detailPane()).getByRole('button', { name: t.retire.disposeConfirm }),
    ).toBeDisabled();
    expect(screen.queryByText(t.actionReasons.disposeUnavailable)).not.toBeInTheDocument();
  });

  /*
   * ⭐ **계약이 시킨 것이다** — 「참조가 있으면 확인 문구에 건수를 함께 보인 뒤 부른다」(B-4).
   * 물리 삭제가 없는 자원이라 그 건수가 판단의 근거다.
   */
  it('확인 창이 참조 건수를 함께 보인다', async () => {
    const { user } = renderScreen({
      respondDetail: () =>
        jsonResponse(toolDetail(toolNotRequired, { editability: referencedCode }), {
          headers: { ETag: '9' },
        }),
    });

    await openRetire(user, 'TL-01', 'deactivate');

    expect(within(confirmDialog()).getByText(t.retire.referenceCount(3))).toBeInTheDocument();
  });

  /* ⛔ 모르는 것을 「없다」로 그리지 않는다(G-9). */
  it('참조 건수를 셀 수 없으면 그렇게 말한다', async () => {
    const { user } = renderScreen({
      respondDetail: () =>
        jsonResponse(
          toolDetail(toolNotRequired, {
            editability: { codeEditable: false, reason: 'NOT_COUNTABLE' },
          }),
          { headers: { ETag: '9' } },
        ),
    });

    await openRetire(user, 'TL-01', 'deactivate');

    expect(within(confirmDialog()).getByText(t.retire.referenceUnknown)).toBeInTheDocument();
  });

  /* 라벨은 시스템 «밖»에 나가 있어 회수할 수 없다 — 참조 건수와 다른 축이다. */
  it('라벨이 나가 있으면 확인 창이 그 사실을 함께 말한다', async () => {
    const { user } = renderScreen({
      respondDetail: () =>
        jsonResponse(
          toolDetail(toolNotRequired, { editability: labelIssuedCode, labelIssueCount: 2 }),
          { headers: { ETag: '9' } },
        ),
    });

    await openRetire(user, 'TL-01', 'dispose');

    expect(within(confirmDialog()).getByText(t.retire.labelIssued(2))).toBeInTheDocument();
    expect(within(confirmDialog()).getByText(t.retire.referenceNone)).toBeInTheDocument();
  });

  it('라벨이 나간 적이 없으면 그 줄을 세우지 않는다', async () => {
    const { user } = renderScreen();

    await openRetire(user, 'TL-01', 'dispose');

    expect(within(confirmDialog()).queryByText(/라벨이/)).not.toBeInTheDocument();
  });

  /* 두 처리의 무게가 다르다 — 창이 한 벌을 굳히면 그 차이가 사라진다. */
  it('두 처리가 서로 다른 말을 한다', async () => {
    const { user } = renderScreen();

    await openRetire(user, 'TL-01', 'deactivate');
    expect(
      within(confirmDialog()).getByText(t.retire.deactivateNotReversibleHere),
    ).toBeInTheDocument();
    expect(
      within(confirmDialog()).queryByText(t.retire.disposeNotReversible),
    ).not.toBeInTheDocument();

    await user.click(within(confirmDialog()).getByRole('button', { name: messages.common.cancel }));
    await user.click(within(detailPane()).getByRole('button', { name: t.retire.disposeConfirm }));
    await screen.findByRole('dialog', { name: t.retire.disposeTitle });

    expect(within(confirmDialog()).getByText(t.retire.disposeNotReversible)).toBeInTheDocument();
  });

  it('사용 중지가 잠금 토큰과 멱등 키를 싣고 나간다', async () => {
    const { user, writes } = renderScreen();

    await openRetire(user, 'TL-01', 'deactivate');
    await user.click(
      within(confirmDialog()).getByRole('button', { name: t.retire.deactivateConfirm }),
    );

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const request = onlyWrite(writes);

    expect(new URL(request.url).pathname).toBe('/mdm/molds/7001:deactivate');
    expect(request.headers.get('If-Match')).toBe('9');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('폐기가 폐기 경로로 나간다', async () => {
    const { user, writes } = renderScreen();

    await openRetire(user, 'TL-01', 'dispose');
    await user.click(
      within(confirmDialog()).getByRole('button', { name: t.retire.disposeConfirm }),
    );

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    expect(new URL(onlyWrite(writes).url).pathname).toBe('/mdm/molds/7001:dispose');
  });

  /* 중지된 툴도 상세에 그대로 남는다 — 이어서 [수정]으로 이름 · 주기를 고칠 수 있다. */
  it('사용 중지 뒤에는 확인 창을 닫고 상세를 남긴다', async () => {
    const { user } = renderScreen();

    await openRetire(user, 'TL-01', 'deactivate');
    await user.click(
      within(confirmDialog()).getByRole('button', { name: t.retire.deactivateConfirm }),
    );

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: t.retire.deactivateTitle }),
      ).not.toBeInTheDocument();
    });
    expect(within(detailPane()).getByRole('button', { name: t.detail.edit })).toBeInTheDocument();
  });

  it('폐기 뒤에는 확인 창을 닫는다', async () => {
    const { user } = renderScreen();

    await openRetire(user, 'TL-01', 'dispose');
    await user.click(
      within(confirmDialog()).getByRole('button', { name: t.retire.disposeConfirm }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  /* 창을 닫지 않고 이유를 보여야 다시 시도할 수 있다. */
  it('실패하면 확인 창을 닫지 않고 이유를 보인다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'LOCKED', message: '지금은 처리할 수 없습니다.' }] },
          { status: 400 },
        ),
    });

    await openRetire(user, 'TL-01', 'dispose');
    await user.click(
      within(confirmDialog()).getByRole('button', { name: t.retire.disposeConfirm }),
    );

    expect(await screen.findByText('지금은 처리할 수 없습니다.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: t.retire.disposeTitle })).toBeInTheDocument();
  });
});

const excelFile = (name = 'tools.xlsx'): File =>
  new File(['자료'], name, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

const openImport = async (
  user: ReturnType<typeof userEvent.setup>,
  selectPlant = true,
): Promise<void> => {
  await screen.findByRole('cell', { name: 'TL-01' });
  await user.click(within(filterBox()).getByRole('button', { name: t.actions.importTools }));
  await screen.findByRole('dialog', { name: t.import.title });

  if (selectPlant) {
    await user.click(screen.getByRole('combobox', { name: t.import.plantLabel }));
    await user.click(await screen.findByRole('option', { name: '제1공장' }));
  }
};

describe('W-05-13 툴 마스터 — 엑셀 올리기', () => {
  /*
   * ⭐ **되돌리지 않는다는 사실을 올리기 «전에» 말한다.** 성공한 행은 들어가고 실패한 행만
   * 돌아온다 — 결과를 본 뒤에 알려 주면 늦다.
   */
  it('올리기 전에 통째로 되돌리지 않는다는 것을 말한다', async () => {
    const { user } = renderScreen();

    await openImport(user);

    expect(screen.getByText(t.import.partialWarningTitle)).toBeInTheDocument();
    expect(screen.getByText(t.import.partialWarning)).toBeInTheDocument();
  });

  /* ⭐ 마스터 행이 생겼다고 현장에 라벨이 나가는 것이 아니다(스펙 §6). */
  it('올리기가 라벨을 발행하지 않는다는 것을 파일 칸 ⓘ 로 말한다', async () => {
    const { user } = renderScreen();

    await openImport(user);

    expect(screen.getByRole('button', { name: t.import.noLabelNote })).toBeInTheDocument();
  });

  /* 감추지 않고 잠그고 사유를 말한다(G-2). */
  it('파일을 고르기 전에는 올리기를 잠그고 안내 문장은 두지 않는다', async () => {
    const { user } = renderScreen();

    await openImport(user);

    expect(screen.getByRole('button', { name: t.import.submit })).toBeDisabled();
    /* 「올릴 파일을 먼저 고르세요.」 · 「고른 파일이 없습니다.」 는 걷었다(사용자 지시 2026-11-27 · #360). */
    expect(screen.queryByText('올릴 파일을 먼저 고르세요.')).toBeNull();
    expect(screen.queryByText('고른 파일이 없습니다.')).toBeNull();
  });

  it('대상 공장을 명시적으로 고르기 전에는 올리기를 잠근다', async () => {
    const { user } = renderScreen();

    await openImport(user, false);
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile());

    expect(screen.getByRole('button', { name: t.import.submit })).toBeDisabled();
    expect(screen.getByText(t.import.plantRequired)).toBeInTheDocument();
  });

  /* 이름이 없으면 무엇을 올리는지 모른 채 되돌릴 수 없는 쓰기를 누르게 된다. */
  it('고른 파일의 이름을 보인다', async () => {
    const { user } = renderScreen();

    await openImport(user);
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile('대장.xlsx'));

    expect(screen.getByText('대장.xlsx')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.import.submit })).toBeEnabled();
  });

  it('파일을 multipart 로 싣고 멱등 키를 붙인다', async () => {
    const { user, writes } = renderScreen();

    await openImport(user);
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile('대장.xlsx'));
    await user.click(screen.getByRole('button', { name: t.import.submit }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const request = onlyWrite(writes);

    expect(request.method).toBe('POST');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
    /* 올리기에는 낙관적 잠금이 없다 — 계약이 If-Match 를 요구하지 않는다. */
    expect(request.headers.get('If-Match')).toBeNull();

    /*
     * ⚠ **본문은 형태만 본다.** jsdom 의 `File` 이 undici 의 `Request` 를 만나면 파일 이름과
     * 바이트가 실리지 않는다(두 구현이 서로의 `File` 을 알아보지 못한다) — 실제 파일이 실려
     * 나가는 것은 **브라우저 확인**에서 본다. 여기서 지키는 것은 계약이 정한 두 가지다:
     * 본문을 JSON 으로 직렬화하지 않았고, 부분 이름이 `file`·`plantId` 이다.
     */
    expect(request.headers.get('Content-Type')).toMatch(/^multipart\/form-data;/);
    const multipartBody = await request.text();
    expect(multipartBody).toContain('name="file"');
    expect(multipartBody).toContain('name="plantId"');
  });

  /*
   * ⭐ **성공과 실패를 둘 다 보인다.** 성공만 보이면 실패한 행이 없는 것처럼 읽히고,
   * 실패만 보이면 이미 들어간 행을 모르고 파일을 통째로 다시 올린다.
   */
  it('결과에 성공 건수와 실패 건수를 함께 보인다', async () => {
    const { user } = renderScreen({
      respondImport: () =>
        jsonResponse({
          succeeded: 2,
          failed: [
            {
              index: 0,
              key: 'TL-90',
              errors: [
                {
                  scope: 'field',
                  field: 'moldCode',
                  code: 'DUP',
                  message: '이미 쓰는 코드입니다.',
                },
              ],
            },
          ],
        }),
    });

    await openImport(user);
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile());
    await user.click(screen.getByRole('button', { name: t.import.submit }));

    expect(await screen.findByText(t.import.succeeded(2))).toBeInTheDocument();
    expect(screen.getByText(t.import.failed(1))).toBeInTheDocument();
  });

  /* ⭐ 계약은 「머리글 제외 0부터」이고 사람이 세는 것은 1부터다. */
  it('실패한 줄을 1부터 세어 보이고 무엇을 센 것인지 밝힌다', async () => {
    const { user } = renderScreen({
      respondImport: () =>
        jsonResponse({
          succeeded: 0,
          failed: [
            {
              index: 0,
              key: 'TL-90',
              errors: [
                { scope: 'field', field: 'moldCode', code: 'A', message: '코드가 비었습니다.' },
              ],
            },
            {
              index: 4,
              errors: [
                { scope: 'field', field: 'moldName', code: 'B', message: '이름이 비었습니다.' },
              ],
            },
          ],
        }),
    });

    await openImport(user);
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile());
    await user.click(screen.getByRole('button', { name: t.import.submit }));

    expect(await screen.findByRole('cell', { name: t.import.rowLabel(1) })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: t.import.rowLabel(5) })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.import.rowNote })).toBeInTheDocument();
  });

  /* ⛔ 없는 식별값을 지어내지 않는다 — 「없다」는 사실을 말한다(G-9). */
  it('식별값이 없는 실패 행은 그 사실을 말한다', async () => {
    const { user } = renderScreen({
      respondImport: () =>
        jsonResponse({
          succeeded: 0,
          failed: [
            {
              index: 1,
              errors: [
                { scope: 'field', field: 'moldName', code: 'B', message: '이름이 비었습니다.' },
              ],
            },
          ],
        }),
    });

    await openImport(user);
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile());
    await user.click(screen.getByRole('button', { name: t.import.submit }));

    expect(await screen.findByRole('cell', { name: t.import.keyUnknown })).toBeInTheDocument();
  });

  /* 결과를 봐야 다음 판단을 한다 — 창을 닫으면 무엇이 들어갔는지 알 수 없다. */
  it('결과가 와도 창을 닫지 않는다', async () => {
    const { user } = renderScreen();

    await openImport(user);
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile());
    await user.click(screen.getByRole('button', { name: t.import.submit }));

    expect(await screen.findByText(t.import.succeeded(2))).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: t.import.title })).toBeInTheDocument();
  });

  /*
   * ⭐ **앞 결과는 방금 고른 파일을 설명하지 않는다.** 남겨 두면 새 파일의 결과로 읽혀,
   * 실패한 줄을 이미 고친 줄로 착각한다.
   */
  it('새 파일을 고르면 앞 결과를 거둔다', async () => {
    const { user } = renderScreen();

    await openImport(user);
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile('첫판.xlsx'));
    await user.click(screen.getByRole('button', { name: t.import.submit }));
    await screen.findByText(t.import.succeeded(2));

    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile('둘째판.xlsx'));

    expect(screen.queryByText(t.import.succeeded(2))).not.toBeInTheDocument();
    expect(screen.getByText('둘째판.xlsx')).toBeInTheDocument();
  });

  it('성공하면 목록을 다시 읽는다', async () => {
    const { user, sent } = renderScreen();

    await openImport(user);
    const before = sent.length;
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile());
    await user.click(screen.getByRole('button', { name: t.import.submit }));
    await screen.findByText(t.import.succeeded(2));

    await waitFor(() => {
      expect(sent.length).toBeGreaterThan(before);
    });
  });

  it('파일을 읽을 수 없으면 이유를 보이고 창을 닫지 않는다', async () => {
    const { user } = renderScreen({
      respondImport: () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'BAD_FILE', message: '파일을 읽을 수 없습니다.' }] },
          { status: 400 },
        ),
    });

    await openImport(user);
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile());
    await user.click(screen.getByRole('button', { name: t.import.submit }));

    expect(await screen.findByText('파일을 읽을 수 없습니다.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: t.import.title })).toBeInTheDocument();
  });

  /* 권한 부족은 다시 올려도 같은 답이 온다 — 「최신 불러오기」를 두지 않는다(G-23). */
  it('권한이 없으면 이유만 보이고 다시 불러오기를 권하지 않는다', async () => {
    const { user } = renderScreen({
      respondImport: () => jsonResponse({ message: '권한 없음' }, { status: 403 }),
    });

    await openImport(user);
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile());
    await user.click(screen.getByRole('button', { name: t.import.submit }));

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: messages.conflict.reloadAction }),
    ).not.toBeInTheDocument();
  });
});

describe('W-05-13 툴 마스터 — 올리기 결과의 수명', () => {
  /*
   * ⭐ **다시 올리는 순간 앞 결과를 거둔다.** 같은 파일을 다시 고르면 브라우저가 변경 사건을
   * 내지 않아 파일 고르기 쪽 정리가 돌지 않는다 — 제출 시점에도 거두지 않으면 옛 결과가
   * 그대로 남아, 실패한 두 번째 시도를 성공으로 읽는다.
   */
  it('다시 올려 실패하면 앞 결과가 남지 않는다', async () => {
    let call = 0;
    const { user } = renderScreen({
      respondImport: () => {
        call += 1;

        return call === 1
          ? jsonResponse({ succeeded: 7, failed: [] })
          : jsonResponse(
              { errors: [{ scope: 'screen', code: 'BAD', message: '파일을 읽을 수 없습니다.' }] },
              { status: 400 },
            );
      },
    });

    await openImport(user);
    await user.upload(screen.getByLabelText(t.import.fileLabel), excelFile());
    await user.click(screen.getByRole('button', { name: t.import.submit }));
    expect(await screen.findByText(t.import.succeeded(7))).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.import.submit }));

    expect(await screen.findByText('파일을 읽을 수 없습니다.')).toBeInTheDocument();
    expect(screen.queryByText(t.import.succeeded(7))).not.toBeInTheDocument();
  });
});
