import { messages } from '@omf-mes/i18n';
import type { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { inspectionPlanFixtures, inspectionPlanVersionFixtures } from './fixtures';
import { SessionProvider } from '../../patterns/session';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { InspectionStandardScreen } from './screen';

/* OA 공장 계정이면 PQC 가 검사표 기준이다(#255) — 판단은 공장 조회가 필요해 테스트가 직접 켠다. 기본은 부품(꺼짐). */
const oaSheet = vi.hoisted(() => ({ on: false }));
vi.mock('./type-options', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./type-options')>()),
  useSheetForPqc: () => oaSheet.on,
}));

const ROUTE = '/master-data/inspection-standard';
const t = messages.inspectionStandard;
const sheetT = messages.inspectionSheetTemplate;

const PLANS_PATH = '/quality/inspection-plans';

interface RecordedRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: string;
}

/** 요청을 기록하면서 스텁 규칙으로 응답한다. 규칙에 없는 요청은 하네스가 던져 스텁 누락을 드러낸다. */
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

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

interface PageStub {
  page: number;
  size: number;
  total: number;
}

const DEFAULT_PAGE: PageStub = { page: 1, size: 50, total: inspectionPlanFixtures.length };

const planListRoute = (
  items = inspectionPlanFixtures,
  pageMeta: PageStub = DEFAULT_PAGE,
): StubRoute => ({
  match: (request) => isGet(request, PLANS_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const renderScreen = (
  routes: StubRoute[],
  search = '',
): {
  requests: RecordedRequest[];
  user: ReturnType<typeof userEvent.setup>;
  queryClient: QueryClient;
  router: ReturnType<typeof renderWithProviders>['router'];
} => {
  const { fetch, requests } = createRecordingFetch(routes);
  const { queryClient, router } = renderWithProviders(
    /* 「검사 기준 수정」이 권한을 본다 — 권한 목록이 없는 세션이라 다 열린다. */
    <SessionProvider>
      <InspectionStandardScreen />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch,
      route: `${ROUTE}${search}`,
      dataRouter: true,
    },
  );

  return { requests, user: userEvent.setup(), queryClient, router };
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

/* 사용 여부 칩 건수 조회(`size=1`)는 빼고 목록 요청만 센다 — 칩은 탭 막대 없이도 늘 건수를 센다(omf-all-around#357). */
const planRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, PLANS_PATH).filter((r) => r.url.searchParams.get('size') !== '1');

const planPane = (): HTMLElement => screen.getByRole('region', { name: '검사 기준' });

describe('InspectionStandardScreen — 기준 목록 조회', () => {
  it('화면에 들어오면 목록 요청이 한 번 나가고 조건이 없으면 쿼리도 없다', async () => {
    const { requests } = renderScreen([planListRoute()]);

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ })).toBeInTheDocument();

    const first = planRequests(requests);
    expect(first).toHaveLength(1);
    expect(first[0]?.url.search).toBe('');
  });

  it('서버 응답의 기준을 표에 그린다', async () => {
    renderScreen([planListRoute()]);

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /, 합성 검사기준 B$/ })).toBeInTheDocument();
    /* 기준명은 목록 글자로 내지 않는다(기준명 열을 걷었다 · 2026-11-27) — 줄 단추의 접근 이름에만 있다. */
    expect(screen.queryByText('합성 검사기준 A')).not.toBeInTheDocument();
    expect(screen.getByText('IQC (수입검사)')).toBeInTheDocument();
  });

  /* 「검사 기준 검색」 칸은 걷었다(2026-11-27) — 예전 주소의 검색어는 그대로 실린다. */
  it('주소의 검색어와 고른 검사 유형이 요청 쿼리에 실린다', async () => {
    const { requests, user } = renderScreen([planListRoute()], '?q=SYN-PLAN-02');
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(
      within(screen.getByRole('search')).getByRole('combobox', { name: '검사 유형 선택' }),
    );
    await user.click(screen.getByRole('option', { name: 'PQC (공정검사)' }));
    await user.click(within(screen.getByRole('search')).getByRole('button', { name: '조회' }));

    const last = planRequests(requests).at(-1);
    expect(last?.url.searchParams.get('q')).toBe('SYN-PLAN-02');
    expect(last?.url.searchParams.get('inspectionTypeCode')).toBe('PQC');
  });

  /* 계약의 기본값이 false다 — 끈 상태를 값으로 실어 보내면 캐시 키가 갈린다. */
  it('미사용 포함이 꺼져 있으면 includeInactive를 싣지 않는다', async () => {
    const { requests } = renderScreen([planListRoute()]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    expect(planRequests(requests)[0]?.url.searchParams.has('includeInactive')).toBe(false);
  });

  /* 상태 선택(#208) — 가장 높은 버전의 상태로 거른다. 픽스처의 가장 높은 버전(2)은 작성중이다. */
  it('상태를 확정으로 거르면 가장 높은 버전이 작성중인 기준은 빠진다', async () => {
    renderScreen([planListRoute(), versionListRoute(), ...lookupRoutes()], '?vstatus=confirmed');

    expect(await screen.findByText('조건에 맞는 검사기준이 없습니다')).toBeInTheDocument();
    expect(screen.getByText('상태: 확정')).toBeInTheDocument();
  });

  it('상태를 작성중으로 거르면 기준이 남는다', async () => {
    renderScreen([planListRoute(), versionListRoute(), ...lookupRoutes()], '?vstatus=draft');

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ })).toBeInTheDocument();
  });

  /* 승인 기능을 걷었다(omf-all-around#357) — 예전 주소의 `unapproved=1` 은 아무것도 거르지 않는다. */
  it('예전 주소의 미승인 조건은 무시하고 승인된 기준도 보인다', async () => {
    renderScreen([planListRoute()], '?inactive=1&unapproved=1');

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 C$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /, 합성 검사기준 A$/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '미승인 조건 제거' })).not.toBeInTheDocument();
  });

  /* 사용 여부 칩 「미사용」(#208) — 미사용인 기준만 남는다. 주소 `usage=off` 로 들어온다. */
  it('미사용만 보기는 미사용인 기준만 남기고 includeInactive=true 로 받는다', async () => {
    const { requests } = renderScreen([planListRoute()], '?inactive=1&usage=off');

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 C$/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /, 합성 검사기준 A$/ })).not.toBeInTheDocument();
    expect(planRequests(requests)[0]?.url.searchParams.get('includeInactive')).toBe('true');
  });

  it('조회 조건은 주소에 남는다 — 새로고침·공유가 같은 결과를 낸다', async () => {
    const { requests } = renderScreen([planListRoute()], '?q=SYN&type=OQC&inactive=1');
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    const first = planRequests(requests)[0];
    expect(first?.url.searchParams.get('q')).toBe('SYN');
    expect(first?.url.searchParams.get('inspectionTypeCode')).toBe('OQC');
    expect(first?.url.searchParams.get('includeInactive')).toBe('true');
  });

  it('접힌 상태 조건 칩의 ×가 그 조건만 풀고 다시 조회한다', async () => {
    const { requests, user } = renderScreen(
      [planListRoute(), versionListRoute(), ...lookupRoutes()],
      '?q=SYN&vstatus=confirmed',
    );
    await screen.findByText('조건에 맞는 검사기준이 없습니다');
    /* 검색어는 칸이 없어(검사 기준 검색을 걷었다 · 2026-11-27) 칩으로 알린다. */
    expect(screen.getByText('검색어: SYN')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '상태 조건 제거' }));

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ })).toBeInTheDocument();
    expect(planRequests(requests).at(-1)?.url.searchParams.get('q')).toBe('SYN');
  });

  it('조회에 실패하면 표와 빈 상태 대신 오류 배너와 다시 시도가 뜬다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, PLANS_PATH),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);

    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('등록된 검사기준이 없습니다')).not.toBeInTheDocument();
    // 서버가 빈 message를 줘도 무엇을 하라는 안내가 남아야 한다.
    expect(
      screen.getByText('잠시 뒤 재시도하세요. 지속적인 요청 불가 시 담당자에게 문의하세요.'),
    ).toBeInTheDocument();
  });

  it('403이면 권한 안내를 낸다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, PLANS_PATH),
        respond: () => jsonResponse({ message: '' }, { status: 403 }),
      },
    ]);

    expect(
      await screen.findByText(
        '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.',
      ),
    ).toBeInTheDocument();
  });

  it('네트워크가 끊기면 연결 안내를 낸다', async () => {
    renderWithProviders(
      /* 「검사 기준 수정」이 권한을 본다 — 권한 목록이 없는 세션이라 다 열린다. */
      <SessionProvider>
        <InspectionStandardScreen />
      </SessionProvider>,
      {
        session: SYNTHETIC_SESSION,
        fetch: () => Promise.reject(new Error('네트워크 실패')),
        route: ROUTE,
        dataRouter: true,
      },
    );

    expect(
      await screen.findByText('네트워크 연결이 끊겼습니다. 연결을 확인한 뒤 다시 시도하세요.'),
    ).toBeInTheDocument();
  });

  it('다시 시도를 누르면 목록 요청이 한 번 더 나간다', async () => {
    const { requests, user } = renderScreen([
      {
        match: (request) => isGet(request, PLANS_PATH),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);

    await user.click(await screen.findByRole('button', { name: '다시 시도' }));

    expect(planRequests(requests).length).toBeGreaterThan(1);
  });

  it('조건이 없는 0건이면 첫 등록을 권하고 조건 안내를 내지 않는다', async () => {
    renderScreen([planListRoute([], { page: 1, size: 50, total: 0 })]);

    expect(await screen.findByText('등록된 검사기준이 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 검사기준이 없습니다')).not.toBeInTheDocument();
  });

  it('조건이 걸린 0건이면 조건을 줄이라고 안내하고 초기화를 낸다', async () => {
    const { requests, user } = renderScreen(
      [planListRoute([], { page: 1, size: 50, total: 0 })],
      '?q=없는코드',
    );

    expect(await screen.findByText('조건에 맞는 검사기준이 없습니다')).toBeInTheDocument();

    const emptyState = screen.getByText('조건에 맞는 검사기준이 없습니다').closest('div');
    await user.click(within(emptyState as HTMLElement).getByRole('button', { name: '초기화' }));

    expect(planRequests(requests).at(-1)?.url.search).toBe('');
  });
});

