import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { defectCodeFixtures } from './fixtures';
import { DefectCauseCodeScreen } from './screen';

/* 공정 매핑은 「품질 코드 관리」 탭 막대의 제 주소로 연다(#208). */
const ROUTE = '/master-data/defect-process-mapping';
const DEFECT_LIST_PATH = '/quality/defect-codes';
const PROCESS_LIST_PATH = '/mdm/processes';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const processFixtures = [
  {
    processId: 3001,
    processCode: 'OP-INJ',
    processName: '사출',
    processTypeCode: 'MACHINING',
    isActive: true,
  },
  {
    processId: 3002,
    processCode: 'OP-ASM',
    processName: '조립',
    processTypeCode: 'ASSEMBLY',
    isActive: true,
  },
];

interface RecordedRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: string;
}

const listBody = (items: unknown[], total = items.length): unknown => ({
  items,
  page: { page: 1, size: 20, total },
});

const createRecordingFetch = (
  routes: StubRoute[],
): { fetch: StubFetch; requests: RecordedRequest[] } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);
  const fetch: StubFetch = async (request) => {
    requests.push({
      method: request.method,
      url: new URL(request.url),
      headers: new Headers(request.headers),
      body: request.method === 'GET' ? '' : await request.clone().text(),
    });
    return stub(request);
  };

  return { fetch, requests };
};

const mappingPath = (defectCodeId: number): string =>
  `${DEFECT_LIST_PATH}/${String(defectCodeId)}/processes`;

const baseRoutes = (defectTotal = defectCodeFixtures.length): StubRoute[] => [
  {
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === DEFECT_LIST_PATH,
    respond: () => jsonResponse(listBody(defectCodeFixtures, defectTotal)),
  },
  {
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === PROCESS_LIST_PATH,
    respond: () => jsonResponse(listBody(processFixtures)),
  },
  ...[1002, 1003, 1005, 1007].map<StubRoute>((defectCodeId) => ({
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === mappingPath(defectCodeId),
    respond: () =>
      jsonResponse(
        listBody(
          defectCodeId === 1002
            ? [{ defectCodeId: 1002, processId: 3001, processName: '사출' }]
            : [],
        ),
      ),
  })),
];

/** 처음은 사출(3001)을 고른 채 연다 — 체크 목록은 고른 공정의 것이다(2026-12-09). `search` 를 비우면 고르기 전이다. */
const renderMapping = (
  extraRoutes: StubRoute[] = [],
  defectTotal?: number,
  search = '?open=3001',
) => {
  const { fetch, requests } = createRecordingFetch([...extraRoutes, ...baseRoutes(defectTotal)]);
  const { queryClient } = renderWithProviders(<DefectCauseCodeScreen tab="mapping" />, {
    fetch,
    route: `${ROUTE}${search}`,
  });
  return { requests, user: userEvent.setup(), queryClient };
};

const findDetail = (): Promise<HTMLElement> => screen.findByRole('region', { name: '공정 상세' });
const findList = (): Promise<HTMLElement> => screen.findByRole('region', { name: '공정 목록' });

/** 체크 목록에 그 코드 줄이 있는가. */
const codeShown = (detail: HTMLElement, code: string): boolean =>
  within(detail).queryByText(code, { selector: '.defect-cause-open' }) !== null;

/** 불량코드 검색 칸을 펼쳐 검색어로 찾아 고른다(#226) — 창(팝업)을 거치지 않는다. */
const pickCodeInField = async (
  user: ReturnType<typeof userEvent.setup>,
  code: string,
): Promise<void> => {
  await user.click(screen.getByLabelText('불량코드 검색'));
  await screen.findByRole('searchbox', { name: messages.common.selectSearch });
  await user.keyboard(code);
  await user.click(await screen.findByRole('option', { name: new RegExp(`^${code} · `) }));
};

describe('DefectCauseCodeScreen — 공정 연결 (2026-12-09 입고 관리 짜임)', () => {
  it('왼쪽 공정 목록에 연결 수를, 오른쪽에 고른 공정의 불량코드 체크 목록을 낸다', async () => {
    const { requests } = renderMapping();

    const list = await findList();
    expect(await within(list).findByText('OP-INJ')).toBeInTheDocument();
    // 사용 중인 상세 코드 4건 중 사출에 연결된 것은 DF-11 하나.
    expect(within(list).getByText('1 / 4')).toBeInTheDocument();
    expect(within(list).getByText('0 / 4')).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();

    const detail = await findDetail();
    expect(within(detail).getByText('OP-INJ')).toBeInTheDocument();
    // 대분류 줄은 아래 상세의 연결 상태(모두 · 일부 · 없음)를 보인다(12-09).
    expect(
      await within(detail).findByRole('button', { name: 'DF-10 · 사출 · 일부 매핑됨' }),
    ).toHaveAttribute('aria-pressed', 'mixed');
    expect(within(detail).getByRole('button', { name: 'DF-11 · 사출 · 매핑됨' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      within(detail).getByRole('button', { name: 'DF-12 · 사출 · 매핑 안 됨' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(within(detail).getByText('하위 2건 중 1건 연결')).toBeInTheDocument();
    expect(requests.some((request) => request.url.pathname === '/quality/cause-codes')).toBe(false);
  });

  it('공정을 고르기 전에는 안내만 서고, 줄을 누르면 그 공정의 체크 목록이 선다', async () => {
    const { user } = renderMapping([], undefined, '');

    expect(await screen.findByText('공정을 고르세요')).toBeInTheDocument();
    const list = await findList();
    await user.click(await within(list).findByRole('button', { name: 'OP-ASM · 조립' }));

    const detail = await findDetail();
    expect(
      await within(detail).findByRole('button', { name: 'DF-11 · 조립 · 매핑 안 됨' }),
    ).toBeInTheDocument();
  });

  it('불량코드 · 공정 목록을 끝까지 받아 뒤쪽 쪽의 코드 · 공정도 낸다(#209 버그 수정)', async () => {
    const lateDefect = {
      defectCodeId: 1010,
      defectCode: 'DF-19',
      defectName: '뒤쪽 코드',
      parentDefectCodeId: 1001,
      processId: null,
      isActive: true,
    };
    const lateProcess = {
      processId: 3009,
      processCode: 'OP-PKG',
      processName: '포장',
      processTypeCode: 'ASSEMBLY',
      isActive: true,
    };
    const paged = (pathname: string, first: unknown[], second: unknown[]): StubRoute => ({
      match: (request) => request.method === 'GET' && new URL(request.url).pathname === pathname,
      respond: (request) => {
        const page = Number(new URL(request.url).searchParams.get('page') ?? '1');
        const total = first.length + second.length;
        return jsonResponse({
          items: page === 1 ? first : second,
          page: { page, size: first.length, total },
        });
      },
    });
    const { requests } = renderMapping([
      paged(DEFECT_LIST_PATH, defectCodeFixtures, [lateDefect]),
      paged(PROCESS_LIST_PATH, processFixtures, [lateProcess]),
      {
        match: (request) =>
          request.method === 'GET' && new URL(request.url).pathname === mappingPath(1010),
        respond: () => jsonResponse(listBody([])),
      },
    ]);

    expect(await within(await findList()).findByText('OP-PKG')).toBeInTheDocument();
    const detail = await findDetail();
    expect(await within(detail).findByText('뒤쪽 코드')).toBeInTheDocument();
    expect(
      requests.some(
        (request) =>
          request.url.pathname === DEFECT_LIST_PATH && request.url.searchParams.get('page') === '2',
      ),
    ).toBe(true);
    expect(screen.queryByText(/일부만 표시되어/)).not.toBeInTheDocument();
  });

  it('조회 조건의 불량코드로 체크 목록을 거르고, 초기화하면 모두 보인다(#209)', async () => {
    const { user } = renderMapping();
    const detail = await findDetail();
    await within(detail).findByText('스크래치');
    /* 초기화는 바뀐 것이 있을 때만 보인다(C-6). */
    expect(screen.queryByRole('button', { name: '초기화' })).not.toBeInTheDocument();

    // 검색 칸은 칸에서 바로 검색해 고른다 — 창(팝업)이 열리지 않는다(#209 · #226).
    const field = screen.getByLabelText('불량코드 검색');
    await pickCodeInField(user, 'DF-12');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(field).toHaveTextContent('DF-12');

    await user.click(screen.getByRole('button', { name: '조회' }));
    expect(codeShown(detail, 'DF-11')).toBe(false);
    expect(codeShown(detail, 'DF-12')).toBe(true);

    await user.click(screen.getByRole('button', { name: '초기화' }));
    expect(codeShown(detail, 'DF-11')).toBe(true);
  });

  it('검색 칸에서 대분류를 고르면 대분류 조건으로 걸린다(#209 버그 수정)', async () => {
    const { user } = renderMapping();
    const detail = await findDetail();
    await within(detail).findByText('스크래치');

    await pickCodeInField(user, 'DF-20');

    /* 검색어는 비고 대분류 조건으로 걸린다 — 칸은 「전체」다. */
    expect(screen.getByLabelText('불량코드 검색')).toHaveTextContent('전체');
    await user.click(screen.getByRole('button', { name: '조회' }));
    expect(codeShown(detail, 'DF-11')).toBe(false);
    expect(codeShown(detail, 'DF-21')).toBe(true);
  });

  it('공정 검색은 왼쪽 목록을, 대분류 선택은 체크 목록을 거른다', async () => {
    const { user } = renderMapping();
    const list = await findList();
    await within(list).findByText('OP-INJ');

    // 조회 칸 순서: 공정 · 대분류 선택 · 불량코드 검색
    const search = screen.getByRole('search');
    const labels = [...search.querySelectorAll('label')].map((label) => label.textContent);
    expect(labels).toEqual(['공정', '대분류 선택', '불량코드 검색']);

    await user.type(screen.getByLabelText('공정'), 'ASM');
    await user.click(screen.getByRole('button', { name: '조회' }));
    expect(within(list).queryByText('OP-INJ')).not.toBeInTheDocument();
    expect(within(list).getByText('OP-ASM')).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: '대분류 선택' }));
    await user.click(screen.getByRole('option', { name: '치수' }));
    await user.click(screen.getByRole('button', { name: '조회' }));
    const detail = await findDetail();
    expect(codeShown(detail, 'DF-21')).toBe(true);
    expect(codeShown(detail, 'DF-11')).toBe(false);
  });

  it('연결 상태 보기(라디오)로 연결된 것 · 안 된 것만 바로 거른다', async () => {
    const { user } = renderMapping();
    const detail = await findDetail();
    await within(detail).findByText('스크래치');

    await user.click(within(detail).getByRole('radio', { name: '연결됨' }));
    expect(codeShown(detail, 'DF-11')).toBe(true);
    expect(codeShown(detail, 'DF-12')).toBe(false);

    await user.click(within(detail).getByRole('radio', { name: '연결 안 됨' }));
    expect(codeShown(detail, 'DF-11')).toBe(false);
    expect(codeShown(detail, 'DF-12')).toBe(true);
    expect(within(detail).getByRole('radio', { name: '연결 안 됨' })).toBeChecked();
  });

  it('접기 단추를 누르면 그 대분류의 상세 줄을 숨긴다', async () => {
    const { user } = renderMapping();
    const detail = await findDetail();
    await within(detail).findByText('스크래치');

    const head = within(detail)
      .getByText('DF-10', { selector: '.defect-cause-open' })
      .closest('tr')!;
    await user.click(within(head).getByRole('button', { name: '하위 코드 접기' }));
    expect(codeShown(detail, 'DF-11')).toBe(false);
    expect(codeShown(detail, 'DF-10')).toBe(true);
  });

  it('머리의 전체 접기 · 펼치기로 모든 대분류를 한 번에 접고 편다(2026-12-09)', async () => {
    const { user } = renderMapping();
    const detail = await findDetail();
    await within(detail).findByText('스크래치');

    await user.click(within(detail).getByRole('button', { name: '전체 접기' }));
    expect(codeShown(detail, 'DF-11')).toBe(false);
    expect(codeShown(detail, 'DF-21')).toBe(false);
    expect(codeShown(detail, 'DF-10')).toBe(true);

    await user.click(within(detail).getByRole('button', { name: '전체 펼치기' }));
    expect(codeShown(detail, 'DF-11')).toBe(true);
    expect(codeShown(detail, 'DF-21')).toBe(true);
  });

  it('상위 대분류만 미사용이어도 상세 코드 줄 위에 대분류를 낸다(#209)', async () => {
    const { requests } = renderMapping([
      {
        match: (request) =>
          request.method === 'GET' && new URL(request.url).pathname === DEFECT_LIST_PATH,
        respond: () =>
          jsonResponse(
            listBody([
              {
                defectCodeId: 1100,
                defectCode: 'DF-80',
                defectName: '중지된 대분류',
                parentDefectCodeId: null,
                processId: null,
                isActive: false,
              },
              {
                defectCodeId: 1101,
                defectCode: 'DF-81',
                defectName: '살아 있는 상세',
                parentDefectCodeId: 1100,
                processId: null,
                isActive: true,
              },
              {
                defectCodeId: 1102,
                defectCode: 'DF-82',
                defectName: '중지된 상세',
                parentDefectCodeId: 1100,
                processId: null,
                isActive: false,
              },
            ]),
          ),
      },
      {
        match: (request) =>
          request.method === 'GET' && new URL(request.url).pathname === mappingPath(1101),
        respond: () => jsonResponse(listBody([])),
      },
    ]);

    const detail = await findDetail();
    expect(await within(detail).findByText('살아 있는 상세')).toBeInTheDocument();
    expect(within(detail).getByText('중지된 대분류')).toBeInTheDocument();
    // 미사용 상세는 줄로 세우지 않는다(종전과 같다).
    expect(codeShown(detail, 'DF-82')).toBe(false);
    const list = requests.find((request) => request.url.pathname === DEFECT_LIST_PATH);
    expect(list?.url.searchParams.get('includeInactive')).toBe('true');
  });

  it('빈 체크를 누르면 멱등 키와 공정 번호로 즉시 연결한다', async () => {
    const { requests, user } = renderMapping(
      [
        {
          match: (request) =>
            request.method === 'POST' && new URL(request.url).pathname === mappingPath(1003),
          respond: () =>
            jsonResponse(
              { defectCodeId: 1003, processId: 3002, processName: '조립' },
              { status: 201 },
            ),
        },
      ],
      undefined,
      '?open=3002',
    );

    await user.click(await screen.findByRole('button', { name: 'DF-12 · 조립 · 매핑 안 됨' }));

    await waitFor(() => {
      expect(
        requests.some(
          (request) => request.method === 'POST' && request.url.pathname === mappingPath(1003),
        ),
      ).toBe(true);
    });
    const post = requests.find(
      (request) => request.method === 'POST' && request.url.pathname === mappingPath(1003),
    );
    expect(post?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(post?.headers.has('If-Match')).toBe(false);
    expect(JSON.parse(post?.body ?? '{}')).toEqual({ processId: 3002 });
  });

  it('대분류 줄 체크를 누르면 아래 상세 중 빠진 것만 차례로 연결한다(12-09)', async () => {
    const { requests, user } = renderMapping([
      {
        match: (request) =>
          request.method === 'POST' && new URL(request.url).pathname === mappingPath(1003),
        respond: () =>
          jsonResponse(
            { defectCodeId: 1003, processId: 3001, processName: '사출' },
            { status: 201 },
          ),
      },
    ]);

    await user.click(await screen.findByRole('button', { name: 'DF-10 · 사출 · 일부 매핑됨' }));

    await waitFor(() => {
      expect(
        requests.some(
          (request) => request.method === 'POST' && request.url.pathname === mappingPath(1003),
        ),
      ).toBe(true);
    });
    const writes = requests.filter((request) => request.method !== 'GET');
    expect(writes).toHaveLength(1);
    expect(JSON.parse(writes[0]?.body ?? '{}')).toEqual({ processId: 3001 });
  });

  it('대분류 줄 체크가 모두 연결이면 아래 상세를 모두 해제한다(12-09)', async () => {
    const { requests, user } = renderMapping([
      {
        match: (request) =>
          request.method === 'DELETE' &&
          new URL(request.url).pathname === `${mappingPath(1002)}/3001`,
        respond: () => new Response(null, { status: 204 }),
      },
      {
        match: (request) =>
          request.method === 'DELETE' &&
          new URL(request.url).pathname === `${mappingPath(1003)}/3001`,
        respond: () => new Response(null, { status: 204 }),
      },
      ...[1002, 1003].map<StubRoute>((defectCodeId) => ({
        match: (request) =>
          request.method === 'GET' && new URL(request.url).pathname === mappingPath(defectCodeId),
        respond: () =>
          jsonResponse(listBody([{ defectCodeId, processId: 3001, processName: '사출' }])),
      })),
    ]);

    await user.click(await screen.findByRole('button', { name: /^DF-10 · 사출 · 매핑됨$/ }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(2);
    });
    const deletes = requests.filter((request) => request.method === 'DELETE');
    // 칸마다 다른 멱등 키
    expect(new Set(deletes.map((request) => request.headers.get('Idempotency-Key'))).size).toBe(2);
  });

  /* 불량코드 탭은 공정 조건으로 거른 목록을 따로 캐시한다 — 연결을 바꾸면 함께 무효화한다(omf-all-around#388). */
  it('연결을 바꾸면 불량코드 탭의 공정 조건 목록도 무효화한다(#388)', async () => {
    const { user, queryClient } = renderMapping(
      [
        {
          match: (request) =>
            request.method === 'POST' && new URL(request.url).pathname === mappingPath(1003),
          respond: () =>
            jsonResponse(
              { defectCodeId: 1003, processId: 3002, processName: '조립' },
              { status: 201 },
            ),
        },
      ],
      undefined,
      '?open=3002',
    );
    const listKey = ['defect-codes', 'list', { processId: 3002 }];
    queryClient.setQueryData(listKey, listBody([]));

    await user.click(await screen.findByRole('button', { name: 'DF-12 · 조립 · 매핑 안 됨' }));

    await waitFor(() => {
      expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    });
  });

  it('연결된 체크를 누르면 그 공정 연결만 즉시 해제한다', async () => {
    const deletePath = `${mappingPath(1002)}/3001`;
    const { requests, user } = renderMapping([
      {
        match: (request) =>
          request.method === 'DELETE' && new URL(request.url).pathname === deletePath,
        respond: () => new Response(null, { status: 204 }),
      },
    ]);

    await user.click(await screen.findByRole('button', { name: 'DF-11 · 사출 · 매핑됨' }));

    await waitFor(() => {
      expect(
        requests.some(
          (request) => request.method === 'DELETE' && request.url.pathname === deletePath,
        ),
      ).toBe(true);
    });
    const deletion = requests.find(
      (request) => request.method === 'DELETE' && request.url.pathname === deletePath,
    );
    expect(deletion?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(deletion?.headers.has('If-Match')).toBe(false);
    expect(deletion?.body).toBe('');
  });

  it('목록이 잘렸으면 일부만 연결 중임을 경고한다', async () => {
    renderMapping([], 120);

    expect(
      await screen.findByText(
        '불량코드 또는 공정 목록이 일부만 표시되어 전체 매핑을 편집할 수 없습니다.',
      ),
    ).toBeInTheDocument();
  });
});