describe('InspectionStandardScreen — 쪽 이동', () => {
  it('다음을 누르면 page가 오르고 요청에 실린다', async () => {
    const { requests, user } = renderScreen([
      planListRoute(inspectionPlanFixtures, { page: 1, size: 50, total: 240 }),
    ]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(within(planPane()).getByRole('button', { name: '다음' }));

    expect(planRequests(requests).at(-1)?.url.searchParams.get('page')).toBe('2');
  });

  it('첫 쪽에서는 이전이 비활성이다', async () => {
    renderScreen([planListRoute(inspectionPlanFixtures, { page: 1, size: 50, total: 240 })]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    expect(within(planPane()).getByRole('button', { name: '이전' })).toBeDisabled();
    expect(within(planPane()).getByRole('button', { name: '다음' })).toBeEnabled();
  });

  it('마지막 쪽에서는 다음이 비활성이다', async () => {
    renderScreen(
      [planListRoute(inspectionPlanFixtures, { page: 5, size: 50, total: 203 })],
      '?page=5',
    );
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    expect(within(planPane()).getByRole('button', { name: '다음' })).toBeDisabled();
    expect(within(planPane()).getByRole('button', { name: '이전' })).toBeEnabled();
  });

  /* 경계 — 전체 건수가 쪽 크기의 배수면 마지막 쪽이 꽉 찬다. 여기서 다음이 열리면 빈 쪽으로 간다. */
  it('전체가 쪽 크기의 배수여도 마지막 쪽에서 다음이 비활성이다', async () => {
    renderScreen(
      [planListRoute(inspectionPlanFixtures, { page: 2, size: 3, total: 6 })],
      '?page=2',
    );
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    expect(within(planPane()).getByRole('button', { name: '다음' })).toBeDisabled();
  });

  it('전체 0건이면 범위를 지어내지 않는다', async () => {
    renderScreen([planListRoute([], { page: 1, size: 50, total: 0 })]);

    expect(await screen.findByText('총 0건')).toBeInTheDocument();
  });

  /*
   * 조건·쪽이 바뀌면 보이는 행이 달라진다 — 목록에 없는 기준의 폼이 우 칸에 남으면
   * 그것이 어디서 왔는지 알 수 없다.
   */
  it('조건이 바뀌면 주소에서 page·plan·ver가 사라진다', async () => {
    const { requests, user } = renderScreen(
      [planListRoute(inspectionPlanFixtures, { page: 3, size: 50, total: 240 })],
      '?page=3&plan=3001&ver=4001',
    );
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(
      within(screen.getByRole('search')).getByRole('combobox', { name: '검사 유형 선택' }),
    );
    await user.click(screen.getByRole('option', { name: 'PQC (공정검사)' }));

    const last = planRequests(requests).at(-1);
    expect(last?.url.searchParams.get('inspectionTypeCode')).toBe('PQC');
    expect(last?.url.searchParams.has('page')).toBe(false);
    expect(screen.queryByRole('button', { name: /, 합성 검사기준 A$/ })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('쪽을 옮기면 기준·버전 선택이 주소에서 사라진다', async () => {
    const { user } = renderScreen(
      [planListRoute(inspectionPlanFixtures, { page: 1, size: 50, total: 240 })],
      '?plan=3001&ver=4001',
    );

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ })).toHaveAttribute(
      'aria-current',
      'true',
    );

    await user.click(within(planPane()).getByRole('button', { name: '다음' }));

    expect(screen.getByRole('button', { name: /, 합성 검사기준 A$/ })).not.toHaveAttribute(
      'aria-current',
    );
  });
});

describe('InspectionStandardScreen — 기준 선택', () => {
  it('기준코드를 누르면 그 행에 선택 표식이 붙는다', async () => {
    const { user } = renderScreen([planListRoute()]);

    await user.click(await screen.findByRole('button', { name: /, 합성 검사기준 B$/ }));

    expect(screen.getByRole('button', { name: /, 합성 검사기준 B$/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('주소의 plan으로 선택이 복원된다', async () => {
    renderScreen([planListRoute()], '?plan=3003');

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 C$/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('기준을 고르기 전에는 중·우 구획이 선택 안내를 낸다', async () => {
    renderScreen([planListRoute()]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    expect(screen.getByText('검사 기준을 선택하세요')).toBeInTheDocument();
    expect(screen.getByText('목록에서 선택하면 상세 정보가 표시됩니다.')).toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 엑셀 올리기', () => {
  const IMPORT_PATH = '/quality/inspection-plans:import';
  const importRoute = (
    respond: StubRoute['respond'] = () => jsonResponse({ succeeded: 1, failed: [] }),
  ): StubRoute => ({
    match: (request) => request.method === 'POST' && new URL(request.url).pathname === IMPORT_PATH,
    respond,
  });
  const excelFile = (): File =>
    new File(['xlsx'], '검사기준.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

  it('창을 열면 되돌리지 않음·작성중 버전이 생김을 먼저 말하고, 파일 없이는 올릴 수 없다', async () => {
    const { user } = renderScreen([planListRoute()]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(screen.getByRole('button', { name: '엑셀 올리기' }));
    const dialog = await screen.findByRole('dialog', { name: t.import.title });

    expect(within(dialog).getByText(t.import.partialWarning)).toBeInTheDocument();
    expect(within(dialog).getByText(t.import.guideRequiredColumns)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(t.import.fileLabel)).toHaveAttribute('accept', '.xlsx');
    // 받는 형식은 칸 이름 옆 ⓘ 의 설명으로 둔다 — 늘 펼친 글이 아니다.
    expect(within(dialog).getByRole('button', { name: t.import.fileHint })).toBeInTheDocument();
    expect(within(dialog).queryByText(t.import.fileHint)).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: t.import.submit })).toBeDisabled();
  });

  /* 파일 고르기 창의 「취소」가 올리는 cancel 사건이 바깥 창을 닫지 않는다(#208). */
  it('파일 고르기를 취소해도 올리기 창이 닫히지 않는다', async () => {
    const { user } = renderScreen([planListRoute()]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(screen.getByRole('button', { name: '엑셀 올리기' }));
    const dialog = await screen.findByRole('dialog', { name: t.import.title });
    fireEvent(
      within(dialog).getByLabelText(t.import.fileLabel),
      new Event('cancel', { bubbles: true }),
    );

    expect(screen.getByRole('dialog', { name: t.import.title })).toBeInTheDocument();
  });

  it('모두 반영되면 창을 닫고 「저장했습니다」를 알린다', async () => {
    const { user } = renderScreen([importRoute(), planListRoute()]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(screen.getByRole('button', { name: '엑셀 올리기' }));
    const dialog = await screen.findByRole('dialog', { name: t.import.title });
    await user.upload(within(dialog).getByLabelText(t.import.fileLabel), excelFile());
    await user.click(within(dialog).getByRole('button', { name: t.import.submit }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: t.import.title })).not.toBeInTheDocument();
  });

  /* 올린 기준은 바로 확정한다(#208) — 서버가 돌려준 작성중 버전마다 확정을 부른다. */
  const confirmRoute = (respond: StubRoute['respond']): StubRoute => ({
    match: (request) =>
      request.method === 'POST' &&
      /\/quality\/inspection-plan-versions\/\d+:confirm$/.test(new URL(request.url).pathname),
    respond,
  });

  it('올린 뒤 만든 버전마다 멱등 키로 확정하고, 모두 되면 창을 닫는다(#208)', async () => {
    const { requests, user } = renderScreen([
      importRoute(() =>
        jsonResponse({
          succeeded: 2,
          failed: [],
          created: [
            { index: 0, key: 'P-A', inspectionPlanVersionId: 901 },
            { index: 5, key: 'P-B', inspectionPlanVersionId: 902 },
          ],
        }),
      ),
      confirmRoute(() => jsonResponse({})),
      planListRoute(),
    ]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(screen.getByRole('button', { name: '엑셀 올리기' }));
    const dialog = await screen.findByRole('dialog', { name: t.import.title });
    await user.upload(within(dialog).getByLabelText(t.import.fileLabel), excelFile());
    await user.click(within(dialog).getByRole('button', { name: t.import.submit }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: t.import.title })).not.toBeInTheDocument();
    const confirms = requests.filter((request) => request.url.pathname.endsWith(':confirm'));
    expect(confirms.map((request) => request.url.pathname)).toEqual([
      '/quality/inspection-plan-versions/901:confirm',
      '/quality/inspection-plan-versions/902:confirm',
    ]);
    expect(
      confirms.every((request) => UUID_PATTERN.test(request.headers.get('Idempotency-Key') ?? '')),
    ).toBe(true);
  });

  it('확정에 실패한 기준은 파일 줄에 사유를 남기고 창을 닫지 않는다(#208)', async () => {
    const { user } = renderScreen([
      importRoute(() =>
        jsonResponse({
          succeeded: 2,
          failed: [],
          created: [
            { index: 0, key: 'P-A', inspectionPlanVersionId: 901 },
            { index: 5, key: 'P-B', inspectionPlanVersionId: 902 },
          ],
        }),
      ),
      confirmRoute((request) =>
        new URL(request.url).pathname.includes('/902:')
          ? jsonResponse(
              {
                errors: [
                  {
                    scope: 'screen',
                    code: 'STATE_LOCKED',
                    message: '검사 항목이 없어 확정할 수 없습니다.',
                  },
                ],
              },
              { status: 422 },
            )
          : jsonResponse({}),
      ),
      planListRoute(),
    ]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(screen.getByRole('button', { name: '엑셀 올리기' }));
    const dialog = await screen.findByRole('dialog', { name: t.import.title });
    await user.upload(within(dialog).getByLabelText(t.import.fileLabel), excelFile());
    await user.click(within(dialog).getByRole('button', { name: t.import.submit }));

    expect(
      await within(dialog).findByText(
        t.import.confirmFailed('P-B', '검사 항목이 없어 확정할 수 없습니다.'),
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/^P-A · /)).not.toBeInTheDocument();
    // 확정 실패가 섞이면 일부 실패 — 다시 올리면 P-A 가 한 번 더 만들어져 재시도 대상이 아니다.
    expect(within(dialog).getByText(t.import.confirmNote)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: t.import.retry })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: t.import.title })).toBeInTheDocument();
  });

  it('일부 기준만 실패한 파일은 「일부 실패」로 기준 건수 · 사유를 남기고 재시도에서 뺀다(#208)', async () => {
    const { requests, user } = renderScreen([
      importRoute(() =>
        jsonResponse({
          succeeded: 1,
          failed: [
            {
              index: 2,
              key: 'P-BAD',
              errors: [
                { scope: 'field', code: 'INVALID', message: '엑셀 4행: 없는 코드입니다: EA2' },
              ],
            },
          ],
        }),
      ),
      planListRoute(),
    ]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(screen.getByRole('button', { name: '엑셀 올리기' }));
    const dialog = await screen.findByRole('dialog', { name: t.import.title });
    await user.upload(within(dialog).getByLabelText(t.import.fileLabel), excelFile());
    await user.click(within(dialog).getByRole('button', { name: t.import.submit }));

    const row = await within(dialog).findByRole('listitem', { name: '검사기준.xlsx' });
    expect(within(row).getByText(t.import.status.partial)).toBeInTheDocument();
    expect(within(row).getByText(t.import.criteriaCounts(1, 1))).toBeInTheDocument();
    expect(
      within(row).getByText(t.import.failureLine('P-BAD', '엑셀 4행: 없는 코드입니다: EA2')),
    ).toBeInTheDocument();
    expect(within(row).getByText(t.import.partialNote)).toBeInTheDocument();
    expect(within(dialog).getByText(t.import.summary(1, 0, 1))).toBeInTheDocument();
    // 다시 보낼 파일이 없으니 올리기 단추가 사라진다 — 반영된 기준을 한 번 더 만들지 않게.
    expect(within(dialog).queryByRole('button', { name: t.import.submit })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: t.import.retry })).not.toBeInTheDocument();

    const posts = requestsTo(requests, IMPORT_PATH);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(posts[0]?.body).toContain('name="file"');
  });

  it('여러 파일을 차례로 하나씩 새 멱등 키로 올리고, 실패 파일만 다시 올려 모두 성공하면 닫는다(#208)', async () => {
    let call = 0;
    const { requests, user } = renderScreen([
      importRoute(() => {
        call += 1;
        return call !== 2
          ? jsonResponse({ succeeded: 2, failed: [] })
          : jsonResponse(
              {
                errors: [
                  {
                    scope: 'screen',
                    code: 'INVALID',
                    message: '엑셀 파일을 열 수 없습니다. .xlsx 파일인지 확인하세요.',
                  },
                ],
              },
              { status: 400 },
            );
      }),
      planListRoute(),
    ]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(screen.getByRole('button', { name: '엑셀 올리기' }));
    const dialog = await screen.findByRole('dialog', { name: t.import.title });
    await user.upload(within(dialog).getByLabelText(t.import.fileLabel), [
      new File(['a'], 'A.xlsx'),
      new File(['b'], 'B.xlsx'),
    ]);
    expect(within(dialog).getByText(t.import.fileCount(2))).toBeInTheDocument();

    // 잘못 고른 파일 하나만 뺄 수 있다.
    await user.upload(within(dialog).getByLabelText(t.import.fileLabel), [
      new File(['a'], 'A.xlsx'),
      new File(['x'], 'WRONG.xlsx'),
      new File(['b'], 'B.xlsx'),
    ]);
    await user.click(
      within(dialog).getByRole('button', { name: t.import.removeFile('WRONG.xlsx') }),
    );
    expect(within(dialog).queryByText('WRONG.xlsx')).not.toBeInTheDocument();
    expect(within(dialog).getByText(t.import.fileCount(2))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: t.import.submit }));

    // 결과는 파일 목록 한 곳에 — 실패 파일이 위, 사유는 그 줄 바로 아래.
    expect(await within(dialog).findByText(t.import.summary(2, 1, 1))).toBeInTheDocument();
    const rows = within(dialog).getAllByRole('listitem');
    expect(rows.map((item) => item.getAttribute('aria-label'))).toEqual(['B.xlsx', 'A.xlsx']);
    expect(within(rows[0]!).getByText(t.import.status.failed)).toBeInTheDocument();
    expect(
      within(rows[0]!).getByText('엑셀 파일을 열 수 없습니다. .xlsx 파일인지 확인하세요.'),
    ).toBeInTheDocument();
    expect(within(rows[1]!).getByText(t.import.status.success)).toBeInTheDocument();
    // 성공 파일은 뺄 수 없다.
    expect(
      within(dialog).queryByRole('button', { name: t.import.removeFile('A.xlsx') }),
    ).not.toBeInTheDocument();

    const keys = requestsTo(requests, IMPORT_PATH).map((r) => r.headers.get('Idempotency-Key'));
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);

    // 재시도는 실패 파일(B)만 보낸다 — 모두 성공하면 창을 닫는다.
    await user.click(within(dialog).getByRole('button', { name: t.import.retry }));
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: t.import.title })).not.toBeInTheDocument();
    // 성공한 A 는 다시 보내지 않는다 — 재시도로 나간 요청은 하나뿐이다.
    expect(requestsTo(requests, IMPORT_PATH)).toHaveLength(3);
  });

  /* 서버 오류 · 연결 끊김은 앞 기준이 이미 들어갔을 수 있다 — 재시도에서 뺀다(#208 리뷰 반영). */
  it('서버 오류로 끝난 파일은 「확인 필요」로 남기고 재시도하지 않는다', async () => {
    const { requests, user } = renderScreen([
      importRoute(() => jsonResponse({ errors: [] }, { status: 500 })),
      planListRoute(),
    ]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(screen.getByRole('button', { name: '엑셀 올리기' }));
    const dialog = await screen.findByRole('dialog', { name: t.import.title });
    await user.upload(within(dialog).getByLabelText(t.import.fileLabel), excelFile());
    await user.click(within(dialog).getByRole('button', { name: t.import.submit }));

    const row = await within(dialog).findByRole('listitem', { name: '검사기준.xlsx' });
    expect(await within(row).findByText(t.import.status.unknown)).toBeInTheDocument();
    expect(within(row).getByText(t.import.unknownNote)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: t.import.retry })).not.toBeInTheDocument();
    expect(requestsTo(requests, IMPORT_PATH)).toHaveLength(1);
  });

  /* 올리는 중에 Esc 로 창이 닫히면 결과를 볼 곳이 없다(#208 리뷰 반영). */
  it('올리는 중에는 Esc 로 창이 닫히지 않는다', async () => {
    let release: (() => void) | undefined;
    const { user } = renderScreen([
      importRoute(
        () =>
          new Promise<Response>((resolve) => {
            release = () => resolve(jsonResponse({ succeeded: 0, failed: [] }));
          }),
      ),
      planListRoute(),
    ]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(screen.getByRole('button', { name: '엑셀 올리기' }));
    const dialog = await screen.findByRole('dialog', { name: t.import.title });
    await user.upload(within(dialog).getByLabelText(t.import.fileLabel), excelFile());
    await user.click(within(dialog).getByRole('button', { name: t.import.submit }));
    await within(dialog).findByRole('status');

    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(screen.getByRole('dialog', { name: t.import.title })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '엑셀 올리기' })).toBeDisabled();

    release?.();
    expect(await within(dialog).findByText(t.import.status.failed)).toBeInTheDocument();
  });

  it('파일을 읽을 수 없으면 창을 닫지 않고 사유를 배너로 낸다', async () => {
    const { user } = renderScreen([
      importRoute(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'screen',
                code: 'INVALID',
                message: '엑셀 파일을 열 수 없습니다. .xlsx 파일인지 확인하세요.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
      planListRoute(),
    ]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(screen.getByRole('button', { name: '엑셀 올리기' }));
    const dialog = await screen.findByRole('dialog', { name: t.import.title });
    await user.upload(within(dialog).getByLabelText(t.import.fileLabel), excelFile());
    await user.click(within(dialog).getByRole('button', { name: t.import.submit }));

    expect(
      await within(dialog).findByText('엑셀 파일을 열 수 없습니다. .xlsx 파일인지 확인하세요.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: t.import.title })).toBeInTheDocument();
  });
});

const PLAN_DETAIL_PATH = '/quality/inspection-plans/3001';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface EditabilityStub {
  codeEditable: boolean;
  reason: 'EDITABLE' | 'REFERENCED' | 'NOT_COUNTABLE' | 'RECEIVED_FROM_ERP';
  referenceCount?: number | null;
}

const DEFAULT_EDITABILITY: EditabilityStub = { codeEditable: true, reason: 'EDITABLE' };

const planDetailRoute = (
  plan = inspectionPlanFixtures[0]!,
  editability: EditabilityStub = DEFAULT_EDITABILITY,
  etag = '"7"',
): StubRoute => ({
  match: (request) => isGet(request, `${PLANS_PATH}/${String(plan.inspectionPlanId)}`),
  respond: () => jsonResponse({ inspectionPlan: plan, editability }, { headers: { ETag: etag } }),
});

const itemOptionsRoute = (): StubRoute => ({
  match: (request) => isGet(request, '/mdm/items'),
  respond: () =>
    jsonResponse({
      items: [
        {
          itemId: 5001,
          itemCode: 'SYN-ITEM-01',
          itemName: '합성 품목 A',
          itemTypeCode: 'PRODUCT',
          baseUomId: 41,
          lotControlled: true,
          serialControlTypeCode: 'NONE',
          shelfLifeDays: null,
          inspectionRequired: true,
          fifoPolicyCode: 'FIFO',
          negativeStockAllowed: false,
          storageConditionCode: null,
          openedShelfLifeHours: null,
          isActive: true,
        },
        {
          itemId: 5002,
          itemCode: 'SYN-ITEM-02',
          itemName: '합성 품목 B',
          itemTypeCode: 'PRODUCT',
          baseUomId: 41,
          lotControlled: true,
          serialControlTypeCode: 'NONE',
          shelfLifeDays: null,
          inspectionRequired: true,
          fifoPolicyCode: 'FIFO',
          negativeStockAllowed: false,
          storageConditionCode: null,
          openedShelfLifeHours: null,
          isActive: true,
        },
      ],
      page: { page: 1, size: 50, total: 2 },
    }),
});

const routingOptionsRoute = (): StubRoute => ({
  match: (request) => isGet(request, '/planning/routings'),
  respond: () =>
    jsonResponse({
      items: [
        {
          routingId: 7003,
          itemId: 5001,
          routingCode: 'SYN-ROUTE-01',
          routingVersion: 3,
          statusCode: 'DRAFT',
          effectiveFrom: '2026-03-01',
          effectiveTo: null,
        },
      ],
    }),
});

const planSaveRoute = (
  respond: StubRoute['respond'] = () => jsonResponse(inspectionPlanFixtures[0]),
): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && new URL(request.url).pathname === PLAN_DETAIL_PATH,
  respond,
});

const planCreateRoute = (
  respond: StubRoute['respond'] = () =>
    jsonResponse(
      { ...inspectionPlanFixtures[0], inspectionPlanId: 3010, inspectionPlanCode: 'SYN-PLAN-10' },
      { status: 201 },
    ),
): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === PLANS_PATH,
  respond,
});

/** 공통코드 그룹별 값(서버 시드와 같은 코드). 이름은 시험용이다. */
const CODE_VALUES: Record<string, { code: string; codeName: string }[]> = {
  INSPECTION_FREQUENCY: [
    { code: 'WORK_ORDER', codeName: '작업지시' },
    { code: 'PRODUCTION_LOT', codeName: '생산 LOT' },
  ],
  INSPECTION_FREQUENCY_INTERVAL_UOM: [
    { code: 'HOUR', codeName: '시간' },
    { code: 'QUANTITY', codeName: '수량' },
  ],
  INSPECTION_ITEM_SPEC_DATA_TYPE: [
    { code: 'NUMERIC', codeName: '수치' },
    { code: 'TEXT', codeName: '텍스트' },
    { code: 'BOOLEAN', codeName: '불리언' },
  ],
  INSPECTION_ITEM_SPEC_METHOD: [
    { code: 'VISUAL', codeName: '육안' },
    { code: 'MEASUREMENT', codeName: '측정' },
    { code: 'FUNCTIONAL', codeName: '기능' },
  ],
};

const codeValuesRoute = (): StubRoute => ({
  match: (request) => isGet(request, '/mdm/code-values'),
  respond: (request) => {
    const group = new URL(request.url).searchParams.get('codeGroupCode') ?? '';
    const items = (CODE_VALUES[group] ?? []).map((value, index) => ({
      codeValueId: 9000 + index,
      codeGroupId: 1,
      code: value.code,
      codeName: value.codeName,
      displayOrder: index + 1,
      isActive: true,
    }));

    return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
  },
});

const lookupRoutes = (): StubRoute[] => [
  itemOptionsRoute(),
  routingOptionsRoute(),
  codeValuesRoute(),
];

const planForm = (): HTMLElement => screen.getByRole('region', { name: '기준 정보' });

/** 「기준 추가」 창 안의 등록 폼(#208) — 뒤의 상세 칸에도 같은 이름의 구획이 있다. */
const createForm = (): HTMLElement =>
  within(screen.getByRole('dialog', { name: '검사 기준 등록' })).getByRole('region', {
    name: '기준 정보',
  });

/** 기본 정보 폼의 품목은 품목 선택 창에서 고른다(#196) — 칸을 눌러 창을 열고 코드로 고른 뒤 「선택」. */
/** 품목은 칸에서 바로 검색해 고른다 — 창이 열리지 않는다(사용자 지시 2026-11-04). */
const pickPlanItem = async (user: ReturnType<typeof userEvent.setup>, itemCode: string) => {
  await user.click(within(planForm()).getByRole('combobox', { name: '품목' }));
  await user.click(await screen.findByRole('option', { name: new RegExp(itemCode) }));
};

const renderSelectedPlan = (extraRoutes: StubRoute[] = [], search = '?plan=3001') =>
  renderScreen([planListRoute(), planDetailRoute(), ...lookupRoutes(), ...extraRoutes], search);

/**
 * 상세가 도착해 폼이 그려질 때까지 기다린다.
 *
 * 불러오는 중 구획과 폼 구획은 **다른 컴포넌트**라 React가 DOM 노드를 갈아 끼운다 —
 * 기다리기 전에 구획을 잡아 두면 그 노드는 화면에서 떨어져 나가 아무것도 찾지 못한다.
 */
const awaitPlanForm = async (): Promise<HTMLElement> => {
  /* 기본 정보 폼은 「기본 정보 수정」 창 안에 있다(omf-all-around#196) — 닫혀 있으면 연다. */
  /* 카드가 서야(상세 도착) 단추가 있다 — 불러오는 중 구획도 이름이 「기준 정보」라 단추로 기다린다. */
  const editButton = await screen.findByRole('button', { name: '기본 정보 수정' });
  if (screen.queryByRole('region', { name: '기준 정보' }) === null) {
    fireEvent.click(editButton);
  }
  await screen.findByLabelText('기준코드');

  return planForm();
};

/** 기본 정보 수정 창을 열고(닫혀 있으면) 그 안의 칸을 찾는다(omf-all-around#196). */
const findPlanField = async (label: string): Promise<HTMLElement> => {
  await awaitPlanForm();

  return screen.findByLabelText(label);
};

describe('InspectionStandardScreen — 기준 상세 조회', () => {
  it('기준을 고르기 전에는 상세 요청이 나가지 않는다', async () => {
    const { requests } = renderScreen([planListRoute(), planDetailRoute(), ...lookupRoutes()]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    expect(requestsTo(requests, PLAN_DETAIL_PATH)).toHaveLength(0);
  });

  /* 고를 때 한 번, 「기본 정보 수정」 창을 열 때 한 번 더(잠금 토큰을 새로 받는다 · 사용자 보고 2026-11-04). */
  it('기준을 고르면 상세 요청이 한 번 나가고, 수정 창을 열면 다시 받아 폼이 응답 값으로 채워진다', async () => {
    const { requests, user } = renderScreen([
      planListRoute(),
      planDetailRoute(),
      ...lookupRoutes(),
    ]);

    await user.click(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ }));

    expect(await findPlanField('기준코드')).toHaveValue('SYN-PLAN-01');
    expect(screen.getByLabelText('기준명')).toHaveValue('합성 검사기준 A');
    await waitFor(() => {
      expect(requestsTo(requests, PLAN_DETAIL_PATH)).toHaveLength(2);
    });
  });

  it('상세 조회에 실패하면 폼 대신 오류 배너가 나온다', async () => {
    renderScreen(
      [
        planListRoute(),
        {
          match: (request) => isGet(request, PLAN_DETAIL_PATH),
          respond: () => jsonResponse({ message: '상세를 불러오지 못했습니다.' }, { status: 500 }),
        },
        ...lookupRoutes(),
      ],
      '?plan=3001',
    );

    expect(await screen.findByText('상세를 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByLabelText('기준코드')).not.toBeInTheDocument();
  });

  /*
   * 판정의 주인은 codeEditable이다 — 목 서버도 실서버도 codeEditable=false에
   * reason=EDITABLE인 어긋난 조합을 실제로 내려준다.
   */
  it('codeEditable이 거짓이면 reason이 EDITABLE이어도 기준코드를 잠근다', async () => {
    renderScreen(
      [
        planListRoute(),
        planDetailRoute(inspectionPlanFixtures[0], {
          codeEditable: false,
          reason: 'EDITABLE',
          referenceCount: 3,
        }),
        ...lookupRoutes(),
      ],
      '?plan=3001',
    );

    /* 잠긴 코드는 입력칸이 아니라 글자로 낸다(사용자 지시 2026-11-30). */
    expect((await findPlanField('기준코드')).tagName).toBe('P');
    expect(screen.getByLabelText('기준명')).toBeEnabled();
    /* 칸 이름 옆 「변경 불가」 라벨은 두지 않는다(omf-all-around#360) — 사유는 숨긴 설명으로만. */
    expect(screen.queryByText('변경 불가')).toBeNull();
    expect(await findPlanField('기준코드')).toHaveAccessibleDescription(
      '지금은 코드를 바꿀 수 없습니다. 변경이 필요하면 담당자에게 문의하세요.',
    );
  });

  /*
   * 입력하는 동안 캐시가 갱신돼도 사용자가 넣은 값이 서버 값으로 되돌아가면 안 된다.
   * 같은 값을 다시 받으면 객체 동일성이 유지되므로 폼을 다시 세우지 않는다.
   */
  it('입력 중에 상세 캐시가 갱신돼도 입력값이 유지된다', async () => {
    const { user, requests, queryClient } = renderSelectedPlan();

    const name = await findPlanField('기준명');
    await user.type(name, '-편집중');

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['inspection-plans'] });
    });

    await waitFor(() => {
      expect(requestsTo(requests, PLAN_DETAIL_PATH).length).toBeGreaterThan(1);
    });

    expect(screen.getByLabelText('기준명')).toHaveValue('합성 검사기준 A-편집중');
  });

  it('고친 값은 취소로 기준값으로 되돌아간다', async () => {
    const { user } = renderSelectedPlan();

    const name = await findPlanField('기준명');
    await user.type(name, 'X');
    expect(name).toHaveValue('합성 검사기준 AX');

    /* 창의 「취소」는 고친 값을 버리고 창을 닫는다 — 다시 열면 기준값이다(#196). */
    await user.click(within(planForm()).getByRole('button', { name: '취소' }));
    expect(screen.queryByLabelText('기준코드')).not.toBeInTheDocument();

    expect(await findPlanField('기준명')).toHaveValue('합성 검사기준 A');
  });
});

describe('InspectionStandardScreen — 기준 저장', () => {
  it('로컬 검증에 걸리면 요청이 나가지 않고 값을 고치면 오류가 지워진다', async () => {
    const { requests, user } = renderSelectedPlan([planSaveRoute()]);

    await user.clear(await findPlanField('기준명'));
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('필수 입력 항목입니다.')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);

    await user.type(screen.getByLabelText('기준명'), '다시');

    expect(screen.queryByText('필수 입력 항목입니다.')).not.toBeInTheDocument();
  });

  it('저장하면 멱등 키와 상세 경로에서 꺼낸 If-Match를 함께 실어 보낸다', async () => {
    const { requests, user } = renderSelectedPlan([planSaveRoute()]);

    await user.type(await findPlanField('기준명'), 'X');
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));

    await screen.findByText('저장했습니다');

    const put = requests.find((request) => request.method === 'PUT');
    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(put?.headers.get('If-Match')).toBe('"7"');
  });

  it('저장하면 「기본 정보 수정」 창이 닫힌다', async () => {
    const { user } = renderSelectedPlan([planSaveRoute()]);

    await user.type(await findPlanField('기준명'), 'X');
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));

    await screen.findByText('저장했습니다');
    expect(screen.queryByRole('region', { name: '기준 정보' })).not.toBeInTheDocument();
  });

  /* 승인 정보와 사용 여부는 전용 액션으로만 바뀐다 — 수정 본문에 실으면 계약 위반이다. */
  it('저장 본문에 승인 정보와 사용 여부를 싣지 않는다', async () => {
    const { requests, user } = renderSelectedPlan([planSaveRoute()]);

    await user.type(await findPlanField('기준명'), 'X');
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));

    await screen.findByText('저장했습니다');

    const body = JSON.parse(
      requests.find((request) => request.method === 'PUT')?.body ?? '{}',
    ) as Record<string, unknown>;

    expect(body).toEqual({
      inspectionPlanCode: 'SYN-PLAN-01',
      inspectionPlanName: '합성 검사기준 AX',
      inspectionTypeCode: 'IQC',
      itemId: 5001,
      processId: null,
      /* 창을 열면 그 품목의 작성 중 최신 Rev 로 다시 채운다(사용자 지시 2026-11-04). */
      routingId: 7003,
      defaultSkip: false,
    });
    expect('approvedBy' in body).toBe(false);
    expect('approvedAt' in body).toBe(false);
    expect('isActive' in body).toBe(false);
  });

  it('저장 충돌은 원인별 문구와 「최신 불러오기」로 낸다', async () => {
    const { user } = renderSelectedPlan([
      planSaveRoute(() => jsonResponse({ conflictCause: 'erpSync', message: '' }, { status: 409 })),
    ]);

    await user.type(await findPlanField('기준명'), 'X');
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));

    expect(
      await screen.findByText(
        '외부 시스템에서 이 항목이 다시 동기화됐습니다. 최신 내용을 불러온 뒤 다시 저장하세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '최신 불러오기' })).toBeInTheDocument();
  });

  it('「최신 불러오기」를 누르면 상세를 다시 조회한다', async () => {
    const { requests, user } = renderSelectedPlan([
      planSaveRoute(() => jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 })),
    ]);

    await user.type(await findPlanField('기준명'), 'X');
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));
    await user.click(await screen.findByRole('button', { name: '최신 불러오기' }));

    await waitFor(() => {
      expect(requestsTo(requests, PLAN_DETAIL_PATH).length).toBeGreaterThan(1);
    });
  });

  /* 재조회해도 풀리지 않는 실패에 「최신 불러오기」를 내면 입력만 버리게 된다. */
  it('409가 아닌 실패에는 「최신 불러오기」를 내지 않는다', async () => {
    const { user } = renderSelectedPlan([
      planSaveRoute(() =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '' }] },
          { status: 400 },
        ),
      ),
    ]);

    await user.type(await findPlanField('기준명'), 'X');
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('지금은 저장할 수 없는 상태입니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '최신 불러오기' })).not.toBeInTheDocument();
  });

  /* 목 서버도 실서버도 화면이 모르는 필드명을 내려준다. 삼키면 어디에도 보이지 않는 오류가 된다. */
  it('화면이 모르는 필드의 400 오류는 배너로 올린다', async () => {
    const { user } = renderSelectedPlan([
      planSaveRoute(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: '문자열',
                code: 'STANDARD',
                message: '알 수 없는 항목이 거부됐습니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);

    await user.type(await findPlanField('기준명'), 'X');
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('알 수 없는 항목이 거부됐습니다.')).toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 기준 등록', () => {
  it('「기준 추가」를 누르면 빈 등록 폼이 열린다', async () => {
    const { user } = renderScreen([planListRoute(), ...lookupRoutes(), planCreateRoute()]);

    await user.click(await screen.findByRole('button', { name: '기준' }));

    expect(await screen.findByLabelText('기준코드')).toHaveValue('');
    expect(screen.getByLabelText('기준명')).toHaveValue('');
    // 서버가 채우는 값을 미리 지어내 보이지 않는다.
    expect(within(createForm()).queryByText('미승인')).not.toBeInTheDocument();
  });

  /* 아직 없는 자원이라 잠글 대상이 없다 — 계약이 If-Match를 요구하지 않는다. */
  it('등록은 If-Match 없이 멱등 키만 실어 보낸다', async () => {
    const { requests, user } = renderScreen([
      planListRoute(),
      ...lookupRoutes(),
      planCreateRoute(),
      planDetailRoute({ ...inspectionPlanFixtures[0]!, inspectionPlanId: 3010 }),
    ]);

    await user.click(await screen.findByRole('button', { name: '기준' }));
    await user.type(await screen.findByLabelText('기준코드'), 'SYN-PLAN-10');
    await user.type(screen.getByLabelText('기준명'), '합성 검사기준 J');
    await user.click(within(createForm()).getByRole('combobox', { name: '검사 유형' }));
    await user.click(screen.getByRole('option', { name: 'OQC (출하검사)' }));
    await user.click(within(createForm()).getByRole('combobox', { name: '품목' }));
    await user.click(await screen.findByRole('option', { name: /SYN-ITEM-01/ }));
    await user.click(within(createForm()).getByRole('button', { name: '기준 추가' }));

    await screen.findByText('등록했습니다');

    const post = requests.find((request) => request.method === 'POST');
    expect(post?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(post?.headers.get('If-Match')).toBeNull();
    // 라우팅은 고른 품목의 Rev 로 자동으로 채워진다 — 여기서는 보지 않는다.
    expect(JSON.parse(post?.body ?? '{}')).toMatchObject({
      inspectionPlanCode: 'SYN-PLAN-10',
      inspectionPlanName: '합성 검사기준 J',
      inspectionTypeCode: 'OQC',
      itemId: 5001,
      processId: null,
      defaultSkip: false,
    });
  });

  /* 201에는 ETag가 없다 — 새 기준으로 옮겨 상세를 다시 조회해야 잠금 토큰이 생긴다. */
  it('등록에 성공하면 새 기준으로 옮겨 상세를 조회하고 목록도 다시 조회한다', async () => {
    const { requests, user } = renderScreen([
      planListRoute(),
      ...lookupRoutes(),
      planCreateRoute(),
      planDetailRoute({ ...inspectionPlanFixtures[0]!, inspectionPlanId: 3010 }),
    ]);

    await user.click(await screen.findByRole('button', { name: '기준' }));
    await user.type(await screen.findByLabelText('기준코드'), 'SYN-PLAN-10');
    await user.type(screen.getByLabelText('기준명'), '합성 검사기준 J');
    await user.click(within(createForm()).getByRole('combobox', { name: '검사 유형' }));
    await user.click(screen.getByRole('option', { name: 'OQC (출하검사)' }));
    await user.click(within(createForm()).getByRole('combobox', { name: '품목' }));
    await user.click(await screen.findByRole('option', { name: /SYN-ITEM-01/ }));
    await user.click(within(createForm()).getByRole('button', { name: '기준 추가' }));

    await waitFor(() => {
      expect(requestsTo(requests, `${PLANS_PATH}/3010`)).toHaveLength(1);
    });
    expect(planRequests(requests).length).toBeGreaterThan(1);
  });

  /* 필수 칸(기준코드 · 기준명 · 검사 유형)을 다 채우기 전에는 「기준 추가」가 눌리지 않는다(#255 사용자 지시). */
  it('필수 칸을 다 채워야 「기준 추가」가 선다 — 공백만인 칸은 빈 칸이다', async () => {
    const { requests, user } = renderScreen([
      planListRoute(),
      ...lookupRoutes(),
      planCreateRoute(),
    ]);

    await user.click(await screen.findByRole('button', { name: '기준' }));
    const save = () => within(createForm()).getByRole('button', { name: '기준 추가' });
    expect(save()).toBeDisabled();

    await user.type(await screen.findByLabelText('기준코드'), 'SYN-PLAN-10');
    expect(save()).toBeDisabled();
    await user.type(screen.getByLabelText('기준명'), '   ');
    await user.click(within(createForm()).getByRole('combobox', { name: '검사 유형' }));
    await user.click(screen.getByRole('option', { name: 'OQC (출하검사)' }));
    expect(save()).toBeDisabled();

    await user.clear(screen.getByLabelText('기준명'));
    await user.type(screen.getByLabelText('기준명'), '합성 검사기준 J');
    expect(save()).toBeEnabled();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });
});

describe('InspectionStandardScreen — 라우팅 선택의 품목 의존', () => {
  /* 계약이 itemId를 필수 쿼리로 둔다 — 품목이 없으면 보낼 수 없는 요청이다. */
  it('품목이 널인 기준에서는 라우팅 요청이 나가지 않고 라우팅 칸 대신 품목 옆에 안내가 선다', async () => {
    const { requests } = renderScreen(
      [
        planListRoute(),
        planDetailRoute(inspectionPlanFixtures[2]),
        itemOptionsRoute(),
        routingOptionsRoute(),
      ],
      '?plan=3003',
    );

    await awaitPlanForm();
    expect(screen.queryByLabelText('라우팅')).not.toBeInTheDocument();
    expect(screen.queryByText('품목을 선택하면 라우팅이 표시됩니다.')).not.toBeInTheDocument();
    expect(requestsTo(requests, '/planning/routings')).toHaveLength(0);
  });

  /* 상세 머리의 「라우팅 조회」는 걷었다(사용자 지시 2026-11-27). */
  it('품목이 있는 기준에도 상세 머리에 「라우팅 조회」가 없다', async () => {
    renderScreen(
      [
        planListRoute(),
        planDetailRoute(inspectionPlanFixtures[1]),
        ...lookupRoutes(),
        {
          match: (request) => isGet(request, '/mdm/items/5001'),
          respond: () =>
            jsonResponse({
              item: { itemId: 5001, itemCode: 'SYN-ITEM-01', itemName: '합성 품목 A' },
            }),
        },
      ],
      '?plan=3002',
    );

    await screen.findAllByText('SYN-ITEM-01');
    expect(screen.getByRole('button', { name: '기본 정보 수정' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '라우팅 조회' })).not.toBeInTheDocument();
  });

  /* 라우팅 화면 「검사 기준 수정」이 보낸 주소 — 그 기준의 「기본 정보 수정」 창을 바로 연다(사용자 보고 2026-11-05). */
  it('주소에 edit=1 이 있으면 기본 정보 수정 창을 열고 그 키를 지운다', async () => {
    const { router } = renderScreen(
      [planListRoute(), planDetailRoute(inspectionPlanFixtures[1]), ...lookupRoutes()],
      '?plan=3002&edit=1',
    );

    expect(await screen.findByRole('dialog', { name: '기본 정보 수정' })).toBeInTheDocument();
    expect(router?.state.location.search).toBe('?plan=3002');
  });

  it('품목을 고르면 그 품목의 라우팅을 조회한다', async () => {
    const { requests, user } = renderScreen(
      [planListRoute(), planDetailRoute(inspectionPlanFixtures[2]), ...lookupRoutes()],
      '?plan=3003',
    );

    await awaitPlanForm();
    await pickPlanItem(user, 'SYN-ITEM-01');

    await waitFor(() => {
      expect(requestsTo(requests, '/planning/routings')).toHaveLength(1);
    });
    /* 라우팅 칸이 나타나고 작성 중 최신 Rev 가 채워진다(사용자 지시 2026-11-04 · 칸으로 커서를 옮기지 않는다). */
    await waitFor(() => {
      expect(screen.getByLabelText('라우팅')).toHaveTextContent(
        '코드 SYN-ROUTE-01 · 버전 Rev 3작성중',
      );
    });
    expect(requestsTo(requests, '/planning/routings')[0]?.url.searchParams.get('itemId')).toBe(
      '5001',
    );
  });

  /* 다른 품목의 라우팅을 가리키면 안 된다 — 바꾼 품목의 Rev 로 다시 채운다(사용자 지시 2026-11-04 · 작성 중 Rev 우선). */
  it('품목을 바꾸면 그 품목의 작성 중 최신 라우팅으로 바뀐다', async () => {
    const perItem: StubRoute = {
      match: (request) =>
        isGet(request, '/planning/routings') &&
        new URL(request.url).searchParams.get('itemId') === '5002',
      respond: () =>
        jsonResponse({
          items: [
            {
              routingId: 7011,
              itemId: 5002,
              routingCode: 'SYN-ROUTE-02',
              routingVersion: 2,
              statusCode: 'DRAFT',
              effectiveFrom: '2026-03-01',
              effectiveTo: null,
            },
            {
              routingId: 7010,
              itemId: 5002,
              routingCode: 'SYN-ROUTE-02',
              routingVersion: 1,
              statusCode: 'CONFIRMED',
              effectiveFrom: '2026-03-01',
              effectiveTo: null,
            },
          ],
        }),
    };
    const { user } = renderScreen(
      [planListRoute(), planDetailRoute(inspectionPlanFixtures[1]), perItem, ...lookupRoutes()],
      '?plan=3002',
    );

    await awaitPlanForm();
    await waitFor(() => {
      expect(screen.getByLabelText('라우팅')).toHaveTextContent(
        '코드 SYN-ROUTE-01 · 버전 Rev 3작성중',
      );
    });

    await pickPlanItem(user, 'SYN-ITEM-02');

    await waitFor(() => {
      expect(screen.getByLabelText('라우팅')).toHaveTextContent(
        '코드 SYN-ROUTE-02 · 버전 Rev 2작성중',
      );
    });
  });

  it('작성 중 Rev 가 없으면 확정 최신 Rev 를 채운다', async () => {
    const perItem: StubRoute = {
      match: (request) =>
        isGet(request, '/planning/routings') &&
        new URL(request.url).searchParams.get('itemId') === '5002',
      respond: () =>
        jsonResponse({
          items: [
            {
              routingId: 7012,
              itemId: 5002,
              routingCode: 'SYN-ROUTE-02',
              routingVersion: 3,
              statusCode: 'OBSOLETE',
              effectiveFrom: '2026-03-01',
              effectiveTo: null,
            },
            {
              routingId: 7010,
              itemId: 5002,
              routingCode: 'SYN-ROUTE-02',
              routingVersion: 1,
              statusCode: 'CONFIRMED',
              effectiveFrom: '2026-03-01',
              effectiveTo: null,
            },
          ],
        }),
    };
    const { user } = renderScreen(
      [planListRoute(), planDetailRoute(inspectionPlanFixtures[1]), perItem, ...lookupRoutes()],
      '?plan=3002',
    );

    await awaitPlanForm();
    await pickPlanItem(user, 'SYN-ITEM-02');

    await waitFor(() => {
      expect(screen.getByLabelText('라우팅')).toHaveTextContent(
        '코드 SYN-ROUTE-02 · 버전 Rev 1확정',
      );
    });
  });

  /*
   * 품목 목록은 한 쪽만 받는다 — 지정된 품목이 첫 쪽에 없으면 그 품목만 상세로 불러 이름을 낸다.
   * omf-all-around#200: 품목이 많은 DB에서 지정된 품목이 「알 수 없음」으로 보였다.
   */
  it('지정된 품목이 선택 목록에 없으면 품목 상세로 이름을 채운다', async () => {
    const { requests } = renderScreen(
      [
        planListRoute(),
        planDetailRoute({ ...inspectionPlanFixtures[0]!, itemId: 5099 }),
        ...lookupRoutes(),
        {
          match: (request) => isGet(request, '/mdm/items/5099'),
          respond: () =>
            jsonResponse({
              item: {
                itemId: 5099,
                itemCode: 'SYN-ITEM-99',
                itemName: '합성 품목 Z',
                itemTypeCode: 'PRODUCT',
                baseUomId: 41,
                lotControlled: true,
                serialControlTypeCode: 'NONE',
                shelfLifeDays: null,
                inspectionRequired: true,
                fifoPolicyCode: 'FIFO',
                negativeStockAllowed: false,
                storageConditionCode: null,
                openedShelfLifeHours: null,
                isActive: true,
              },
            }),
        },
      ],
      '?plan=3001',
    );

    /* 기본 정보 폼은 「기본 정보 수정」 창 안에 있다(#196). */
    await awaitPlanForm();
    await waitFor(() => {
      expect(within(planForm()).getByRole('combobox', { name: '품목' })).toHaveTextContent(
        'SYN-ITEM-99 · 합성 품목 Z',
      );
    });
    expect(requestsTo(requests, '/mdm/items/5099')).toHaveLength(1);
  });

  it('지정된 품목이 선택 목록에 있으면 품목 상세를 부르지 않는다', async () => {
    const { requests } = renderSelectedPlan();

    await awaitPlanForm();
    await waitFor(() => {
      expect(within(planForm()).getByRole('combobox', { name: '품목' })).toHaveTextContent(
        'SYN-ITEM-01 · 합성 품목 A',
      );
    });
    /* 목록 · 상세 머리의 품목 이름이 한 번 부른다 — 폼은 같은 키를 써서 더 부르지 않는다(#196). */
    expect(requests.filter((request) => request.url.pathname === '/mdm/items/5001')).toHaveLength(
      1,
    );
  });

  it('지정된 품목이 없으면(404) 알 수 없음으로 낸다', async () => {
    renderScreen(
      [
        planListRoute(),
        planDetailRoute({ ...inspectionPlanFixtures[0]!, itemId: 5099 }),
        ...lookupRoutes(),
        {
          match: (request) => isGet(request, '/mdm/items/5099'),
          respond: () => jsonResponse({ message: '' }, { status: 404 }),
        },
      ],
      '?plan=3001',
    );

    await awaitPlanForm();
    await waitFor(() => {
      expect(within(planForm()).getByRole('combobox', { name: '품목' })).toHaveTextContent(
        messages.common.reference.unknown,
      );
    });
    expect(
      within(planForm()).queryByText(
        '선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.',
      ),
    ).not.toBeInTheDocument();
  });

  /* 알리지 않으면 이름이 이유 없이 비어 보이고 사용자는 값이 사라진 줄 안다. */
});

const DEACTIVATE_PATH = `${PLANS_PATH}/3001:deactivate`;

const planActionRoute = (
  action: 'deactivate' | 'activate',
  respond: StubRoute['respond'] = () => jsonResponse(inspectionPlanFixtures[0]),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' && new URL(request.url).pathname === `${PLANS_PATH}/3001:${action}`,
  respond,
});

/**
 * 확인 창 — 「기본 정보 수정」 · 「버전 목록」 창이 함께 열려 있을 수 있어(#196) 그 둘을 뺀 창을 고른다.
 */
const confirmDialogs = (): HTMLElement[] =>
  screen
    .queryAllByRole('dialog')
    .filter(
      (element) =>
        within(element).queryByRole('region', { name: '기준 정보' }) === null &&
        within(element).queryByRole('region', { name: '버전 목록' }) === null &&
        within(element).queryByRole('region', { name: '버전 정보' }) === null,
    );

const dialog = async (): Promise<HTMLElement> =>
  waitFor(() => {
    const [first] = confirmDialogs();
    if (first === undefined) throw new Error('확인 창이 없다');
    return first;
  });

/* 승인 기능은 걷었다(사용자 지시 · omf-all-around#357) — 승인해도 검사 동작이 달라지지 않아 쓰임이 없었다. */
describe('InspectionStandardScreen — 기준 승인(삭제)', () => {
  it('미승인 기준에도 승인 단추 · 승인 여부 칸이 없다', async () => {
    renderSelectedPlan();

    await screen.findByRole('button', { name: '기본 정보 수정' });
    expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
    expect(screen.queryByText('승인 여부')).not.toBeInTheDocument();
  });

  /* 사용 중지는 창 밖, 상세 상자의 「기본 정보 수정」 옆으로 옮겼다(#208). */
  it('기본 정보 수정 창에 승인 · 사용 중지 단추가 없다', async () => {
    renderSelectedPlan();

    const form = await awaitPlanForm();
    expect(within(form).queryByRole('button', { name: '버전 사용 중지' })).not.toBeInTheDocument();
    expect(within(form).queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
  });

  /* 아직 없는 기준에는 걸 대상이 없다 — 등록 창에는 상태 단추를 두지 않는다(#208). */
  it('등록 창에는 승인 · 사용 중지 단추가 없다', async () => {
    const { user } = renderScreen([planListRoute(), ...lookupRoutes()]);

    await user.click(await screen.findByRole('button', { name: '기준' }));

    const form = createForm();
    expect(within(form).getByRole('button', { name: '기준 추가' })).toBeInTheDocument();
    expect(within(form).queryByRole('button', { name: '버전 사용 중지' })).not.toBeInTheDocument();
    expect(within(form).queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 기준 사용 중지', () => {
  /* 같은 기준의 두 액션인데도 규약이 다르다 — 사용 중지는 If-Match 를 요구한다. */
  it('확인하면 If-Match를 함께 실어 보낸다', async () => {
    const { requests, user } = renderSelectedPlan([planActionRoute('deactivate')]);

    await user.click(await screen.findByRole('button', { name: '사용 중지' }));
    await user.click(within(await dialog()).getByRole('button', { name: '사용 중지' }));

    await screen.findByText(t.result.deactivated);

    const posts = requestsTo(requests, DEACTIVATE_PATH);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(posts[0]?.headers.get('If-Match')).toBe('"7"');
  });

  it('확인 전에는 요청이 나가지 않는다', async () => {
    const { requests, user } = renderSelectedPlan([planActionRoute('deactivate')]);

    await user.click(await screen.findByRole('button', { name: '사용 중지' }));

    expect(screen.getByText('검사 기준을 사용 중지하시겠습니까?')).toBeInTheDocument();
    expect(requestsTo(requests, DEACTIVATE_PATH)).toHaveLength(0);
  });

  /* 쓸 수 없는 단추는 두지 않는다(사용자 지시 · #208). */
  it('이미 미사용인 기준에는 사용 중지 단추가 없다', async () => {
    renderScreen(
      [planListRoute(), planDetailRoute(inspectionPlanFixtures[2]), ...lookupRoutes()],
      '?plan=3003',
    );

    await screen.findByRole('button', { name: '기본 정보 수정' });
    expect(screen.queryByRole('button', { name: '사용 중지' })).not.toBeInTheDocument();
  });

  /* 미사용 기준은 같은 자리에 「재사용」이 선다(사용자 지시 2026-11-04). 사용 중이면 없다. */
  it('미사용 기준은 재사용 단추가 서고, 확인하면 If-Match 를 실어 다시 사용한다', async () => {
    const inactive = { ...inspectionPlanFixtures[0]!, isActive: false };
    const { requests, user } = renderScreen(
      [planListRoute(), planDetailRoute(inactive), ...lookupRoutes(), planActionRoute('activate')],
      '?plan=3001',
    );

    await user.click(await screen.findByRole('button', { name: '재사용' }));
    expect(screen.getByText('검사 기준을 다시 사용하시겠습니까?')).toBeInTheDocument();
    expect(requestsTo(requests, `${PLANS_PATH}/3001:activate`)).toHaveLength(0);

    await user.click(within(await dialog()).getByRole('button', { name: '다시 사용' }));
    await screen.findByText(t.result.activated);

    const posts = requestsTo(requests, `${PLANS_PATH}/3001:activate`);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('If-Match')).toBe('"7"');
  });

  it('사용 중인 기준에는 재사용 단추가 없다', async () => {
    renderSelectedPlan();

    await screen.findByRole('button', { name: '사용 중지' });
    expect(screen.queryByRole('button', { name: '재사용' })).not.toBeInTheDocument();
  });

  /* 사용 중지에는 409가 있다(계약 실측) — 재조회하면 풀린다. */
  it('충돌이면 원인 문구와 「최신 불러오기」가 확인 창 안에 나온다', async () => {
    const { user } = renderSelectedPlan([
      planActionRoute('deactivate', () =>
        jsonResponse({ conflictCause: 'workerLease', message: '' }, { status: 409 }),
      ),
    ]);

    await user.click(await screen.findByRole('button', { name: '사용 중지' }));
    await user.click(within(await dialog()).getByRole('button', { name: '사용 중지' }));

    expect(
      await screen.findByText(
        '다른 작업에서 이 항목을 처리하는 중입니다. 잠시 뒤 최신 내용을 불러와 다시 저장하세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '최신 불러오기' })).toBeInTheDocument();
  });
});

const VERSIONS_PATH = '/quality/inspection-plan-versions';

const versionListRoute = (items = inspectionPlanVersionFixtures): StubRoute => ({
  match: (request) => isGet(request, VERSIONS_PATH),
  respond: () => jsonResponse({ items }),
});

const versionCreateRoute = (
  respond: StubRoute['respond'] = () =>
    jsonResponse(
      { ...inspectionPlanVersionFixtures[0], inspectionPlanVersionId: 4010, planVersion: 1 },
      { status: 201 },
    ),
): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === VERSIONS_PATH,
  respond,
});

const newRevisionRoute = (
  sourceVersionId = 4002,
  respond: StubRoute['respond'] = () =>
    jsonResponse(
      { ...inspectionPlanVersionFixtures[0], inspectionPlanVersionId: 4003, planVersion: 3 },
      { status: 201 },
    ),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' &&
    new URL(request.url).pathname === `${VERSIONS_PATH}/${String(sourceVersionId)}:new-revision`,
  respond,
});

/**
 * 버전 목록은 「버전 목록」 창 안에 있다(omf-all-around#196) — 창이 닫혀 있으면 열고 그 안의 구획을 돌려준다.
 * 줄을 고르면 창이 닫히므로 다시 볼 때마다 이 함수로 연다.
 */
/**
 * 버전 띠의 [버전 ▾] 펼침에서 항목 하나를 누른다(사용자 결정 2026-12-07 시안 B) — 목록 · 비교 · 이력은 펼침 안에 있다.
 * 펼침이 닫혀 있으면 먼저 연다.
 */
const clickVersionMenu = async (name: string): Promise<void> => {
  if (screen.queryByRole('button', { name }) === null) {
    fireEvent.click(await screen.findByRole('button', { name: '버전' }));
  }
  fireEvent.click(await screen.findByRole('button', { name }));
};

const versionPane = async (): Promise<HTMLElement> => {
  /* 창 이름 계산은 jsdom 에서 겹친 창일 때 재귀가 깊어진다 — 창 안의 구획으로 열림을 가린다. */
  if (screen.queryByRole('region', { name: '버전 목록' }) === null) {
    await clickVersionMenu('버전 목록');
  }
  const region = await screen.findByRole('region', { name: '버전 목록' });
  /* 주 액션(버전 등록 · 신규 버전 발행)과 「닫기」는 구획 밖 창 머리 · 바닥에 있다 — 창 전체를 돌려준다. */
  return region.closest('dialog') ?? region;
};

const versionRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, VERSIONS_PATH);

/** 넘긴 규칙이 기본 규칙보다 **앞선다** — 스텁은 첫 일치를 쓰므로 이 순서가 곧 덮어쓰기다. */
/* 작성중 버전이 있으면 발행이 막힌다(#196) — 발행 흐름을 보는 시험은 확정 버전만 있는 목록을 쓴다. */
const confirmedOnlyVersionListRoute = (): StubRoute =>
  versionListRoute(
    inspectionPlanVersionFixtures.map((version) => ({ ...version, statusCode: 'CONFIRMED' })),
  );

const renderVersions = (extraRoutes: StubRoute[] = [], search = '?plan=3001') =>
  renderScreen(
    [...extraRoutes, planListRoute(), planDetailRoute(), versionListRoute(), ...lookupRoutes()],
    search,
  );

describe('InspectionStandardScreen — 버전 목록', () => {
  /* 표의 「상태」 칸(#208) — 목록이 오면 줄마다 그 기준의 버전 목록을 한 번씩 받는다. */
  it('목록이 오면 줄마다 버전 상태를 한 번씩 조회해 상태 칸에 보인다', async () => {
    const { requests } = renderScreen([planListRoute(), versionListRoute(), ...lookupRoutes()]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await waitFor(() => {
      expect(versionRequests(requests)).toHaveLength(inspectionPlanFixtures.length);
    });
    const ids = versionRequests(requests).map((request) =>
      request.url.searchParams.get('inspectionPlanId'),
    );
    expect(new Set(ids).size).toBe(inspectionPlanFixtures.length);
  });

  it('기준을 고르면 기준 번호를 실은 버전 요청이 한 번 나가고 목록이 그려진다', async () => {
    const { requests, user } = renderScreen([
      planListRoute(),
      planDetailRoute(),
      versionListRoute(),
      ...lookupRoutes(),
    ]);

    await user.click(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ }));

    expect(
      await within(await versionPane()).findByRole('button', { name: '버전 2' }),
    ).toBeInTheDocument();

    /*
     * 표의 상태 칸과 같은 캐시를 쓴다 — 상세가 붙으며 한 번 더 새로 받을 수 있다. 기준 3001 의 버전 요청이 있으면 된다.
     */
    const gets = versionRequests(requests).filter(
      (request) =>
        request.method === 'GET' && request.url.searchParams.get('inspectionPlanId') === '3001',
    );
    expect(gets.length).toBeGreaterThan(0);
  });

  /* 목록에서 기준을 고르면 버전 목록 창 없이 최신 버전으로 바로 조회한다(사용자 지시 · #196) — 작성중인 버전 2 를 고른다(omf-all-around#227). */
  it('목록에서 기준을 고르면 창을 띄우지 않고 작성중인 최신 버전을 바로 고른다', async () => {
    const { user } = renderScreen([
      planListRoute(),
      planDetailRoute(),
      versionListRoute(),
      ...lookupRoutes(),
    ]);

    await user.click(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ }));

    await waitFor(() => {
      expect(screen.queryAllByText('버전을 선택하세요')).toHaveLength(0);
    });
    expect(screen.queryByRole('region', { name: '버전 목록' })).not.toBeInTheDocument();
    expect(within(await versionPane()).getByRole('button', { name: '버전 2' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  /* 폐기 버전은 고르지 않는다 — 확정된 버전 1 로 간다. */
  it('최신 버전이 폐기면 확정된 버전을 고른다', async () => {
    const { user } = renderScreen([
      planListRoute(),
      planDetailRoute(),
      {
        match: (request) => isGet(request, VERSIONS_PATH),
        respond: () =>
          jsonResponse({
            items: inspectionPlanVersionFixtures.map((version) =>
              version.planVersion === 2 ? { ...version, statusCode: 'OBSOLETE' } : version,
            ),
          }),
      },
      ...lookupRoutes(),
    ]);

    await user.click(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ }));

    await waitFor(() => {
      expect(screen.queryAllByText('버전을 선택하세요')).toHaveLength(0);
    });
    expect(within(await versionPane()).getByRole('button', { name: '버전 1' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  /* 고른 기준을 다시 누르면 선택이 풀려 처음 화면(「검사 기준을 선택해 주세요」)으로 돌아간다(사용자 지시 · #196). */
  it('고른 기준을 다시 누르면 선택이 풀린다', async () => {
    const { user } = renderVersions([], '?plan=3001&ver=4001');

    const code = await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });
    expect(code).toHaveAttribute('aria-current', 'true');

    await user.click(code);

    expect(await screen.findByText('검사 기준을 선택하세요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /, 합성 검사기준 A$/ })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('버전을 누르면 주소에 남아 선택 표식이 붙는다', async () => {
    const { user } = renderVersions();

    await user.click(await within(await versionPane()).findByRole('button', { name: '버전 1' }));

    expect(within(await versionPane()).getByRole('button', { name: '버전 1' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('주소의 ver로 버전 선택이 복원된다', async () => {
    renderVersions([], '?plan=3001&ver=4001');

    expect(
      await within(await versionPane()).findByRole('button', { name: '버전 1' }),
    ).toHaveAttribute('aria-current', 'true');
  });

  /* 다른 기준의 버전을 가리키면 안 된다. */
  it('기준을 바꾸면 버전 선택이 지워진다', async () => {
    const { user } = renderScreen(
      [
        planListRoute(),
        planDetailRoute(),
        planDetailRoute(inspectionPlanFixtures[1]),
        /* 옮겨 간 기준에는 폐기 버전뿐이다 — 최신 버전 자동 고르기(#196)가 끼어들지 않는다. */
        {
          match: (request) =>
            isGet(request, VERSIONS_PATH) &&
            new URL(request.url).searchParams.get('inspectionPlanId') === '3002',
          respond: () =>
            jsonResponse({
              items: inspectionPlanVersionFixtures.map((version) => ({
                ...version,
                inspectionPlanId: 3002,
                statusCode: 'OBSOLETE',
              })),
            }),
        },
        versionListRoute(),
        ...lookupRoutes(),
      ],
      '?plan=3001&ver=4001',
    );

    expect(
      await within(await versionPane()).findByRole('button', { name: '버전 1' }),
    ).toHaveAttribute('aria-current', 'true');

    await user.click(screen.getByRole('button', { name: /, 합성 검사기준 B$/ }));

    expect(within(await versionPane()).getByRole('button', { name: '버전 1' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('버전 조회에 실패하면 목록 대신 오류 배너가 나온다', async () => {
    renderScreen(
      [
        planListRoute(),
        planDetailRoute(),
        {
          match: (request) => isGet(request, VERSIONS_PATH),
          respond: () => jsonResponse({ message: '버전을 불러오지 못했습니다.' }, { status: 500 }),
        },
        ...lookupRoutes(),
      ],
      '?plan=3001',
    );

    /* 목록은 공장(사업부)을 정한 뒤 부른다 — 목록이 선 뒤에 본다(그 사이 상세가 다시 그려진다). */
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });
    expect(await screen.findByText('버전을 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByText('등록된 버전이 없습니다')).not.toBeInTheDocument();
  });

  /*
   * 미인식을 잠금으로 두면 실서버가 다른 문자열을 쓰는 순간 작성중 버전도 편집할 수 없다.
   * 원문을 그대로 내고 편집을 연다 — 서버 400이 최종 방어선이다.
   */
  it('인식하지 못한 상태 코드는 원문을 그대로 배지에 낸다', async () => {
    renderVersions([
      versionListRoute([{ ...inspectionPlanVersionFixtures[0]!, statusCode: 'IN_REVIEW' }]),
    ]);

    expect(await within(await versionPane()).findByText('IN_REVIEW')).toBeInTheDocument();
  });

  it('빈 상태 코드는 작성중으로 낸다', async () => {
    renderVersions([versionListRoute([{ ...inspectionPlanVersionFixtures[0]!, statusCode: '' }])]);

    expect(await within(await versionPane()).findByText('작성중')).toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 신규 버전 두 갈래', () => {
  it('버전이 0건이면 중 페인 액션이 「버전 등록」이다', async () => {
    renderVersions([versionListRoute([])]);

    expect(
      await within(await versionPane()).findByRole('button', { name: '버전 등록' }),
    ).toBeInTheDocument();
    expect(
      within(await versionPane()).queryByRole('button', { name: '신규 버전 발행' }),
    ).not.toBeInTheDocument();
  });

  it('버전이 1건 이상이면 중 페인 액션이 「신규 버전 발행」이다', async () => {
    renderVersions([confirmedOnlyVersionListRoute()]);

    expect(
      await within(await versionPane()).findByRole('button', { name: '신규 버전 발행' }),
    ).toBeInTheDocument();
    expect(
      within(await versionPane()).queryByRole('button', { name: '버전 등록' }),
    ).not.toBeInTheDocument();
  });

  /* 버전이 0건이면 복사할 원본이 없다 — 생성 경로를 쓴다. */
  it('「버전 등록」의 저장은 생성 경로로 나가고 기준 번호를 싣는다', async () => {
    const { requests, user } = renderVersions([versionListRoute([]), versionCreateRoute()]);

    await user.click(await within(await versionPane()).findByRole('button', { name: '버전 등록' }));

    const form = screen.getByRole('region', { name: '버전 정보' });
    // 적용 시작일 칸은 없다 — 서버가 등록한 날로 정한다(사용자 지시 2026-11-30 · 서버 #1179).
    expect(within(form).queryByLabelText('적용 시작일')).toBeNull();
    await user.click(within(form).getByRole('combobox', { name: '검사 방식' }));
    await user.click(screen.getByRole('option', { name: '샘플링(LOT 단위)' }));
    await user.type(within(form).getByLabelText(/샘플 비율/), '10');
    await user.click(within(form).getByRole('button', { name: '버전 등록' }));

    await screen.findByText('등록했습니다');

    const post = versionRequests(requests).find((request) => request.method === 'POST');
    expect(post?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(post?.headers.get('If-Match')).toBeNull();

    const body = JSON.parse(post?.body ?? '{}') as Record<string, unknown>;
    expect(body.inspectionPlanId).toBe(3001);
    expect('effectiveFrom' in body).toBe(false);
    expect('effectiveTo' in body).toBe(false);
    expect(body.samplingMethodCode).toBe('SAMPLE_BY_LOT');
    expect(body.samplingRatio).toBe(10);
    // 검사 주기는 기록용이라 싣지 않는다(omf-all-around#263).
    expect('inspectionFrequencyCode' in body).toBe(false);
    expect('planVersion' in body).toBe(false);
    expect('statusCode' in body).toBe(false);
  });

  /* 버전이 1건 이상이면 개정 경로다 — 생성 경로를 부르면 유일 제약을 위반한다. */
  it('「신규 버전 발행」은 개정 경로로 나가고 본문이 없다', async () => {
    const { requests, user } = renderVersions([
      confirmedOnlyVersionListRoute(),
      newRevisionRoute(),
    ]);

    await user.click(
      await within(await versionPane()).findByRole('button', { name: '신규 버전 발행' }),
    );

    /* 발행이 성공하면 알림 대신 버전 목록 창이 닫히고 새 버전이 선다(사용자 지시 #196). */
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: '버전 목록' })).not.toBeInTheDocument();
    });

    const posts = requestsTo(requests, `${VERSIONS_PATH}/4002:new-revision`);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toBe('');
    expect(posts[0]?.headers.get('If-Match')).toBeNull();
    // 생성 경로를 부르지 않는다.
    expect(versionRequests(requests).filter((request) => request.method === 'POST')).toHaveLength(
      0,
    );
  });

  /*
   * 계약이 목록을 판 번호 내림차순으로 준다 — 첫 행이 최신이다.
   * 마지막 행을 대상으로 삼으면 옛 판을 복사하게 된다.
   */
  it('아무것도 고르지 않았으면 목록 첫 행을 원본으로 삼는다', async () => {
    const { requests, user } = renderVersions([
      confirmedOnlyVersionListRoute(),
      newRevisionRoute(4002),
    ]);

    await user.click(
      await within(await versionPane()).findByRole('button', { name: '신규 버전 발행' }),
    );
    /* 발행이 성공하면 알림 대신 버전 목록 창이 닫히고 새 버전이 선다(사용자 지시 #196). */
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: '버전 목록' })).not.toBeInTheDocument();
    });

    expect(requestsTo(requests, `${VERSIONS_PATH}/4002:new-revision`)).toHaveLength(1);
    expect(requestsTo(requests, `${VERSIONS_PATH}/4001:new-revision`)).toHaveLength(0);
  });

  it('버전을 골랐으면 그 버전을 원본으로 삼는다', async () => {
    const { requests, user } = renderVersions(
      [confirmedOnlyVersionListRoute(), newRevisionRoute(4001)],
      '?plan=3001&ver=4001',
    );

    await user.click(
      await within(await versionPane()).findByRole('button', { name: '신규 버전 발행' }),
    );
    /* 발행이 성공하면 알림 대신 버전 목록 창이 닫히고 새 버전이 선다(사용자 지시 #196). */
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: '버전 목록' })).not.toBeInTheDocument();
    });

    expect(requestsTo(requests, `${VERSIONS_PATH}/4001:new-revision`)).toHaveLength(1);
  });

  /* 201에는 ETag가 없다 — 새 버전으로 옮겨 다시 조회해야 잠금 토큰이 생긴다. */
  it('발행에 성공하면 새 버전으로 옮기고 버전 목록을 다시 조회한다', async () => {
    const { requests, user } = renderVersions([
      confirmedOnlyVersionListRoute(),
      newRevisionRoute(),
    ]);

    await within(await versionPane()).findByRole('button', { name: '신규 버전 발행' });
    const before = versionRequests(requests).filter((request) => request.method === 'GET').length;

    await user.click(within(await versionPane()).getByRole('button', { name: '신규 버전 발행' }));
    /* 발행이 성공하면 알림 대신 버전 목록 창이 닫히고 새 버전이 선다(사용자 지시 #196). */
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: '버전 목록' })).not.toBeInTheDocument();
    });

    await waitFor(() => {
      expect(
        versionRequests(requests).filter((request) => request.method === 'GET').length,
      ).toBeGreaterThan(before);
    });
  });

  /*
   * 원본이 확정이 아니면 서버가 거부한다 — 화면은 막지 않는다(상태 어휘가 미확정이다).
   * 재조회해도 풀리지 않으므로 「최신 불러오기」를 내지 않는다.
   */
  it('상태 잠김은 「최신 불러오기」 없는 배너로 낸다', async () => {
    const { user } = renderVersions([
      confirmedOnlyVersionListRoute(),
      newRevisionRoute(4002, () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'screen',
                code: 'STATE_LOCKED',
                message: '확정된 버전에서만 신규 버전을 발행할 수 있습니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);

    await user.click(
      await within(await versionPane()).findByRole('button', { name: '신규 버전 발행' }),
    );

    expect(
      await screen.findByText('확정된 버전에서만 신규 버전을 발행할 수 있습니다.'),
    ).toBeInTheDocument();
    expect(screen.getByText('지금은 저장할 수 없는 상태입니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '최신 불러오기' })).not.toBeInTheDocument();
  });

  it('기준에 저장하지 않은 변경이 있으면 발행이 비활성이고 사유가 보인다', async () => {
    const { user } = renderVersions([confirmedOnlyVersionListRoute(), newRevisionRoute()]);

    await user.type(await findPlanField('기준명'), 'X');

    expect(
      within(await versionPane()).getByRole('button', { name: '신규 버전 발행' }),
    ).toBeDisabled();
    /* 사유는 버전 구획 머리와 버전 목록 창 두 곳의 단추에 붙는다. */
    expect(
      screen.getAllByText(
        '신규 버전 발행은 저장하지 않은 변경이 있으면 할 수 없습니다. 먼저 저장하거나 취소하세요.',
      ).length,
    ).toBeGreaterThan(0);
  });

  it('등록 폼에서 로컬 검증에 걸리면 요청이 나가지 않는다', async () => {
    const { requests, user } = renderVersions([versionListRoute([]), versionCreateRoute()]);

    await user.click(await within(await versionPane()).findByRole('button', { name: '버전 등록' }));

    const form = screen.getByRole('region', { name: '버전 정보' });
    /* 검사 방식은 전수검사로 시작하고 적용 기간 칸은 없다 — 합격 허용 불량 수 음수로 검증을 건다. */
    fireEvent.change(within(form).getByLabelText('합격 허용 불량 수'), {
      target: { value: '-1' },
    });
    await user.click(within(form).getByRole('button', { name: '버전 등록' }));

    expect(
      await screen.findByText('합격 허용 불량 수는 0 이상의 숫자여야 합니다.'),
    ).toBeInTheDocument();
    /* 아직 없는 버전에는 전이할 대상이 없다 — 작성 취소 · 확정 · 폐기를 두지 않는다(#208). */
    expect(within(form).queryByRole('button', { name: '확정' })).not.toBeInTheDocument();
    expect(within(form).queryByRole('button', { name: '버전 사용 중지' })).not.toBeInTheDocument();
    expect(versionRequests(requests).filter((request) => request.method === 'POST')).toHaveLength(
      0,
    );
  });

  /* 작성중 판은 기준당 하나만 둔다(사용자 지시 · #196) — 서버가 막지 않아 화면이 먼저 막는다. */
  it('작성중 버전이 있으면 확정 버전을 골라도 발행 단추 대신 안내만 보인다', async () => {
    const { requests } = renderVersions([newRevisionRoute(4001)], '?plan=3001&ver=4001');

    await waitFor(async () => {
      expect(
        within(await versionPane()).queryByRole('button', { name: '신규 버전 발행' }),
      ).not.toBeInTheDocument();
    });
    expect(
      screen.getAllByText('버전 2가 작성 중입니다. 확정하거나 작성을 취소해 주세요.').length,
    ).toBeGreaterThan(0);
    expect(requestsTo(requests, `${VERSIONS_PATH}/4001:new-revision`)).toHaveLength(0);
  });
});

const VERSION_DETAIL_PATH = `${VERSIONS_PATH}/4002`;
const ITEMS_PATH = `${VERSIONS_PATH}/4002/items`;

const versionDetailRoute = (
  version = inspectionPlanVersionFixtures[0]!,
  etag = '"11"',
): StubRoute => ({
  match: (request) => isGet(request, `${VERSIONS_PATH}/${String(version.inspectionPlanVersionId)}`),
  respond: () =>
    jsonResponse(
      { inspectionPlanVersion: version, editability: DEFAULT_EDITABILITY },
      { headers: { ETag: etag } },
    ),
});

const itemSpecFixture = {
  inspectionItemSpecId: 5101,
  inspectionPlanVersionId: 4002,
  sequenceNo: 10,
  inspectionItemCode: 'SYN-ITEM-CODE-01',
  inspectionItemName: '합성 항목 A',
  // 단위·기준값·상하한이 있는 항목이라 수치다 — 그 칸들은 수치일 때만 보인다(2026-11-10).
  dataTypeCode: 'NUMERIC',
  uomId: 41,
  targetValue: 10,
  lowerLimit: 9,
  upperLimit: 11,
  measurementCount: 3,
  inspectionMethodCode: null,
  defaultInspectionEquipmentId: null,
  requiredFlag: true,
  automaticJudgment: true,
};

const itemListRoute = (versionId = 4002, items: unknown[] = [itemSpecFixture]): StubRoute => ({
  match: (request) => isGet(request, `${VERSIONS_PATH}/${String(versionId)}/items`),
  respond: () => jsonResponse({ items }),
});

const versionSaveRoute = (
  respond: StubRoute['respond'] = () => jsonResponse(inspectionPlanVersionFixtures[0]),
): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && new URL(request.url).pathname === VERSION_DETAIL_PATH,
  respond,
});

const versionTransitionRoute = (
  action: 'confirm' | 'obsolete' | 'reactivate',
  versionId = 4002,
  respond: StubRoute['respond'] = () => jsonResponse(inspectionPlanVersionFixtures[0]),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' &&
    new URL(request.url).pathname === `${VERSIONS_PATH}/${String(versionId)}:${action}`,
  respond,
});

const versionForm = (): HTMLElement => screen.getByRole('region', { name: '버전 정보' });

/** 버전 상세가 도착해 폼이 그려질 때까지 기다린다 — 불러오는 중 구획과 폼 구획은 다른 컴포넌트다. */
const awaitVersionForm = async (): Promise<HTMLElement> =>
  /* 고른 버전의 상세가 다 그려질 때까지(검사 조건 표) — 읽기 그대로 둔다. */
  screen.findByRole('region', { name: '버전 설정' });

/**
 * 버전 정보 칸 — 수정 모드에서 검사 조건 자리에 선다(사용자 결정 2026-12-07 시안 B · 종전 「버전 설정 수정」 창). 고칠 수 있는
 * 버전에만 [수정]이 선다. 읽기면 [수정]을 눌러 연다.
 */
const openVersionForm = async (): Promise<HTMLElement> => {
  await startEditing();
  return screen.findByRole('region', { name: '버전 정보' });
};

/** 수정 모드로 — 버전 띠의 [수정](시안 B). 이미 수정 중이면 그대로. */
const startEditing = async (): Promise<void> => {
  if (screen.queryByRole('region', { name: '버전 정보' }) !== null) return;
  fireEvent.click(await screen.findByRole('button', { name: '수정' }));
  await screen.findByRole('region', { name: '버전 정보' });
};

const renderSelectedVersion = (extraRoutes: StubRoute[] = [], search = '?plan=3001&ver=4002') =>
  renderScreen(
    [
      ...extraRoutes,
      planListRoute(),
      planDetailRoute(),
      versionListRoute(),
      versionDetailRoute(),
      itemListRoute(),
      ...lookupRoutes(),
    ],
    search,
  );

describe('InspectionStandardScreen — 버전 상세와 샘플 비율 표기', () => {
  it('버전을 고르면 상세 요청이 한 번 나가고 폼이 응답 값으로 채워진다', async () => {
    const { requests, user } = renderScreen(
      [
        planListRoute(),
        planDetailRoute(),
        versionListRoute(),
        versionDetailRoute(),
        itemListRoute(),
        ...lookupRoutes(),
      ],
      '?plan=3001',
    );

    await user.click(await within(await versionPane()).findByRole('button', { name: '버전 2' }));

    expect(await within(await openVersionForm()).findByLabelText('샘플 비율(%)')).toHaveValue(30);
    expect(requestsTo(requests, VERSION_DETAIL_PATH)).toHaveLength(1);
  });

  it('버전을 고르기 전에는 상세 요청이 나가지 않는다', async () => {
    const { requests } = renderScreen(
      [
        planListRoute(),
        planDetailRoute(),
        versionListRoute(),
        versionDetailRoute(),
        itemListRoute(),
        ...lookupRoutes(),
      ],
      '?plan=3001',
    );
    await within(await versionPane()).findByRole('button', { name: '버전 2' });

    expect(requestsTo(requests, VERSION_DETAIL_PATH)).toHaveLength(0);
  });

  /*
   * 단위를 라벨에 박지 않으면 30을 30개로 읽는다. 「비율이 아니라 개수」를 밝히던
   * 보조 안내는 그 어긋남이 사라져 함께 없앴다(#201).
   */
  it('샘플 비율 라벨이 단위를 담고 옛 보조 안내가 남지 않는다', async () => {
    renderSelectedVersion();

    // 음성 단언은 짝 양성과 같은 시점에 잰다 — 폼이 도착한 뒤에 잰다.
    expect(
      await within(await openVersionForm()).findByLabelText('샘플 비율(%)'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/비율\(%\)이 아니라/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/샘플 수량/)).not.toBeInTheDocument();
  });

  it('0인 합격판정개수가 빈 칸으로 뭉개지지 않는다', async () => {
    renderSelectedVersion();

    expect(await within(await openVersionForm()).findByLabelText('합격 허용 불량 수')).toHaveValue(
      0,
    );
  });

  /* 2026-09-03 확정된 공통 상태 코드이므로 이전의 임시 안내를 더는 노출하지 않는다. */
  it('상태 임시 안내가 남지 않는다', async () => {
    renderSelectedVersion();

    await awaitVersionForm();

    expect(screen.queryByText(/상태 표시는 임시입니다/)).not.toBeInTheDocument();
  });

  it('버전 상세 조회에 실패하면 폼 대신 오류 배너가 나온다', async () => {
    renderSelectedVersion([
      {
        match: (request) => isGet(request, VERSION_DETAIL_PATH),
        respond: () =>
          jsonResponse({ message: '버전 정보를 불러오지 못했습니다.' }, { status: 500 }),
      },
    ]);

    expect(await screen.findByText('버전 정보를 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByLabelText('샘플 비율(%)')).not.toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 버전 저장', () => {
  it('저장이 멱등 키와 If-Match를 함께 실어 나가고 금지 항목을 싣지 않는다', async () => {
    const { requests, user } = renderSelectedVersion([versionSaveRoute()]);

    const form = await openVersionForm();
    fireEvent.change(within(form).getByLabelText('샘플 비율(%)'), { target: { value: '40' } });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    await screen.findByText('저장했습니다');

    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === VERSION_DETAIL_PATH,
    );
    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(put?.headers.get('If-Match')).toBe('"11"');

    const body = JSON.parse(put?.body ?? '{}') as Record<string, unknown>;
    expect(body.samplingRatio).toBe(40);
    expect('inspectionPlanId' in body).toBe(false);
    expect('planVersion' in body).toBe(false);
    expect('statusCode' in body).toBe(false);
  });

  /* 열어 두면 저장이 된 건지 헷갈린다 — 저장이 끝나면 「버전 설정 수정」 창을 닫는다. */
  it('저장에 성공하면 버전 설정 수정 창이 닫힌다', async () => {
    const { user } = renderSelectedVersion([versionSaveRoute()]);

    const form = await openVersionForm();
    fireEvent.change(within(form).getByLabelText('샘플 비율(%)'), { target: { value: '40' } });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    await screen.findByText('저장했습니다');

    expect(screen.queryByRole('region', { name: '버전 정보' })).not.toBeInTheDocument();
  });

  /*
   * 비율은 그대로 실린다 — 수량으로 환산하지 않는다. 비운 샘플 개수는 null 로 실려
   * 비율과 함께 남지 않는다(omf-all-around#201 · 둘 중 하나만).
   */
  it('저장 본문에 비율이 입력값 그대로 실리고 비운 샘플 개수는 null 이다', async () => {
    const { requests, user } = renderSelectedVersion([versionSaveRoute()]);

    const form = await openVersionForm();
    fireEvent.change(within(form).getByLabelText('샘플 비율(%)'), { target: { value: '30.5' } });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    await screen.findByText('저장했습니다');

    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === VERSION_DETAIL_PATH,
    );
    const body = JSON.parse(put?.body ?? '{}') as Record<string, unknown>;

    // 음성 단언은 짝 양성과 같은 시점에 잰다 — 값이 실려 있음을 먼저 확인한다.
    expect(body.samplingRatio).toBe(30.5);
    expect(body.samplingQty).toBeNull();
  });

  /**
   * ⭐ **계약의 `samplingRatio` 오류가 그 칸에 붙는다.** 글자가 화면 어딘가에 있는지만 재면
   * `VERSION_FORM_FIELDS`의 이름이 어긋나 오류가 배너로 밀려도 통과한다. 접근 설명과
   * `aria-invalid`를 함께 재서 서버 필드 이름 → 공용 분해 → 입력칸의 전선을 끝까지 문다.
   */
  it('서버의 샘플 비율 필드 오류가 입력칸에 인라인으로 붙는다', async () => {
    const { user } = renderSelectedVersion([
      versionSaveRoute(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'samplingRatio',
                code: 'INVALID',
                message: '합성 샘플 비율 서버 오류',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);

    const form = await openVersionForm();
    const input = within(form).getByLabelText('샘플 비율(%)');
    fireEvent.change(input, { target: { value: '40' } });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    await screen.findByText('합성 샘플 비율 서버 오류');
    expect(input).toHaveAccessibleDescription('합성 샘플 비율 서버 오류');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getAllByText('합성 샘플 비율 서버 오류')).toHaveLength(1);
  });

  /*
   * 두 칸의 하한 규칙이 서로 다르다 — 하나로 뭉뚱그리면 0이 잘못 막히거나 잘못 통과한다.
   * 샘플 비율의 0은 **종전에는 통과였다**(수량 minimum: 0). #201 로 뒤집힌 자리다.
   * 불합격 판정 불량 수는 칸이 없다 — 합격 허용 불량 수 + 1 로 정해진다(사용자 지시 2026-11-30).
   */
  it('샘플 비율 0은 막히고 합격판정개수 0은 막히지 않는다', async () => {
    const { requests, user } = renderSelectedVersion([versionSaveRoute()]);

    const form = await openVersionForm();
    expect(within(form).queryByLabelText('불합격 판정 불량 수')).not.toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText('합격 허용 불량 수'), { target: { value: '0' } });
    fireEvent.change(within(form).getByLabelText('샘플 비율(%)'), { target: { value: '0' } });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    expect(
      await screen.findByText('샘플 비율(%)은 0보다 크고 100 이하인 값이어야 합니다.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('합격 허용 불량 수는 0 이상의 숫자여야 합니다.'),
    ).not.toBeInTheDocument();
    expect(
      requests.filter(
        (request) => request.method === 'PUT' && request.url.pathname === VERSION_DETAIL_PATH,
      ),
    ).toHaveLength(0);
  });

  it('충돌이면 「최신 불러오기」가 나온다', async () => {
    const { user } = renderSelectedVersion([
      versionSaveRoute(() => jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 })),
    ]);

    const form = await openVersionForm();
    fireEvent.change(within(form).getByLabelText('샘플 비율(%)'), { target: { value: '40' } });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    expect(
      await screen.findByText(
        '다른 사용자가 먼저 저장했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '최신 불러오기' })).toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 상태 잠금', () => {
  /*
   * 고칠 수 없는 버전의 「버전 설정」 탭은 요약 줄에 이미 있는 유효기간 · 샘플링 방법 · 샘플 비율 · 검사 주기를
   * 되풀이하지 않는다(#196) — 남은 칸은 잠기고 「읽기 전용」을 붙인다.
   */
  it('확정 버전에서는 버전 설정을 고칠 길이 없다', async () => {
    renderSelectedVersion(
      [versionDetailRoute(inspectionPlanVersionFixtures[1]), itemListRoute(4001)],
      '?plan=3001&ver=4001',
    );

    /* 확정 버전에는 「버전 설정 수정」이 서지 않는다 — 검사 조건 표로만 본다(#196 · 시안 B). */
    expect(await screen.findByText('검사 조건')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '버전 사용 중지' })).toBeEnabled();
    });
    expect(screen.queryByRole('button', { name: '버전 설정 수정' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('샘플 비율(%)')).not.toBeInTheDocument();
    /* 표 위 안내 줄은 걷었다(사용자 지시 · #196) — 항목이 있으면 표만 선다. */
    expect(
      within(itemPane()).queryByText('검사 항목을 추가하려면 신규 버전을 발행하세요.'),
    ).not.toBeInTheDocument();
  });

  it('폐기 버전에서도 버전 설정을 고칠 길이 없다', async () => {
    renderSelectedVersion(
      [
        versionDetailRoute({ ...inspectionPlanVersionFixtures[1]!, statusCode: 'OBSOLETE' }),
        itemListRoute(4001),
      ],
      '?plan=3001&ver=4001',
    );

    expect(await screen.findByText('검사 조건')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '버전 설정 수정' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('샘플 비율(%)')).not.toBeInTheDocument();
  });

  /* 미인식 코드를 잠그면 실서버가 다른 문자열을 쓰는 순간 사용자가 풀 방법이 없다. */
  it('인식하지 못한 상태 코드에서는 편집이 열린다', async () => {
    renderSelectedVersion([
      versionDetailRoute({ ...inspectionPlanVersionFixtures[0]!, statusCode: 'IN_REVIEW' }),
    ]);

    expect(await within(await openVersionForm()).findByLabelText('샘플 비율(%)')).toBeEnabled();
  });
});

/* 지시문은 수정 모드에서 같은 자리 입력 칸으로 고치고, 바닥 줄 「임시 저장」이 버전 설정과 함께 저장한다(사용자 결정 2026-12-07 시안 B). */
describe('InspectionStandardScreen — 지시문 저장', () => {
  const editGuide = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
    await startEditing();
    const box = screen.getByRole('textbox', { name: t.fields.guideText });
    await user.clear(box);
    await user.type(box, text);
  };
  const guidePuts = (requests: RecordedRequest[]) =>
    requests.filter(
      (request) => request.method === 'PUT' && request.url.pathname === VERSION_DETAIL_PATH,
    );

  it('지시문은 「임시 저장」이 저장하고, 다 저장되면 읽기로 돌아간다', async () => {
    const { requests, user } = renderSelectedVersion([versionSaveRoute()]);

    await editGuide(user, '장갑 착용');
    expect(guidePuts(requests)).toHaveLength(0);
    /* 수정 중에는 확정이 없다 — 저장한 뒤 읽기에서 확정한다. */
    expect(screen.queryByRole('button', { name: '확정' })).not.toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: t.actions.tempSave })[0]!);
    await waitFor(() => expect(guidePuts(requests)).toHaveLength(1));
    expect(JSON.parse(guidePuts(requests)[0]?.body ?? '{}').guideText).toBe('장갑 착용');
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: '버전 정보' })).not.toBeInTheDocument(),
    );
  });

  it('[취소]는 고친 지시문을 버리고 읽기로 돌아간다', async () => {
    const { requests, user } = renderSelectedVersion([versionSaveRoute()]);

    await editGuide(user, '장갑 착용');
    await user.click(screen.getAllByRole('button', { name: '취소' })[0]!);

    expect(screen.queryByRole('region', { name: '버전 정보' })).not.toBeInTheDocument();
    expect(screen.queryByText('장갑 착용')).not.toBeInTheDocument();
    expect(guidePuts(requests)).toHaveLength(0);
  });

  /* PR #1601 리뷰 — 실패한 저장의 「이어서 할 일」이 뒤의 다른 저장 성공에 실려 나가면 안 된다. */
  it('지시문 저장이 실패하면 수정 모드에 남고, 고친 글도 남는다', async () => {
    let fail = true;
    const { requests, user } = renderSelectedVersion([
      versionSaveRoute(() =>
        fail
          ? jsonResponse({ message: '' }, { status: 500 })
          : jsonResponse(inspectionPlanVersionFixtures[0]),
      ),
    ]);

    await editGuide(user, '장갑 착용');
    await user.click(screen.getAllByRole('button', { name: t.actions.tempSave })[0]!);
    await waitFor(() => expect(guidePuts(requests)).toHaveLength(1));
    expect(await screen.findByRole('region', { name: '버전 정보' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: t.fields.guideText })).toHaveValue('장갑 착용');

    fail = false;
    await user.click(screen.getAllByRole('button', { name: t.actions.tempSave })[0]!);
    await waitFor(() => expect(guidePuts(requests)).toHaveLength(2));
    expect(requestsTo(requests, `${VERSIONS_PATH}/4002:confirm`)).toHaveLength(0);
  });
});

describe('InspectionStandardScreen — 확정과 폐기', () => {
  it('「확정」은 확인 창을 거쳐 본문 없이 If-Match도 없이 나간다', async () => {
    const { requests, user } = renderSelectedVersion([versionTransitionRoute('confirm')]);

    await awaitVersionForm();
    await user.click(screen.getByRole('button', { name: '확정' }));

    expect(await dialog()).toBeInTheDocument();
    expect(requestsTo(requests, `${VERSIONS_PATH}/4002:confirm`)).toHaveLength(0);

    await user.click(within(await dialog()).getByRole('button', { name: '확정' }));
    await screen.findByText(t.result.confirmed);

    const posts = requestsTo(requests, `${VERSIONS_PATH}/4002:confirm`);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toBe('');
    expect(posts[0]?.headers.get('If-Match')).toBeNull();
    expect(posts[0]?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
  });

  /* 응답에 ETag가 없다 — 재조회로 새 잠금 토큰을 확보해야 그다음 저장이 막히지 않는다. */
  it('전이에 성공하면 버전 목록·상세·항목을 다시 조회한다', async () => {
    const { requests, user } = renderSelectedVersion([versionTransitionRoute('confirm')]);

    await awaitVersionForm();
    const before = {
      detail: requestsTo(requests, VERSION_DETAIL_PATH).length,
      items: requestsTo(requests, ITEMS_PATH).length,
      list: versionRequests(requests).filter((request) => request.method === 'GET').length,
    };

    await user.click(screen.getByRole('button', { name: '확정' }));
    await user.click(within(await dialog()).getByRole('button', { name: '확정' }));
    await screen.findByText(t.result.confirmed);

    await waitFor(() => {
      expect(requestsTo(requests, VERSION_DETAIL_PATH).length).toBeGreaterThan(before.detail);
    });
    expect(requestsTo(requests, ITEMS_PATH).length).toBeGreaterThan(before.items);
    expect(
      versionRequests(requests).filter((request) => request.method === 'GET').length,
    ).toBeGreaterThan(before.list);
  });

  /* 상태 조건이 걸린 목록은 버전 상태로 거른 것이라 다시 받는다 — 기준 상세는 다시 받지 않는다(omf-all-around#388). */
  it('상태 조건이 걸린 채 확정하면 기준 목록을 다시 받고 기준 상세는 다시 받지 않는다', async () => {
    const { requests, user } = renderSelectedVersion(
      [versionTransitionRoute('confirm')],
      '?plan=3001&ver=4002&vstatus=draft',
    );

    await awaitVersionForm();
    const listRequests = () =>
      planRequests(requests).filter((r) => !r.url.searchParams.has('includeInactive'));
    const before = {
      list: listRequests().length,
      detail: requestsTo(requests, `${PLANS_PATH}/3001`).length,
    };

    await user.click(screen.getByRole('button', { name: '확정' }));
    await user.click(within(await dialog()).getByRole('button', { name: '확정' }));
    await screen.findByText(t.result.confirmed);

    await waitFor(() => {
      expect(listRequests().length).toBeGreaterThan(before.list);
    });
    expect(requestsTo(requests, `${PLANS_PATH}/3001`)).toHaveLength(before.detail);
  });

  it('전이에 실패해도 확인 창이 닫히지 않는다', async () => {
    const { user } = renderSelectedVersion([
      versionTransitionRoute('confirm', 4002, () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'LINE_REQUIRED', message: '' }] },
          { status: 400 },
        ),
      ),
    ]);

    await awaitVersionForm();
    await user.click(screen.getByRole('button', { name: '확정' }));
    await user.click(within(await dialog()).getByRole('button', { name: '확정' }));

    expect(
      await screen.findByText('확정은 검사 항목을 1건 이상 저장해야 할 수 있습니다.'),
    ).toBeInTheDocument();
    expect(confirmDialogs()).toHaveLength(1);
  });

  /* 계약이 항목 1건 이상을 요구한다 — 화면이 먼저 막고 사유를 밝힌다. */
  it('저장된 항목이 0건이면 확정이 비활성이고 사유가 보인다', async () => {
    renderSelectedVersion([itemListRoute(4002, [])]);

    await awaitVersionForm();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '확정' })).toBeDisabled();
    });
    expect(
      screen.getByText('확정은 검사 항목을 1건 이상 저장해야 할 수 있습니다.'),
    ).toBeInTheDocument();
  });

  /* 확정하면 되돌릴 수 없다 — 저장하지 않은 편집은 그 순간 영영 사라진다. */
  /* 수정 중에는 확정이 없다 — 저장하지 않은 편집을 확정할 길이 없다(시안 B · 바닥 줄은 [취소] · [임시 저장]). */
  it('수정 중에는 확정 · 신규 버전 발행 · 버전 띠가 없고, 제목 옆에 「버전 2 수정 중」이 선다', async () => {
    renderSelectedVersion();

    const form = await openVersionForm();
    fireEvent.change(within(form).getByLabelText('샘플 비율(%)'), { target: { value: '40' } });

    expect(screen.queryByRole('button', { name: '확정' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '신규 버전 발행' })).not.toBeInTheDocument();
    /* 버전 띠(시안 B) 대신 제목 옆 칩 — [취소] · [임시 저장]은 제목 줄과 바닥 줄 두 곳. */
    expect(screen.queryByRole('button', { name: '버전' })).not.toBeInTheDocument();
    expect(screen.getByText(t.editMode.chip(2))).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '임시 저장' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: '임시 저장' })[0]).toBeEnabled();
  });

  /* 작성중 버전은 「작성 취소」가 그 길이라 폐기를 두지 않는다(사용자 지시 · #196). */
  it('작성중 버전에서는 폐기 단추가 없다', async () => {
    renderSelectedVersion();

    await awaitVersionForm();

    expect(screen.queryByRole('button', { name: '버전 사용 중지' })).not.toBeInTheDocument();
  });

  it('확정 버전에서는 폐기가 활성이고 확인하면 요청이 나간다', async () => {
    const { requests, user } = renderSelectedVersion(
      [
        versionDetailRoute(inspectionPlanVersionFixtures[1]),
        itemListRoute(4001),
        versionTransitionRoute('obsolete', 4001),
      ],
      '?plan=3001&ver=4001',
    );

    /* 확정 버전에는 「버전 설정 수정」이 없다 — 폐기는 버전 줄에서 한다(#196). */
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '버전 사용 중지' })).toBeEnabled();
    });

    await user.click(screen.getByRole('button', { name: '버전 사용 중지' }));
    await user.click(within(await dialog()).getByRole('button', { name: '사용 중지' }));
    await screen.findByText(t.result.obsoleted);

    const posts = requestsTo(requests, `${VERSIONS_PATH}/4001:obsolete`);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('If-Match')).toBeNull();
  });

  /* 사용 중지된 버전은 그 자리에 「재사용」을 둔다(omf-all-around#258). */
  it('사용 중지 버전에서는 재사용이 서고 확인하면 요청이 나간다', async () => {
    const { requests, user } = renderSelectedVersion(
      [
        versionDetailRoute({ ...inspectionPlanVersionFixtures[1]!, statusCode: 'OBSOLETE' }),
        itemListRoute(4001),
        versionTransitionRoute('reactivate', 4001),
      ],
      '?plan=3001&ver=4001',
    );

    await user.click(await screen.findByRole('button', { name: '버전 재사용' }));
    expect(screen.queryByRole('button', { name: '버전 사용 중지' })).not.toBeInTheDocument();
    await user.click(within(await dialog()).getByRole('button', { name: '재사용' }));
    await screen.findByText(t.result.reactivated);

    const posts = requestsTo(requests, `${VERSIONS_PATH}/4001:reactivate`);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('If-Match')).toBeNull();
  });

  it('작성중 버전의 작성 취소는 확인 창을 거쳐 DELETE로 나가고, 남은 최신 버전으로 옮긴다', async () => {
    const { requests, user } = renderSelectedVersion([
      {
        match: (request) =>
          request.method === 'DELETE' && new URL(request.url).pathname === VERSION_DETAIL_PATH,
        respond: () => new Response(null, { status: 204 }),
      },
    ]);

    /* 작성 취소는 버전 고르기 줄에 있다(#196). */
    await awaitVersionForm();
    await user.click(screen.getByRole('button', { name: '작성 취소' }));
    expect(
      requestsTo(requests, VERSION_DETAIL_PATH).filter((r) => r.method === 'DELETE'),
    ).toHaveLength(0);

    await user.click(within(await dialog()).getByRole('button', { name: '작성 취소' }));
    await screen.findByText(t.result.discarded);

    const deletes = requestsTo(requests, VERSION_DETAIL_PATH).filter((r) => r.method === 'DELETE');
    expect(deletes).toHaveLength(1);
    expect(deletes[0]?.headers.get('If-Match')).toBeNull();
    expect(deletes[0]?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    await waitFor(() => {
      expect(requestsTo(requests, `${VERSIONS_PATH}/4001`).length).toBeGreaterThan(0);
    });
  });

  it('확정 버전에서는 작성 취소를 두지 않는다', async () => {
    renderSelectedVersion(
      [versionDetailRoute(inspectionPlanVersionFixtures[1]), itemListRoute(4001)],
      '?plan=3001&ver=4001',
    );

    /* 폐기 단추가 서면 버전 줄이 그려진 것이다. */
    expect(await screen.findByRole('button', { name: '버전 사용 중지' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '작성 취소' })).not.toBeInTheDocument();
  });

  /* 계약에 경로가 없다. 감추면 「이 화면에는 없는 기능」으로 오해한다. */
  /* 버전 비교는 두 버전을 불러 화면이 견준다(#196). */
  it('버전 비교 창이 고른 버전과 그 이전 버전의 설정 차이를 보인다', async () => {
    const { user } = renderSelectedVersion([
      versionDetailRoute(inspectionPlanVersionFixtures[1]),
      itemListRoute(4001),
    ]);

    await awaitVersionForm();

    await clickVersionMenu('버전 비교');
    const dialog = await screen.findByRole('dialog', { name: '버전 비교' });

    /* 적용 시작일이 다르다 — 기준(버전 1) 2026-07-01, 비교(버전 2) 2026-08-01 */
    expect(await within(dialog).findByText('2026-07-01')).toBeInTheDocument();
    expect(within(dialog).getByText('2026-08-01')).toBeInTheDocument();
    /* 검사 항목은 같다 — 같은 것은 숨겨 「바뀐 검사 항목이 없습니다」 */
    expect(within(dialog).getByText('바뀐 검사 항목이 없습니다.')).toBeInTheDocument();
  });

  /* 같은 버전끼리는 견줄 것이 없다 — 반대쪽에서 고른 버전은 선택지에 없다. */
  it('버전 비교에서 반대쪽에 고른 버전은 고를 수 없다', async () => {
    const { user } = renderSelectedVersion([
      versionDetailRoute(inspectionPlanVersionFixtures[1]),
      itemListRoute(4001),
    ]);

    await awaitVersionForm();
    await clickVersionMenu('버전 비교');
    const dialog = await screen.findByRole('dialog', { name: '버전 비교' });

    await user.click(within(dialog).getByRole('combobox', { name: '기준 버전' }));
    const options = screen.getAllByRole('option').map((option) => option.textContent);

    expect(options.some((label) => label?.includes('버전 1'))).toBe(true);
    expect(options.some((label) => label?.includes('버전 2'))).toBe(false);
  });

  /* 변경 이력은 서버가 버전 쓰기마다 남긴 감사 이력을 읽는다(#196). 처리자 이름은 사용자 상세로 푼다. */
  it('「버전 이력」 창이 고른 버전의 감사 이력을 구분 · 처리자 · 바뀐 칸으로 보인다', async () => {
    const { requests, user } = renderSelectedVersion([
      {
        match: (request) => isGet(request, '/audit/events'),
        respond: () =>
          jsonResponse({
            items: [
              {
                auditEventId: 1,
                occurredAt: '2026-10-28T01:00:00Z',
                targetTypeCode: 'INSPECTION_PLAN_VERSION',
                targetId: 4002,
                eventTypeCode: 'UPDATE',
                beforeValue: { aqlValue: null },
                afterValue: { aqlValue: 0.65 },
                performedBy: 7,
              },
            ],
            page: { page: 1, size: 100, total: 1 },
          }),
      },
      {
        match: (request) => isGet(request, '/app/users/7'),
        respond: () =>
          jsonResponse({
            appUser: { appUserId: 7, loginId: 'syn', userName: '합성 사용자' },
            editability: { codeEditable: true, reason: 'EDITABLE' },
          }),
      },
    ]);

    await awaitVersionForm();
    /* 변경 이력은 「버전 이력」 창에서 본다 — 종전 「이력」 탭을 창으로 옮겼다(#258 사용자 지시). */
    expect(screen.queryByRole('tab', { name: '이력' })).not.toBeInTheDocument();
    await clickVersionMenu('버전 이력');
    const dialog = await screen.findByRole('dialog', { name: /^버전 이력/ });

    expect(await within(dialog).findByText('버전 설정')).toBeInTheDocument();
    expect(within(dialog).getByText('AQL')).toBeInTheDocument();
    expect(within(dialog).getByText('0.65')).toBeInTheDocument();
    expect(await within(dialog).findByText('합성 사용자')).toBeInTheDocument();

    const history = requestsTo(requests, '/audit/events')[0];
    expect(history?.url.searchParams.get('targetTypeCode')).toBe('INSPECTION_PLAN_VERSION');
    expect(history?.url.searchParams.get('targetId')).toBe('4002');
    expect(history?.url.searchParams.get('occurredFrom')).not.toBeNull();
  });

  /* 「버전별 설정」은 접고 펴지 않는다 — 검사 항목 · 지시문 · 도면이 늘 보인다(사용자 지시 · omf-all-around#258). */
  /* 도면은 폭을 꽉 채워 항목 바로 아래, 지시문은 맨 아래(사용자 결정 2026-12-07 시안 B). */
  it('버전별 설정은 검사 항목 · 검사 도면 · 검사 지시문 순서로 늘 보인다', async () => {
    renderSelectedVersion([]);

    await awaitVersionForm();
    expect(screen.getByRole('region', { name: '검사 항목' })).toBeInTheDocument();
    expect(
      Array.from(document.querySelectorAll('.inspection-standard-setting-title')).map(
        (title) => title.textContent,
      ),
    ).toEqual(['검사 항목', '검사 도면', '검사 지시문']);
  });

  /* 쓸 수 없는 단추는 두지 않는다(사용자 지시 · #208) — 버전이 하나면 버전 비교가 서지 않는다. */
  it('버전이 하나뿐이면 버전 비교 단추가 없다', async () => {
    renderSelectedVersion([
      versionListRoute([inspectionPlanVersionFixtures[0]!]),
      {
        match: (request) => isGet(request, '/audit/events'),
        respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
      },
    ]);

    await awaitVersionForm();

    fireEvent.click(await screen.findByRole('button', { name: '버전' }));
    expect(await screen.findByRole('button', { name: '버전 목록' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '버전 비교' })).not.toBeInTheDocument();
  });
});

const uomOptionsRoute = (total = 1): StubRoute => ({
  match: (request) => isGet(request, '/mdm/uoms'),
  respond: () =>
    jsonResponse({
      items: [{ uomId: 41, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true }],
      page: { page: 1, size: 50, total },
    }),
});

const equipmentOptionsRoute = (): StubRoute => ({
  match: (request) => isGet(request, '/mdm/equipments'),
  respond: () =>
    jsonResponse({
      items: [
        {
          equipmentId: 6001,
          plantId: 1,
          equipmentCode: 'SYN-EQ-01',
          equipmentName: '합성 설비 A',
          equipmentTypeCode: 'PENDING',
          processId: null,
          productionLineId: null,
          statusCode: 'PENDING',
          calibrationRequired: false,
          lastCalibrationDate: null,
          calibrationDueDate: null,
          isActive: true,
        },
      ],
      page: { page: 1, size: 50, total: 1 },
    }),
});

const itemsSaveRoute = (
  respond: StubRoute['respond'] = () => jsonResponse({ items: [itemSpecFixture] }),
): StubRoute => ({
  match: (request) => request.method === 'PUT' && new URL(request.url).pathname === ITEMS_PATH,
  respond,
});

const itemFixtures = [
  itemSpecFixture,
  {
    ...itemSpecFixture,
    inspectionItemSpecId: 5102,
    sequenceNo: 20,
    inspectionItemCode: 'SYN-ITEM-CODE-02',
    inspectionItemName: '합성 항목 B',
    // 단위가 없으니 수치가 아니다 — 수치 항목은 단위 필수(2026-11-10).
    dataTypeCode: 'TEXT',
    uomId: null,
    targetValue: null,
    lowerLimit: null,
    upperLimit: null,
    measurementCount: 1,
    requiredFlag: false,
    automaticJudgment: false,
  },
];

const itemPane = (): HTMLElement => screen.getByRole('region', { name: '검사 항목' });

const renderItems = (extraRoutes: StubRoute[] = [], search = '?plan=3001&ver=4002') =>
  renderScreen(
    [
      ...extraRoutes,
      planListRoute(),
      planDetailRoute(),
      versionListRoute(),
      versionDetailRoute(),
      itemListRoute(4002, itemFixtures),
      uomOptionsRoute(),
      equipmentOptionsRoute(),
      ...lookupRoutes(),
    ],
    search,
  );

describe('InspectionStandardScreen — 검사 항목 조회', () => {
  it('버전을 고르면 항목 요청이 한 번 나간다', async () => {
    const { requests, user } = renderItems([], '?plan=3001');

    await user.click(await within(await versionPane()).findByRole('button', { name: '버전 2' }));

    expect(await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A')).toBeInTheDocument();
    expect(requestsTo(requests, ITEMS_PATH)).toHaveLength(1);
  });

  /* 서버 채번은 서버 재량이다 — 그 값을 그대로 보이면 사용자가 그것을 자료로 읽는다. */
  it('서버가 순서 값 10·20을 줘도 표시 번호는 1·2다', async () => {
    renderItems();

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');

    const rows = within(itemPane()).getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByText('1')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('2')).toBeInTheDocument();
    expect(within(itemPane()).queryByText('10')).not.toBeInTheDocument();
  });

  it('단위 id를 선택 목록의 이름으로 옮겨 보인다', async () => {
    renderItems();

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');

    await waitFor(() => {
      /* 규격 한 칸 두 층(시안 B) — 위 도면 표기 · 단위, 아래 한계. */
      expect(within(itemPane()).getByText('10 ±1 EA')).toBeInTheDocument();
    });
    expect(within(itemPane()).getByText('9~11')).toBeInTheDocument();
  });

  /* 알리지 않으면 이름이 이유 없이 비어 보이고 사용자는 값이 사라진 줄 안다. */
  it('단위 선택 목록이 잘리면 그 사실을 표 위에 낸다', async () => {
    renderItems([uomOptionsRoute(120)]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');

    expect(
      within(itemPane()).getByText(
        '선택 목록이 일부만 표시됩니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
      ),
    ).toBeInTheDocument();
  });

  /* 지금 고른 값이 목록에 없어도 지우지 않는다 — 지우면 저장 때 조용히 다른 값이 된다. */
  it('선택 목록에 없는 단위 값은 알 수 없음으로 낸다', async () => {
    renderItems([
      itemListRoute(4002, [{ ...itemSpecFixture, uomId: 99 }]),
      {
        match: (request) => isGet(request, '/mdm/uoms'),
        respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }),
      },
    ]);

    expect(
      await screen.findByText(`10 ±1 ${messages.common.reference.unknown}`),
    ).toBeInTheDocument();
    expect(screen.getByText('9~11')).toBeInTheDocument();
    expect(screen.queryByText('10 99')).not.toBeInTheDocument();
  });

  it('항목 조회에 실패하면 표 대신 오류 배너가 나온다', async () => {
    renderItems([
      {
        match: (request) => isGet(request, ITEMS_PATH),
        respond: () =>
          jsonResponse({ message: '검사 항목을 불러오지 못했습니다.' }, { status: 500 }),
      },
    ]);

    expect(await screen.findByText('검사 항목을 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByText('등록된 검사 항목이 없습니다')).not.toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 검사 항목 편집', () => {
  /* 순서 컬럼에 유일 제약이 있어 행 단위 저장이 성립하지 않는다. */
  it('창에서 확인하면 표에만 반영되고 요청이 나가지 않는다', async () => {
    const { requests, user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(screen.getByRole('button', { name: '항목 추가' }));

    const dialogNode = await dialog();
    await user.type(within(dialogNode).getByLabelText('항목코드'), 'SYN-ITEM-CODE-09');
    await user.type(within(dialogNode).getByLabelText('항목명'), '합성 항목 Z');
    expect(
      within(dialogNode).getByRole('button', {
        name: '확인하면 목록에 추가되고, 저장해야 반영됩니다.',
      }),
    ).toBeInTheDocument();

    await user.click(within(dialogNode).getByRole('combobox', { name: '검사값 유형' }));
    await user.click(screen.getByRole('option', { name: '수치' }));
    // 수치를 고르면 같은 창에 단위 · 기준값 · 상하한 칸이 나온다 — 단위만 필수다(사용자 지시 2026-11-30).
    await user.click(within(dialogNode).getByRole('combobox', { name: '검사 단위' }));
    await user.click(screen.getByRole('option', { name: 'EA · 개' }));
    await user.click(within(dialogNode).getByRole('button', { name: '확인' }));

    /* 수정 모드 표는 칸이 곧 입력이다(시안 B) — 새 줄의 항목명 칸에 값이 들어 있다. */
    expect(await screen.findByDisplayValue('합성 항목 Z')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
  });

  /* 계약에 버전 내 유일 제약이 없다 — 막는 곳이 화면과 서버뿐이다. */
  it('같은 항목코드를 두 행에 넣으면 확인이 막힌다', async () => {
    const { user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(screen.getByRole('button', { name: '항목 추가' }));

    const dialogNode = await dialog();
    await user.type(within(dialogNode).getByLabelText('항목코드'), 'SYN-ITEM-CODE-01');
    await user.type(within(dialogNode).getByLabelText('항목명'), '합성 항목 Z');
    await user.click(within(dialogNode).getByRole('combobox', { name: '검사값 유형' }));
    await user.click(screen.getByRole('option', { name: '수치' }));
    await user.click(within(dialogNode).getByRole('combobox', { name: '검사 단위' }));
    await user.click(screen.getByRole('option', { name: 'EA · 개' }));
    await user.click(within(dialogNode).getByRole('button', { name: '확인' }));

    expect(
      await screen.findByText('같은 항목코드가 이 버전에 이미 있습니다. 다른 코드를 입력하세요.'),
    ).toBeInTheDocument();
    expect(confirmDialogs()).toHaveLength(1);
  });

  /* 수정할 때 자기 코드가 그대로여도 통과해야 한다. */
  it('자기 자신을 수정할 때 코드가 그대로면 통과한다', async () => {
    const { user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(within(itemPane()).getByRole('button', { name: '1번 항목 수정' }));

    const dialogNode = await dialog();
    await user.type(within(dialogNode).getByLabelText('항목명'), '-수정');
    await user.click(within(dialogNode).getByRole('button', { name: '확인' }));

    expect(confirmDialogs()).toHaveLength(0);
    expect(screen.getByDisplayValue('합성 항목 A-수정')).toBeInTheDocument();
  });

  it('상한이 하한보다 작으면 확인이 막힌다', async () => {
    const { user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(within(itemPane()).getByRole('button', { name: '1번 항목 수정' }));

    const dialogNode = await dialog();
    fireEvent.change(within(dialogNode).getByLabelText('상한값'), { target: { value: '1' } });
    await user.click(within(dialogNode).getByRole('button', { name: '확인' }));

    expect(await screen.findAllByText('상한값은 하한값과 같거나 그보다 커야 합니다.')).toHaveLength(
      2,
    );
    expect(confirmDialogs()).toHaveLength(1);
  });

  /* 뒤바뀜 오류는 두 칸에 함께 걸린다 — 하한만 고쳐도 상한 칸의 오류가 남지 않아야 한다. */
  it('하한을 고치면 상한 칸의 뒤바뀜 오류도 걷힌다', async () => {
    const { user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(within(itemPane()).getByRole('button', { name: '1번 항목 수정' }));

    const dialogNode = await dialog();
    fireEvent.change(within(dialogNode).getByLabelText('상한값'), { target: { value: '1' } });
    await user.click(within(dialogNode).getByRole('button', { name: '확인' }));
    await screen.findAllByText('상한값은 하한값과 같거나 그보다 커야 합니다.');

    fireEvent.change(within(dialogNode).getByLabelText('하한값'), { target: { value: '0' } });

    expect(
      screen.queryByText('상한값은 하한값과 같거나 그보다 커야 합니다.'),
    ).not.toBeInTheDocument();
  });

  it('측정 횟수가 0이면 확인이 막힌다', async () => {
    const { user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(within(itemPane()).getByRole('button', { name: '1번 항목 수정' }));

    const dialogNode = await dialog();
    fireEvent.change(within(dialogNode).getByLabelText('측정 횟수'), { target: { value: '0' } });
    await user.click(within(dialogNode).getByRole('button', { name: '확인' }));

    expect(await screen.findByText('측정 횟수는 1 이상의 정수여야 합니다.')).toBeInTheDocument();
    expect(confirmDialogs()).toHaveLength(1);
  });

  /* 계약 A-9 ⓑ — 경고 등급이다. 화면이 막으면 서버가 허용한 값을 넣을 방법이 없어진다. */
  it('목표값이 범위 밖이면 경고가 뜨지만 확인은 막히지 않는다', async () => {
    const { user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(within(itemPane()).getByRole('button', { name: '1번 항목 수정' }));

    const dialogNode = await dialog();
    fireEvent.change(within(dialogNode).getByLabelText('기준값'), { target: { value: '99' } });

    expect(
      await within(dialogNode).findByText(
        '기준값이 하한값~상한값 밖입니다. 의도한 값인지 확인하세요.',
      ),
    ).toBeInTheDocument();

    await user.click(within(dialogNode).getByRole('button', { name: '확인' }));

    expect(confirmDialogs()).toHaveLength(0);
  });

  /* 창을 열 때만 붙인다 — 닫힌 창을 남기면 지난 편집 값이 그대로 살아 있다. */
  it('창을 닫았다 다시 열면 지난 편집 값이 남지 않는다', async () => {
    const { user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(screen.getByRole('button', { name: '항목 추가' }));

    await user.type(within(await dialog()).getByLabelText('항목코드'), 'SYN-BUFFER');
    await user.click(within(await dialog()).getByRole('button', { name: '취소' }));

    await startEditing();
    await user.click(screen.getByRole('button', { name: '항목 추가' }));

    expect(within(await dialog()).getByLabelText('항목코드')).toHaveValue('');
  });
});

describe('InspectionStandardScreen — 검사 항목 저장', () => {
  it('저장이 If-Match 없이 나가고 순서·식별자·버전 번호를 계약대로 싣는다', async () => {
    const { requests, user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');

    // 새 행을 하나 더한 뒤 순서를 바꿔 저장한다.
    await startEditing();
    await user.click(screen.getByRole('button', { name: '항목 추가' }));
    const dialogNode = await dialog();
    await user.type(within(dialogNode).getByLabelText('항목코드'), 'SYN-ITEM-CODE-09');
    await user.type(within(dialogNode).getByLabelText('항목명'), '합성 항목 Z');
    await user.click(within(dialogNode).getByRole('combobox', { name: '검사값 유형' }));
    await user.click(screen.getByRole('option', { name: '수치' }));
    // 수치를 고르면 같은 창에 단위 · 기준값 · 상하한 칸이 나온다 — 단위만 필수다(사용자 지시 2026-11-30).
    await user.click(within(dialogNode).getByRole('combobox', { name: '검사 단위' }));
    await user.click(screen.getByRole('option', { name: 'EA · 개' }));
    await user.click(within(dialogNode).getByRole('button', { name: '확인' }));

    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);
    await screen.findByText('저장했습니다');

    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === ITEMS_PATH,
    );
    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(put?.headers.get('If-Match')).toBeNull();

    const body = JSON.parse(put?.body ?? '{}') as {
      items: {
        sequenceNo: number;
        inspectionPlanVersionId: number;
        inspectionItemSpecId?: number;
      }[];
    };

    expect(body.items.map((item) => item.sequenceNo)).toEqual([1, 2, 3]);
    expect(body.items[0]?.inspectionItemSpecId).toBe(5101);
    expect('inspectionItemSpecId' in (body.items[2] ?? {})).toBe(false);
    expect(body.items.every((item) => item.inspectionPlanVersionId === 4002)).toBe(true);
  });

  /* omf-all-around#194 — 자료형·검사 방법은 공통코드에서 받은 값으로 저장된다(자리표시 값이면 서버가 거절한다). */
  it('자료형·검사 방법은 공통코드 값에서 골라 저장된다', async () => {
    const { requests, user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(screen.getByRole('button', { name: '항목 추가' }));
    const dialogNode = await dialog();
    await user.type(within(dialogNode).getByLabelText('항목코드'), 'SYN-ITEM-CODE-09');
    await user.type(within(dialogNode).getByLabelText('항목명'), '합성 항목 Z');

    await user.click(within(dialogNode).getByRole('combobox', { name: '검사값 유형' }));
    for (const name of ['수치', '텍스트', '불리언']) {
      expect(screen.getByRole('option', { name })).toBeInTheDocument();
    }
    expect(screen.getAllByRole('option')).toHaveLength(3);
    await user.click(screen.getByRole('option', { name: '수치' }));
    // 수치를 고르면 같은 창에 단위 · 기준값 · 상하한 칸이 나온다 — 단위만 필수다(사용자 지시 2026-11-30).
    await user.click(within(dialogNode).getByRole('combobox', { name: '검사 단위' }));
    await user.click(screen.getByRole('option', { name: 'EA · 개' }));
    await user.click(within(dialogNode).getByRole('combobox', { name: '검사 방법' }));
    await user.click(screen.getByRole('option', { name: '측정' }));
    await user.click(within(dialogNode).getByRole('button', { name: '확인' }));

    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);
    await screen.findByText('저장했습니다');

    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === ITEMS_PATH,
    );
    const body = JSON.parse(put?.body ?? '{}') as {
      items: { inspectionItemCode: string; dataTypeCode: string; inspectionMethodCode?: string }[];
    };
    const added = body.items.find((item) => item.inspectionItemCode === 'SYN-ITEM-CODE-09');

    expect(added?.dataTypeCode).toBe('NUMERIC');
    expect(added?.inspectionMethodCode).toBe('MEASUREMENT');
  });

  /*
   * **잠금 토큰이 없어도 항목 저장은 나가야 한다.** 계약이 이 경로에 If-Match 를 요구하지 않으므로
   * 화면이 상세 경로를 잠금 출처로 지정하면, 토큰을 찾지 못한 순간 요청을 보내지 않고 멈춰
   * 「저장을 눌러도 아무 일이 없다」가 된다 — 이 화면에서 가장 사고가 나기 쉬운 자리다.
   */
  it('버전 상세에 잠금 토큰이 없어도 항목 저장 요청이 나간다', async () => {
    const { requests, user } = renderItems([
      {
        match: (request) => isGet(request, VERSION_DETAIL_PATH),
        respond: () =>
          jsonResponse({
            inspectionPlanVersion: inspectionPlanVersionFixtures[0],
            editability: DEFAULT_EDITABILITY,
          }),
      },
      itemsSaveRoute(),
    ]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(within(itemPane()).getByRole('button', { name: '2번 항목 삭제' }));
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    await waitFor(() => {
      expect(
        requests.filter(
          (request) => request.method === 'PUT' && request.url.pathname === ITEMS_PATH,
        ),
      ).toHaveLength(1);
    });
    expect(
      screen.queryByText('최신 정보를 불러오는 중입니다. 잠시 뒤 다시 저장하세요.'),
    ).not.toBeInTheDocument();
  });

  /* 이동은 초안만 바꾼다 — 순서 컬럼에 유일 제약이 있어 행 단위 저장이 성립하지 않는다. */
  /* 순서 이동 · 자세히는 시안 B 에서 뺐다가 되살렸다(사용자 지시 2026-12-07). 이동은 초안만 바꾼다. */
  it('수정 모드에서 순서를 바꿔도 서버 요청이 나가지 않고, 줄 끝에 자세히 · 삭제가 있다', async () => {
    const { requests, user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();

    expect(within(itemPane()).getByRole('button', { name: '1번 항목 삭제' })).toBeInTheDocument();
    expect(within(itemPane()).getByRole('button', { name: '1번 항목 수정' })).toBeInTheDocument();
    const moveButtons = within(itemPane()).getAllByRole('button', { name: /아래로|위로/ });
    await user.click(moveButtons[0]!);

    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
  });

  /* 채번 방식은 서버 재량이라 보낸 값과 다를 수 있다 — 서버가 정본이다. */
  it('저장 성공 후 서버 응답으로 초안을 다시 세운다', async () => {
    const { user } = renderItems([
      itemsSaveRoute(() =>
        jsonResponse({
          items: [{ ...itemSpecFixture, sequenceNo: 100, inspectionItemName: '서버가 고친 이름' }],
        }),
      ),
    ]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(within(itemPane()).getByRole('button', { name: '2번 항목 삭제' }));
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    expect(await screen.findByText('SYN-ITEM-CODE-01 · 서버가 고친 이름')).toBeInTheDocument();
    // 서버 채번 값(100)이 아니라 목록 안의 위치를 낸다.
    expect(within(itemPane()).queryByText('100')).not.toBeInTheDocument();
  });

  /*
   * 서버가 준 목록에 이미 중복이 있을 수 있다 — 화면이 만든 행만 검사하면
   * 옛 중복이 전체 치환에 실려 나가 저장 전체가 거부된다.
   */
  /* 저장할 수 없는 항목이 섞이면 [임시 저장]이 보내지 않고 걸린 칸을 빨갛게 · 고칠 일을 알린다(시안 B). */
  it('서버가 준 목록에 이미 중복 코드가 있으면 임시 저장이 보내지 않고 고칠 칸을 알린다', async () => {
    const { requests, user } = renderItems([
      itemListRoute(4002, [
        itemSpecFixture,
        { ...itemSpecFixture, inspectionItemSpecId: 5102, sequenceNo: 20 },
      ]),
      itemsSaveRoute(),
    ]);

    await screen.findAllByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    expect(await screen.findByText(t.editMode.invalid)).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
    expect(screen.getByRole('region', { name: '버전 정보' })).toBeInTheDocument();
  });

  /*
   * 버전 설정과 항목을 함께 고쳐도 한 번에 저장한다(시안 B) — 항목 저장은 버전 상세를 다시 읽어 고친 버전 값을 되돌리므로
   * 버전을 먼저 저장한 뒤 항목을 보낸다. 다 저장되면 읽기로 돌아간다.
   */
  it('버전 설정과 항목을 함께 고치면 버전 → 항목 순서로 저장하고 읽기로 돌아간다', async () => {
    const { requests, user } = renderItems([versionSaveRoute(), itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(within(itemPane()).getByRole('button', { name: '2번 항목 삭제' }));
    fireEvent.change(within(await openVersionForm()).getByLabelText('샘플 비율(%)'), {
      target: { value: '40' },
    });
    expect(screen.getByText(t.editMode.changed(2))).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);
    await waitFor(() =>
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(2),
    );
    expect(
      requests.filter((request) => request.method === 'PUT').map((request) => request.url.pathname),
    ).toEqual([VERSION_DETAIL_PATH, ITEMS_PATH]);
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: '버전 정보' })).not.toBeInTheDocument(),
    );
  });

  it('확정 버전에서는 항목 편집이 잠기고 순서 이동 열이 사라진다', async () => {
    renderItems(
      [versionDetailRoute(inspectionPlanVersionFixtures[1]), itemListRoute(4001, itemFixtures)],
      '?plan=3001&ver=4001',
    );

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');

    /* 잠긴 버전에는 누를 수 없는 추가 · 수정 단추와 표 위 안내 줄을 두지 않는다(#196). */
    expect(screen.queryByRole('button', { name: '항목 추가' })).not.toBeInTheDocument();
    expect(
      within(itemPane()).queryByRole('button', { name: '1번 항목 수정' }),
    ).not.toBeInTheDocument();
    expect(
      within(itemPane()).queryByRole('button', { name: /아래로|위로/ }),
    ).not.toBeInTheDocument();
    expect(
      within(itemPane()).queryByText('검사 항목을 추가하려면 신규 버전을 발행하세요.'),
    ).not.toBeInTheDocument();
  });

  /* 저장하지 않은 초안으로 세면 화면은 1건인데 서버는 0건이라 확정이 400으로 거부된다. */
  it('저장된 항목이 0건이면 확정이 비활성이고, 초안을 더하는 수정 중에는 확정이 없다', async () => {
    const { user } = renderItems([itemListRoute(4002, []), itemsSaveRoute()]);

    await screen.findByText('등록된 검사 항목이 없습니다');
    /* 사유는 「1건 이상 저장해야」 — 저장된 건수로 센다. */
    expect(await screen.findByRole('button', { name: '확정' })).toBeDisabled();
    expect(
      screen.getByText('확정은 검사 항목을 1건 이상 저장해야 할 수 있습니다.'),
    ).toBeInTheDocument();

    await startEditing();
    await user.click(screen.getByRole('button', { name: '항목 추가' }));
    const dialogNode = await dialog();
    await user.type(within(dialogNode).getByLabelText('항목코드'), 'SYN-ITEM-CODE-09');
    await user.type(within(dialogNode).getByLabelText('항목명'), '합성 항목 Z');
    await user.click(within(dialogNode).getByRole('combobox', { name: '검사값 유형' }));
    await user.click(screen.getByRole('option', { name: '수치' }));
    // 수치를 고르면 같은 창에 단위 · 기준값 · 상하한 칸이 나온다 — 단위만 필수다(사용자 지시 2026-11-30).
    await user.click(within(dialogNode).getByRole('combobox', { name: '검사 단위' }));
    await user.click(screen.getByRole('option', { name: 'EA · 개' }));
    await user.click(within(dialogNode).getByRole('button', { name: '확인' }));

    expect(await screen.findByDisplayValue('합성 항목 Z')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '확정' })).not.toBeInTheDocument();
  });
});

/**
 * 선택 목록 조회가 **실패**했을 때의 안내.
 *
 * 잘림과 「목록에 없는 값」은 이미 각각 덮여 있으나 실패 갈래는 계약이 정한 세 입력 중 하나이며
 * 알리지 않으면 이름이 이유 없이 비어 보이고 사용자는 값이 사라진 줄 안다.
 *
 * **실패가 잘림보다 우선한다** — 둘 다 참일 때 잘림 안내를 내면 「일부만 표시됩니다」가
 * 「아예 못 불러왔습니다」를 덮어 사용자가 지금 목록을 믿게 된다.
 */
describe('InspectionStandardScreen — 선택 목록 조회 실패', () => {
  it('품목 조회가 실패하면 기준 폼 위에 그 사실을 낸다', async () => {
    renderScreen(
      [
        {
          match: (request) => isGet(request, '/mdm/items'),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
        planListRoute(),
        planDetailRoute(),
        versionListRoute(),
        routingOptionsRoute(),
      ],
      '?plan=3001',
    );

    const form = await awaitPlanForm();

    expect(
      await within(form).findByText(
        '선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.',
      ),
    ).toBeInTheDocument();
    expect(
      within(form).queryByText(
        '선택 목록이 일부만 표시됩니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
      ),
    ).not.toBeInTheDocument();
  });

  it('단위·설비 조회가 실패하면 검사 항목 표 위에 그 사실을 내고 잘림 안내로 덮지 않는다', async () => {
    renderItems([
      {
        match: (request) => isGet(request, '/mdm/uoms'),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
      // 설비 목록은 성공하되 잘려서 온다 — 두 안내가 함께 참인 상태를 만든다.
      {
        match: (request) => isGet(request, '/mdm/equipments'),
        respond: () =>
          jsonResponse({
            items: [
              {
                equipmentId: 6001,
                plantId: 1,
                equipmentCode: 'SYN-EQ-01',
                equipmentName: '합성 설비 A',
                equipmentTypeCode: 'PENDING',
                processId: null,
                productionLineId: null,
                statusCode: 'PENDING',
                calibrationRequired: false,
                lastCalibrationDate: null,
                calibrationDueDate: null,
                isActive: true,
              },
            ],
            page: { page: 1, size: 50, total: 120 },
          }),
      },
    ]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');

    expect(
      await within(itemPane()).findByText(
        '선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.',
      ),
    ).toBeInTheDocument();
    expect(
      within(itemPane()).getByText(`10 ±1 ${messages.common.reference.failed}`),
    ).toBeInTheDocument();
    expect(within(itemPane()).queryByText('10 41')).not.toBeInTheDocument();
    expect(
      within(itemPane()).queryByText(
        '선택 목록이 일부만 표시됩니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
      ),
    ).not.toBeInTheDocument();
  });
});

/**
 * 선택을 옮기면 **편집 중이던 폼 상태도 함께 비운다**(결정 2).
 *
 * 비우지 않으면 상세를 다시 받을 수 없는 자리에서 옛 편집이 갇히고,
 * 그 편집은 화면 어디에도 보이지 않으면서 액션만 막는다 — 사용자가 풀 방법이 없다.
 */
describe('InspectionStandardScreen — 선택을 옮기면 폼 편집도 비운다', () => {
  it('버전 폼을 고친 채 다른 기준을 고르면 신규 버전 발행이 다시 열린다', async () => {
    const { user } = renderScreen(
      [
        planListRoute(),
        planDetailRoute(),
        planDetailRoute(inspectionPlanFixtures[1]),
        /* 둘째 기준에는 확정 버전만 있다 — 작성중 버전이 있으면 발행 단추 자체가 없다(#196). */
        {
          match: (request) =>
            isGet(request, VERSIONS_PATH) &&
            new URL(request.url).searchParams.get('inspectionPlanId') === '3002',
          respond: () =>
            jsonResponse({
              items: inspectionPlanVersionFixtures.map((version) => ({
                ...version,
                statusCode: 'CONFIRMED',
              })),
            }),
        },
        versionListRoute(),
        versionDetailRoute(),
        itemListRoute(),
        uomOptionsRoute(),
        equipmentOptionsRoute(),
        ...lookupRoutes(),
      ],
      '?plan=3001&ver=4002',
    );

    const form = await openVersionForm();
    fireEvent.change(within(form).getByLabelText('샘플 비율(%)'), { target: { value: '40' } });

    await user.click(screen.getByRole('button', { name: /, 합성 검사기준 B$/ }));
    /* 임시 저장하지 않은 편집이 있으면 먼저 묻는다(#227) — 버리고 옮긴다. */
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );

    /*
     * 기준을 바꾸면 `ver`가 사라져 버전 상세 조회가 꺼진다 — 폼 상태를 비우지 않으면
     * 재시드가 영영 일어나지 않아 「저장하지 않은 변경」이 참으로 굳는다.
     */
    await waitFor(async () => {
      expect(
        within(await versionPane()).getByRole('button', { name: '신규 버전 발행' }),
      ).toBeEnabled();
    });
    expect(
      screen.queryByText(
        '신규 버전 발행은 저장하지 않은 변경이 있으면 할 수 없습니다. 먼저 저장하거나 취소하세요.',
      ),
    ).not.toBeInTheDocument();
  });

  /*
   * 같은 규칙의 기준 폼 쪽. **상세 응답 객체가 그대로여도** 폼 상태를 비우면 재시드 조건이
   * 성립해 서버 값으로 다시 세워진다 — 비우지 않으면 옛 편집이 그대로 남는다.
   */
  /* 고른 줄을 다시 누르면 선택이 풀린다(#196) — 한 번 더 눌러 다시 고르면 서버 값으로 선다. */
  it('기준 폼을 고친 뒤 같은 기준을 풀었다 다시 고르면 고친 값이 남지 않는다', async () => {
    const { user } = renderSelectedPlan();

    const name = await findPlanField('기준명');
    await user.type(name, '-편집중');
    expect(screen.getByLabelText('기준명')).toHaveValue('합성 검사기준 A-편집중');

    await user.click(screen.getByRole('button', { name: /, 합성 검사기준 A$/ }));
    /* 임시 저장하지 않은 편집이 있으면 먼저 묻는다(#227) — 버리고 옮긴다. */
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );
    expect(await screen.findByText('검사 기준을 선택하세요')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /, 합성 검사기준 A$/ }));

    expect(await findPlanField('기준명')).toHaveValue('합성 검사기준 A');
  });
});

/* 임시 저장하지 않은 편집을 두고 옮기면 묻는다(사용자 지시 · #227). 「계속 편집」이면 그대로 남는다. */
describe('InspectionStandardScreen — 임시 저장하지 않고 옮기면 묻는다', () => {
  it('「계속 편집」을 누르면 옮기지 않고 고친 값이 남는다', async () => {
    const { user } = renderSelectedPlan();

    const name = await findPlanField('기준명');
    await user.type(name, '-편집중');

    await user.click(screen.getByRole('button', { name: /, 합성 검사기준 A$/ }));
    const dialog = await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' });
    expect(
      within(dialog).getByText(/저장하지 않고 나가면 변경 사항이 사라집니다/),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /닫기|close/i })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: '계속 편집' }));

    expect(screen.queryByRole('dialog', { name: '저장되지 않은 변경 사항' })).toBeNull();
    expect(screen.getByLabelText('기준명')).toHaveValue('합성 검사기준 A-편집중');
  });
});

/**
 * 결과는 있는데 이 쪽에는 없다 — 주소를 손으로 고치거나 조건이 좁아졌을 때 생긴다.
 * 「등록된 것이 없다」로 내면 사실과 다른 안내가 된다.
 */
describe('InspectionStandardScreen — 범위 밖 쪽', () => {
  it('결과가 있는데 이 쪽에 없으면 범위 밖 안내를 내고 0건 안내를 내지 않는다', async () => {
    renderScreen([planListRoute([], { page: 9, size: 50, total: 240 })], '?page=9');

    expect(await screen.findByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();
    expect(screen.getByText('첫 쪽으로 이동하세요.')).toBeInTheDocument();
    expect(screen.queryByText('등록된 검사기준이 없습니다')).not.toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 검사기준이 없습니다')).not.toBeInTheDocument();
  });

  it('「첫 쪽으로」를 누르면 첫 쪽을 다시 조회한다', async () => {
    const { requests, user } = renderScreen(
      [planListRoute([], { page: 9, size: 50, total: 240 })],
      '?page=9',
    );

    await user.click(await screen.findByRole('button', { name: '첫 쪽으로' }));

    expect(planRequests(requests).at(-1)?.url.searchParams.has('page')).toBe(false);
  });
});

/* 복사(omf-all-around#255) — 고른 버전의 설정 · 항목으로 다른 품목의 기준을 만든다. 등록 창을 원본 값으로 채워 연다. */
describe('InspectionStandardScreen — 기준 복사', () => {
  const copyRoute: StubRoute = {
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === `${PLANS_PATH}/3001:copy`,
    respond: () =>
      jsonResponse({ inspectionPlanId: 3009, inspectionPlanVersionId: 4009 }, { status: 201 }),
  };

  it('고른 버전이 있으면 「복사」가 서고, 창은 기준 코드 · 품목을 비운 채 원본 값으로 열린다', async () => {
    const { requests, user } = renderVersions([copyRoute], '?plan=3001&ver=4001');

    await user.click(await screen.findByRole('button', { name: t.actions.copy }));
    const dialog = await screen.findByRole('dialog', { name: t.detail.copyTitle });

    expect(within(dialog).getByRole('button', { name: t.detail.copyNote(1) })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('기준코드')).toHaveValue('');
    expect(within(dialog).getByLabelText('기준명')).toHaveValue(
      inspectionPlanFixtures[0]!.inspectionPlanName,
    );
    expect(requestsTo(requests, `${PLANS_PATH}/3001:copy`)).toHaveLength(0);
  });

  it('저장하면 원본 버전을 실어 :copy 를 보내고, 만든 기준의 작성중 버전을 연다', async () => {
    const { requests, router, user } = renderVersions([copyRoute], '?plan=3001&ver=4001');

    await user.click(await screen.findByRole('button', { name: t.actions.copy }));
    const dialog = await screen.findByRole('dialog', { name: t.detail.copyTitle });
    await user.type(within(dialog).getByLabelText('기준코드'), 'SYN-PLAN-COPY');
    await user.click(within(dialog).getByRole('combobox', { name: '품목' }));
    await user.click(await screen.findByRole('option', { name: /SYN-ITEM-01/ }));
    await user.click(within(dialog).getByRole('button', { name: t.actions.addPlan }));

    await screen.findByText(t.result.copied);
    const posts = requestsTo(requests, `${PLANS_PATH}/3001:copy`);
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0]!.body)).toMatchObject({
      inspectionPlanCode: 'SYN-PLAN-COPY',
      inspectionTypeCode: inspectionPlanFixtures[0]!.inspectionTypeCode,
      sourceVersionId: 4001,
    });
    const search = new URLSearchParams(router?.state.location.search);
    expect(search.get('plan')).toBe('3009');
    expect(search.get('ver')).toBe('4009');
  });

  it('버전을 고르지 않았으면 「복사」가 없다', async () => {
    renderSelectedPlan();

    await screen.findByRole('button', { name: '기본 정보 수정' });
    expect(screen.queryByRole('button', { name: t.actions.copy })).not.toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — OA 공장 계정의 PQC(#255)', () => {
  afterEach(() => {
    oaSheet.on = false;
  });

  /* 같은 등록 창에 사업부 · 출력 양식 칸을 더 보이고, 품목이 필수가 된다(사용자 결정 · #260). */
  it('「기준 추가」에서 PQC 를 고르면 같은 창에 사업부 · 출력 양식 칸이 서고 품목 없이는 등록할 수 없으며, 다른 유형으로 돌리면 검사 기준 칸으로 돌아간다', async () => {
    oaSheet.on = true;
    const { requests, user } = renderScreen([
      planListRoute(),
      ...lookupRoutes(),
      planCreateRoute(),
    ]);

    await user.click(await screen.findByRole('button', { name: '기준' }));
    await user.click(within(createForm()).getByRole('combobox', { name: '검사 유형' }));
    await user.click(screen.getByRole('option', { name: 'PQC (공정검사)' }));

    const form = createForm();
    expect(within(form).getByText(sheetT.editor.layout)).toBeInTheDocument();
    // 양식 안내는 칸 이름 옆 ⓘ 의 설명이다 — 늘 펼친 글로 두지 않는다.
    expect(
      within(form).getByRole('button', { name: sheetT.editor.layoutNote }),
    ).toBeInTheDocument();
    expect(within(form).queryByText(sheetT.editor.layoutNote)).not.toBeInTheDocument();
    expect(within(form).getByText(sheetT.editor.businessUnit)).toBeInTheDocument();
    expect(within(form).getByText(t.fields.inspectionPlanCode)).toBeInTheDocument();
    expect(within(form).queryByText(t.fields.defaultSkip)).not.toBeInTheDocument();

    /* 기준코드 · 기준명을 채워도 품목이 없으면 「기준 추가」가 서지 않는다. */
    await user.type(within(form).getByLabelText('기준코드'), 'SYN-SHEET-01');
    await user.type(within(form).getByLabelText('기준명'), '합성 검사표');
    expect(within(form).getByRole('button', { name: t.actions.addPlan })).toBeDisabled();

    await user.click(within(form).getByRole('combobox', { name: '검사 유형' }));
    await user.click(screen.getByRole('option', { name: 'IQC (수입검사)' }));
    expect(within(createForm()).queryByText(sheetT.editor.layout)).not.toBeInTheDocument();
    expect(within(createForm()).getByText(t.fields.defaultSkip)).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it('부품 공장 계정은 「기준 추가」에서 PQC 를 골라도 그대로 일반 기준을 짓는다', async () => {
    const { user } = renderScreen([planListRoute(), ...lookupRoutes(), planCreateRoute()]);

    await user.click(await screen.findByRole('button', { name: '기준' }));
    await user.click(within(createForm()).getByRole('combobox', { name: '검사 유형' }));
    await user.click(screen.getByRole('option', { name: 'PQC (공정검사)' }));

    expect(within(createForm()).getByRole('combobox', { name: '검사 유형' })).toHaveTextContent(
      'PQC (공정검사)',
    );
  });

  it('복사 창은 PQC 를 고를 수 없고, 원본이 PQC 면 유형을 비운다', async () => {
    oaSheet.on = true;
    const pqcPlan = inspectionPlanFixtures.find((plan) => plan.inspectionTypeCode === 'PQC')!;
    const { user } = renderScreen(
      [planListRoute(), planDetailRoute(pqcPlan), versionListRoute(), ...lookupRoutes()],
      `?plan=${String(pqcPlan.inspectionPlanId)}&ver=4001`,
    );

    await user.click(await screen.findByRole('button', { name: t.actions.copy }));
    const dialog = await screen.findByRole('dialog', { name: t.detail.copyTitle });
    const typeSelect = within(dialog).getByRole('combobox', { name: '검사 유형' });
    expect(typeSelect).not.toHaveTextContent('PQC');
    await user.click(typeSelect);

    expect(screen.queryByRole('option', { name: 'PQC (공정검사)' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'OQC (출하검사)' })).toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 목록 접기(#252 · #255)', () => {
  it('기준을 골라도 목록은 그대로이고, 접은 뒤 조회 조건을 바꾸면 다시 펼쳐진다(#350)', async () => {
    window.localStorage.removeItem('omf-mes:inspection-standard:split:collapsed');
    const { user } = renderScreen([planListRoute(), planDetailRoute(), ...lookupRoutes()]);

    await user.click(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ }));
    expect(
      screen.queryByRole('button', { name: messages.inspectionStandard.panes.listExpand }),
    ).toBeNull();
    await user.click(
      screen.getAllByRole('button', { name: messages.inspectionStandard.panes.listCollapse })[0]!,
    );
    expect(
      (
        await screen.findAllByRole('button', { name: messages.inspectionStandard.panes.listExpand })
      )[0]!,
    ).toBeInTheDocument();

    await user.click(
      within(screen.getByRole('search')).getByRole('combobox', { name: '검사 유형 선택' }),
    );
    await user.click(screen.getByRole('option', { name: 'OQC (출하검사)' }));

    expect(
      (
        await screen.findAllByRole('button', {
          name: messages.inspectionStandard.panes.listCollapse,
        })
      )[0]!,
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('고른 기준 없이 열리면 접힌 채 저장된 목록을 펼친다', async () => {
    window.localStorage.setItem('omf-mes:inspection-standard:split:collapsed', '1');
    renderScreen([planListRoute(), ...lookupRoutes()]);

    expect(
      (
        await screen.findAllByRole('button', {
          name: messages.inspectionStandard.panes.listCollapse,
        })
      )[0]!,
    ).toHaveAttribute('aria-pressed', 'false');
    window.localStorage.removeItem('omf-mes:inspection-standard:split:collapsed');
  });
});

/* 상세 표시 순서(omf-all-around#256) — 어떤 기준인지 · 어떻게 검사하는지를 먼저 보인다. */
describe('InspectionStandardScreen — 상세 표시 순서(#256)', () => {
  const labelsIn = (selector: string): string[] => {
    const box = document.querySelector(selector);
    return Array.from(box?.querySelectorAll('dt') ?? []).map((dt) => dt.textContent ?? '');
  };

  /* 사용 칩을 이 상자로 옮기고 칸 이름을 「~ 여부」로(사용자 지시 · #258). 승인 여부는 걷었다(#357). */
  /* IQC 기준은 품목 다음에 품목 검사 수준이 선다(omf-all-around#357). 품목은 품목코드 · 품목명 두 칸(#358). */
  it('기준 상세는 검사 유형 · 품목코드 · 품목명 · 검사 수준(IQC) · 기준명 · 기준코드 · 기본 생략 여부 · 사용 여부 순서다', async () => {
    renderSelectedVersion();
    await awaitVersionForm();

    expect(labelsIn('.inspection-standard-plan-facts').slice(0, 8)).toEqual([
      t.fields.inspectionType,
      t.listColumns.itemCode,
      t.listColumns.itemName,
      t.itemLevel.label,
      t.fields.inspectionPlanName,
      t.fields.inspectionPlanCode,
      t.detail.defaultSkipLabel,
      t.detail.activeLabel,
    ]);
  });

  /* 버전 · 상태는 카드 머리 줄로, 나머지는 「버전 설정」 묶음으로(사용자 시안 · #258). 검사 주기는 걷었다(#263). */
  it('버전 설정은 검사 방식 · 합격 · 불합격 · AQL · 적용 기간 순서고, 버전 · 상태는 머리 줄에 있다', async () => {
    renderSelectedVersion();
    await awaitVersionForm();

    const heading = document.querySelector('.inspection-standard-version-heading');
    expect(heading?.textContent).toContain(t.values.version(2));
    /* 검사 조건 표(시안 B) — 적용 기간은 버전 띠로 옮겼다. */
    const grid = document.querySelector('.inspection-standard-conditions');
    expect(Array.from(grid?.querySelectorAll('dt') ?? []).map((dt) => dt.textContent)).toEqual([
      t.versionSection.sampling,
      t.fields.acceptanceNumber,
      t.fields.rejectionNumber,
      t.fields.aqlValue,
    ]);
    expect(document.querySelector('.inspection-standard-version-period')?.textContent).toContain(
      '~',
    );
  });
});

/* 검사 수준 설정 화면을 합쳤다(omf-all-around#357) — 보기는 상세 칸, 지정 · 변경은 「기본 정보 수정」 창, 이력은 「이력」 창 탭. */
describe('InspectionStandardScreen — 품목 검사 수준(#357)', () => {
  const LEVELS = '/quality/item-inspection-levels';
  const HISTORIES = '/quality/item-inspection-level-histories';
  const LEVEL = {
    itemInspectionLevelId: 9,
    itemId: 5001,
    itemCode: 'SYN-ITEM-01',
    itemName: '합성 품목 A',
    inspectionLevelCode: 'NORMAL',
    autoSwitchEnabled: false,
    consecutiveAcceptCount: 0,
    updatedAt: '2026-11-01T00:00:00Z',
    versionNo: 3,
  };
  const HISTORY_ROW = {
    itemInspectionLevelHistoryId: 1,
    itemId: 5001,
    itemCode: 'SYN-ITEM-01',
    itemName: '합성 품목 A',
    fromLevelCode: null,
    toLevelCode: 'NORMAL',
    changeTypeCode: 'MANUAL',
    consecutiveAcceptCount: null,
    inspectionRequestId: null,
    inspectionRequestNo: null,
    reason: '합성 최초 지정',
    changedAt: '2026-11-01T00:00:00Z',
    changedByName: '합성 사용자',
  };
  const levelRoutes = (levels: object[], histories: object[] = [HISTORY_ROW]): StubRoute[] => [
    {
      match: (request) => isGet(request, LEVELS),
      respond: () =>
        jsonResponse({ items: levels, page: { page: 1, size: 1, total: levels.length } }),
    },
    {
      match: (request) =>
        request.method === 'PUT' && new URL(request.url).pathname === `${LEVELS}/9`,
      respond: () => jsonResponse({ ...LEVEL, inspectionLevelCode: 'TIGHTENED', versionNo: 4 }),
    },
    {
      match: (request) => request.method === 'POST' && new URL(request.url).pathname === LEVELS,
      respond: () => jsonResponse({ ...LEVEL, versionNo: 1 }, { status: 201 }),
    },
    {
      match: (request) => isGet(request, HISTORIES),
      respond: () =>
        jsonResponse({
          items: histories,
          page: { page: 1, size: 50, total: histories.length },
        }),
    },
  ];
  const levelSelect = () => within(planForm()).getByRole('combobox', { name: '검사 수준' });

  it('상세 칸은 수준만 보이고 단추를 두지 않는다', async () => {
    renderSelectedPlan(levelRoutes([LEVEL]));

    const facts = await waitFor(() => {
      const box = document.querySelector('.inspection-standard-plan-facts');
      expect(box).not.toBeNull();
      return box as HTMLElement;
    });
    expect(await within(facts).findByText('보통')).toBeInTheDocument();
    /* 칸 옆 단추는 「변경 이력」 하나뿐 — 지정 · 변경은 「기본 정보 수정」 창(시안 B). */
    expect(
      within(facts)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['변경 이력']);
  });

  /* 기본 정보와 검사 수준은 한 요청으로 저장한다 — 둘 중 하나만 저장되지 않는다(사용자 지시 · #357). */
  const levelWrites = (requests: { method: string; url: URL }[]) =>
    requests.filter(
      (r) => (r.method === 'PUT' || r.method === 'POST') && r.url.pathname.startsWith(LEVELS),
    );

  it('수준만 바꿔도 기본 정보 수정 요청 하나에 수준 · 사유를 실어 보내고 창을 닫는다', async () => {
    const { requests, user } = renderSelectedPlan([planSaveRoute(), ...levelRoutes([LEVEL])]);
    await awaitPlanForm();

    await user.click(await waitFor(levelSelect));
    await user.click(screen.getByRole('option', { name: '엄격' }));
    await user.type(within(planForm()).getByLabelText('변경 사유'), '고객 클레임');
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));

    await screen.findByText('저장했습니다');
    const puts = requests.filter((r) => r.method === 'PUT' && r.url.pathname === PLAN_DETAIL_PATH);
    expect(puts).toHaveLength(1);
    expect(JSON.parse(puts[0]?.body ?? '{}')).toMatchObject({
      inspectionLevelCode: 'TIGHTENED',
      inspectionLevelReason: '고객 클레임',
      /* 창에서 본 수준의 판 — 그 사이 다른 사람이 바꿨으면 서버가 409 로 막는다. */
      inspectionLevelVersionNo: 3,
    });
    expect(levelWrites(requests)).toHaveLength(0);
    expect(screen.queryByRole('region', { name: '기준 정보' })).not.toBeInTheDocument();
  });

  it('기준명과 수준을 함께 바꿔도 요청은 하나다', async () => {
    const { requests, user } = renderSelectedPlan([planSaveRoute(), ...levelRoutes([LEVEL])]);

    await user.type(await findPlanField('기준명'), 'X');
    await user.click(await waitFor(levelSelect));
    await user.click(screen.getByRole('option', { name: '엄격' }));
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));

    await screen.findByText('저장했습니다');
    const puts = requests.filter((r) => r.method === 'PUT' && r.url.pathname === PLAN_DETAIL_PATH);
    expect(puts).toHaveLength(1);
    expect(JSON.parse(puts[0]?.body ?? '{}')).toMatchObject({ inspectionLevelCode: 'TIGHTENED' });
    expect(JSON.parse(puts[0]?.body ?? '{}')).not.toHaveProperty('inspectionLevelReason');
    expect(levelWrites(requests)).toHaveLength(0);
  });

  it('수준을 그대로 두면 수준 칸을 싣지 않는다', async () => {
    const { requests, user } = renderSelectedPlan([planSaveRoute(), ...levelRoutes([LEVEL])]);

    await user.type(await findPlanField('기준명'), 'X');
    await waitFor(levelSelect);
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));

    await screen.findByText('저장했습니다');
    const put = requests.find((r) => r.method === 'PUT' && r.url.pathname === PLAN_DETAIL_PATH);
    expect(JSON.parse(put?.body ?? '{}')).not.toHaveProperty('inspectionLevelCode');
  });

  it('수준이 없는 품목은 「미지정」에서 골라 지정한다', async () => {
    const { requests, user } = renderSelectedPlan([planSaveRoute(), ...levelRoutes([])]);
    await awaitPlanForm();

    await user.click(await waitFor(levelSelect));
    expect(screen.getByRole('option', { name: '미지정' })).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: '수월' }));
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));

    await screen.findByText('저장했습니다');
    const put = requests.find((r) => r.method === 'PUT' && r.url.pathname === PLAN_DETAIL_PATH);
    expect(JSON.parse(put?.body ?? '{}')).toMatchObject({
      inspectionLevelCode: 'REDUCED',
      inspectionLevelVersionNo: null,
    });
    expect(levelWrites(requests)).toHaveLength(0);
  });

  it('서버가 수준을 거절하면 창이 열린 채 수준 칸 아래에 알리고 아무것도 저장되지 않는다', async () => {
    const { user } = renderSelectedPlan([
      planSaveRoute(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'inspectionLevelCode',
                code: 'INVALID',
                message: '검사 수준은 품목이 있는 IQC 검사 기준에서만 정할 수 있습니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
      ...levelRoutes([LEVEL]),
    ]);
    await awaitPlanForm();

    await user.click(await waitFor(levelSelect));
    await user.click(screen.getByRole('option', { name: '엄격' }));
    await user.click(within(planForm()).getByRole('button', { name: '저장' }));

    expect(
      await within(planForm()).findByText(
        '검사 수준은 품목이 있는 IQC 검사 기준에서만 정할 수 있습니다.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('저장했습니다')).not.toBeInTheDocument();
  });

  /*
   * 검사 수준은 버전이 아니라 품목(기준 전체)에 걸린다 — 이력은 기본 정보 「검사 수준」 칸 옆 「변경 이력」 창으로 본다(사용자 결정
   * 2026-12-07 시안 B · 종전 「버전 관리 · 검사 수준 변경 이력」 탭).
   */
  it('IQC 기준은 검사 수준 칸 옆 「변경 이력」 창에서 그 품목의 변경 이력을 보인다', async () => {
    const { requests, user } = renderSelectedPlan(levelRoutes([LEVEL]));

    expect(screen.queryByRole('tab', { name: '버전 관리' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '검사 수준 이력' })).not.toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: '변경 이력' }));
    const section = await screen.findByRole('region', { name: '검사 수준 변경 이력' });
    expect(await within(section).findByText('합성 최초 지정')).toBeInTheDocument();
    /* 탭 이름이 곧 제목이다 — 상자 안에 같은 제목을 되풀이하지 않는다(사용자 지시). */
    expect(within(section).queryByRole('heading')).not.toBeInTheDocument();
    const headers = within(section)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    expect(headers.slice(0, 4)).toEqual(['변경 일시', '변경 전', '변경 후', '변경자']);
    expect(within(section).getByText('최초 지정')).toBeInTheDocument();
    expect(within(section).getByText('합성 사용자')).toBeInTheDocument();
    expect(requestsTo(requests, HISTORIES)[0]?.url.searchParams.get('itemId')).toBe('5001');

    /* 창을 닫아도 고른 기준은 그대로다. */
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(screen.getByRole('button', { name: /, 합성 검사기준 A$/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  /* 서버는 최근 것부터만 준다 — 다 받아 화면이 정렬하므로 쪽을 넘어서도 순서가 맞다(사용자 지시). */
  it('변경 일시 머리를 누르면 오름 · 내림이 바뀌고, 사유는 글이면 왼쪽 · 「—」면 가운데로 놓는다', async () => {
    const later = {
      ...HISTORY_ROW,
      itemInspectionLevelHistoryId: 2,
      fromLevelCode: 'NORMAL',
      toLevelCode: 'TIGHTENED',
      reason: null,
      changedAt: '2026-11-05T00:00:00Z',
    };
    const { user } = renderSelectedPlan(levelRoutes([LEVEL], [later, HISTORY_ROW]));

    await user.click(await screen.findByRole('button', { name: '변경 이력' }));
    const section = await screen.findByRole('region', { name: '검사 수준 변경 이력' });
    await within(section).findByText('합성 최초 지정');
    const firstRowText = () => within(section).getAllByRole('row')[1]?.textContent ?? '';
    const header = within(section).getByRole('columnheader', { name: /변경 일시/ });

    expect(header).toHaveAttribute('aria-sort', 'descending');
    expect(firstRowText()).toContain('엄격');
    expect(within(section).getByText('—')).toHaveClass('is-empty');
    expect(within(section).getByText('합성 최초 지정')).not.toHaveClass('is-empty');

    await user.click(within(header).getByRole('button', { name: /변경 일시/ }));
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    expect(firstRowText()).toContain('합성 최초 지정');

    await user.click(within(header).getByRole('button', { name: /변경 일시/ }));
    expect(header).toHaveAttribute('aria-sort', 'descending');
    expect(firstRowText()).toContain('엄격');
  });

  it('수준 변경 이력이 없으면 「검사 수준 변경 이력이 없습니다.」라고 낸다', async () => {
    const { user } = renderSelectedPlan(levelRoutes([LEVEL], []));

    await user.click(await screen.findByRole('button', { name: '변경 이력' }));
    const section = await screen.findByRole('region', { name: '검사 수준 변경 이력' });
    expect(await within(section).findByText('검사 수준 변경 이력이 없습니다.')).toBeInTheDocument();
  });

  it('「버전 이력」 창에는 검사 기준 이력만 있다 — 검사 수준 이력은 「변경 이력」 창 한 곳(#357)', async () => {
    const { user } = renderSelectedVersion([
      ...levelRoutes([LEVEL]),
      {
        match: (request) => isGet(request, '/audit/events'),
        respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
      },
    ]);
    await awaitVersionForm();

    await clickVersionMenu('버전 이력');
    const dialog = await screen.findByRole('dialog', { name: /^버전 이력/ });
    expect(within(dialog).queryByRole('tab')).not.toBeInTheDocument();
    expect(within(dialog).getByText('최근 1년')).toBeInTheDocument();
    expect(within(dialog).queryByText('합성 최초 지정')).not.toBeInTheDocument();
  });
});
