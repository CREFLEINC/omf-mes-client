import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { SessionProvider } from '../../patterns/session';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { processFixtures } from './fixtures';
import { RoutingScreen } from './screen';

const t = messages.routing;

interface RecordedRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: string;
}

const process = { ...processFixtures[0]!, processTypeCode: 'MACHINING' };
const inactiveProcess = { ...processFixtures[2]!, processTypeCode: 'INSPECTION' };
const routingUsage = {
  routingCount: 4,
  examples: [
    {
      routingId: 1,
      routingCode: 'RT-A',
      routingVersion: 1,
      itemCode: 'ITEM-A',
      statusCode: 'CONFIRMED',
    },
    {
      routingId: 2,
      routingCode: 'RT-A',
      routingVersion: 2,
      itemCode: 'ITEM-A',
      statusCode: 'DRAFT',
    },
    {
      routingId: 3,
      routingCode: 'RT-B',
      routingVersion: 1,
      itemCode: 'ITEM-B',
      statusCode: 'CONFIRMED',
    },
  ],
};

const editability = { codeEditable: false, reason: 'REFERENCED', referenceCount: 12 };

const SESSION_PLANT_ROUTES: StubRoute[] = [
  {
    match: (request) => new URL(request.url).pathname === '/mdm/plants',
    respond: () =>
      jsonResponse({
        items: [
          {
            plantId: 8401,
            legalEntityId: 1,
            businessUnitId: 8301,
            plantCode: 'PL-PARTS',
            plantName: '부품 공장',
            timezoneCode: 'UTC',
            isActive: true,
          },
        ],
        page: { page: 1, size: 100, total: 1 },
      }),
  },
  {
    match: (request) => {
      const url = new URL(request.url);
      return (
        url.pathname === '/mdm/code-values' &&
        url.searchParams.get('codeGroupCode') !== 'PROCESS_TYPE'
      );
    },
    respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
  },
];

const routes = (): StubRoute[] => [
  {
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === '/mdm/processes',
    respond: () =>
      jsonResponse({ items: [process, inactiveProcess], page: { page: 1, size: 20, total: 2 } }),
  },
  {
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === '/mdm/processes',
    respond: () =>
      jsonResponse(
        {
          processId: 9010,
          processCode: 'OP-CUT',
          processName: '절단',
          processTypeCode: 'MACHINING',
          isActive: true,
        },
        { status: 201 },
      ),
  },
  {
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === '/mdm/code-values',
    respond: () =>
      jsonResponse({
        items: [
          {
            codeValueId: 1,
            codeGroupId: 1,
            code: 'MACHINING',
            codeName: '가공',
            displayOrder: 1,
            isActive: true,
          },
          {
            codeValueId: 2,
            codeGroupId: 1,
            code: 'INSPECTION',
            codeName: '검사',
            displayOrder: 2,
            isActive: true,
          },
        ],
        page: { page: 1, size: 20, total: 2 },
      }),
  },
  {
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === '/mdm/processes/9001',
    respond: () =>
      jsonResponse({ process, editability, routingUsage }, { headers: { ETag: '"7"' } }),
  },
  {
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === '/mdm/processes/9003',
    respond: () =>
      jsonResponse(
        {
          process: inactiveProcess,
          editability: { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
        },
        { headers: { ETag: '"4"' } },
      ),
  },
  {
    match: (request) =>
      request.method === 'PUT' && new URL(request.url).pathname === '/mdm/processes/9001',
    respond: () =>
      jsonResponse({ ...process, processName: '정밀 사출' }, { headers: { ETag: '"8"' } }),
  },
  {
    match: (request) =>
      request.method === 'POST' &&
      new URL(request.url).pathname === '/mdm/processes/9001:deactivate',
    respond: () => jsonResponse({ ...process, isActive: false }),
  },
  {
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === '/mdm/processes/9003:activate',
    respond: () => jsonResponse({ ...inactiveProcess, isActive: true }),
  },
  {
    match: (request) =>
      request.method === 'GET' && new URL(request.url).pathname === '/mdm/processes/9010',
    respond: () =>
      jsonResponse(
        {
          process: {
            processId: 9010,
            processCode: 'OP-CUT',
            processName: '절단',
            processTypeCode: 'MACHINING',
            isActive: true,
          },
          editability: { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
        },
        { headers: { ETag: '"1"' } },
      ),
  },
];

const renderScreen = (extra: StubRoute[] = []) => {
  const recorded: RecordedRequest[] = [];
  const stub = createStubFetch([...extra, ...routes()]);
  const fetch: StubFetch = async (request) => {
    recorded.push({
      method: request.method,
      url: new URL(request.url),
      headers: new Headers(request.headers),
      body: request.method === 'GET' ? '' : await request.clone().text(),
    });
    return stub(request);
  };
  renderWithProviders(
    <SessionProvider>
      <RoutingScreen tab="processes" />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch,
      route: '/master-data/processes?inactive=1',
      dataRouter: true,
    },
  );
  return { recorded, user: userEvent.setup() };
};

const processListRequests = <T extends { method: string; url: URL }>(recorded: T[]): T[] =>
  recorded.filter(
    (request) =>
      request.method === 'GET' &&
      request.url.pathname === '/mdm/processes' &&
      request.url.searchParams.get('size') !== '1',
  );

const findRowButton = async (code: string, name: string): Promise<HTMLElement> => {
  const row = (
    await screen.findByText(code, { selector: '.routing-process-list .cut-hint-text' })
  ).closest('tr');
  if (row === null) throw new Error(`${code} 줄이 없습니다.`);
  return within(row).getByRole('button', { name });
};

describe('RoutingScreen — 공정 관리 탭', () => {
  afterEach(() => {
    window.localStorage.removeItem('omf-mes:routing:process-split:collapsed');
  });

  it('탭은 셸 탭 막대(주소)가 고르고, 공정 목록은 품목 선택 없이 조회한다', async () => {
    const { recorded } = renderScreen();

    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(await screen.findByText('OP-INJ')).toBeInTheDocument();
    expect(screen.getByText('가공')).toBeInTheDocument();

    const listRequest = processListRequests(recorded)[0];
    expect(listRequest?.url.searchParams.get('includeInactive')).toBe('true');
    expect(recorded.some((request) => request.url.pathname === '/mdm/items')).toBe(false);
  });

  it('줄 끝 [수정]은 상세를 받아 수정 팝업을 열고, 코드만 잠그며 수정에는 상세 ETag를 보낸다(#360)', async () => {
    const { recorded, user } = renderScreen();
    await user.click(await findRowButton('OP-INJ', '수정'));

    const form = await screen.findByRole('dialog', { name: '공정 수정' });
    expect(within(form).getByLabelText('공정코드')).toHaveValue('OP-INJ');
    expect(within(form).getByLabelText('공정코드')).toBeDisabled();
    expect(within(form).getByText(/12건/)).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: '저장' })).toBeDisabled();

    const name = within(form).getByLabelText('공정명');
    await user.clear(name);
    await user.type(name, '정밀 사출');
    expect(within(form).getByLabelText('베트남어명')).toHaveValue('');
    await user.type(within(form).getByLabelText('베트남어명'), ' Ép phun ');
    await user.click(within(form).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(
        recorded.filter(
          (request) => request.method === 'PUT' && request.url.pathname === '/mdm/processes/9001',
        ),
      ).toHaveLength(1);
    });
    const update = recorded.find((request) => request.method === 'PUT');
    expect(update?.headers.get('If-Match')).toBe('"7"');
    expect(JSON.parse(update?.body ?? '{}')).toEqual({
      plantId: 1,
      processCode: 'OP-INJ',
      processName: '정밀 사출',
      nameVi: 'Ép phun',
      processTypeCode: 'MACHINING',
      materialReadyRequired: false,
    });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '공정 수정' })).toBeNull());
  });

  it('수정 팝업에서 「자재 확보 확인」을 켜면 그 값만 바꿔 저장한다(#2681)', async () => {
    const { recorded, user } = renderScreen();
    await user.click(await findRowButton('OP-INJ', '수정'));

    const form = await screen.findByRole('dialog', { name: '공정 수정' });
    const gate = within(form).getByRole('checkbox', { name: '자재 확보 확인' });
    expect(gate).not.toBeChecked();
    expect(within(form).getByText(/작업 시작 · 실적 등록이 됩니다/u)).toBeInTheDocument();
    await user.click(gate);
    await user.click(within(form).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(recorded.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });
    const update = recorded.find((request) => request.method === 'PUT');
    expect(JSON.parse(update?.body ?? '{}')).toMatchObject({ materialReadyRequired: true });
  });

  it('수정 팝업의 취소는 고친 값을 버리고 닫는다 — 다시 열면 저장된 값이다(#360)', async () => {
    const { recorded, user } = renderScreen();
    await user.click(await findRowButton('OP-INJ', '수정'));
    const form = await screen.findByRole('dialog', { name: '공정 수정' });
    await user.type(within(form).getByLabelText('공정명'), '-X');

    await user.click(within(form).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '공정 수정' })).toBeNull());

    await user.click(await findRowButton('OP-INJ', '수정'));
    const reopened = await screen.findByRole('dialog', { name: '공정 수정' });
    expect(within(reopened).getByLabelText('공정명')).toHaveValue('사출');
    expect(recorded.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('쓰는 라우팅이 있는 공정의 [사용 중지]는 라우팅 건수·예시로 경고하고 [계속]하면 If-Match와 함께 보낸다', async () => {
    const { recorded, user } = renderScreen();
    await user.click(await findRowButton('OP-INJ', '사용 중지'));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('사출')).toBeInTheDocument();
    expect(
      within(dialog).getByText(t.dialog.deactivateProcessRoutingWarning(4)),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        t.dialog.deactivateProcessRoutingExample('RT-A', 2, 'ITEM-A', '작성중'),
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(t.dialog.deactivateProcessRoutingMore(1))).toBeInTheDocument();
    expect(recorded.some((request) => request.url.pathname.endsWith(':deactivate'))).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: '계속' }));

    await waitFor(() => {
      expect(
        recorded.filter((request) => request.url.pathname.endsWith(':deactivate')),
      ).toHaveLength(1);
    });
    const request = recorded.find((item) => item.url.pathname.endsWith(':deactivate'));
    expect(request?.headers.get('If-Match')).toBe('"7"');
    expect(request?.body).toBe('');
  });

  it('쓰는 라우팅이 없는 공정의 [사용 중지]는 창 없이 바로 보낸다', async () => {
    const { recorded, user } = renderScreen([
      {
        match: (request) =>
          request.method === 'GET' && new URL(request.url).pathname === '/mdm/processes/9001',
        respond: () =>
          jsonResponse(
            { process, editability, routingUsage: { routingCount: 0, examples: [] } },
            { headers: { ETag: '"7"' } },
          ),
      },
    ]);
    await user.click(await findRowButton('OP-INJ', '사용 중지'));

    await waitFor(() => {
      expect(
        recorded.filter((request) => request.url.pathname.endsWith(':deactivate')),
      ).toHaveLength(1);
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      recorded.find((item) => item.url.pathname.endsWith(':deactivate'))?.headers.get('If-Match'),
    ).toBe('"7"');
  });

  it('바로 보낸 사용 중지가 실패하면 오류 창을 한 번 열고, [취소]로 닫힌다', async () => {
    const { recorded, user } = renderScreen([
      {
        match: (request) =>
          request.method === 'GET' && new URL(request.url).pathname === '/mdm/processes/9001',
        respond: () =>
          jsonResponse(
            { process, editability, routingUsage: { routingCount: 0, examples: [] } },
            { headers: { ETag: '"7"' } },
          ),
      },
      {
        match: (request) =>
          request.method === 'POST' &&
          new URL(request.url).pathname === '/mdm/processes/9001:deactivate',
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);
    await user.click(await findRowButton('OP-INJ', '사용 중지'));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(recorded.filter((request) => request.url.pathname.endsWith(':deactivate'))).toHaveLength(
      1,
    );
  });

  it('라우팅 건수를 받지 못하면 바로 보내지 않고 종전 확인 창을 띄운다', async () => {
    const { recorded, user } = renderScreen([
      {
        match: (request) =>
          request.method === 'GET' && new URL(request.url).pathname === '/mdm/processes/9001',
        respond: () => jsonResponse({ process, editability }, { headers: { ETag: '"7"' } }),
      },
    ]);
    await user.click(await findRowButton('OP-INJ', '사용 중지'));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('이 공정의 사용을 중지하시겠습니까?')).toBeInTheDocument();
    expect(recorded.some((request) => request.url.pathname.endsWith(':deactivate'))).toBe(false);
  });

  it('미사용 공정은 줄 끝 [재사용]으로 별도 activate 경로를 부른다', async () => {
    const { recorded, user } = renderScreen();
    await user.click(await findRowButton('OP-PNT', '재사용'));

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/새로운 라우팅에 이 공정을 추가할 수 있습니다/),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '재사용' }));

    await waitFor(() => {
      expect(recorded.filter((request) => request.url.pathname.endsWith(':activate'))).toHaveLength(
        1,
      );
    });
    const request = recorded.find((item) => item.url.pathname.endsWith(':activate'));
    expect(request?.headers.get('If-Match')).toBe('"4"');
  });

  it('사용 중지 · 재사용 · 수정 단추에 같은 크기 아이콘이 붙는다(#360)', async () => {
    renderScreen();

    for (const [code, name, icon] of [
      ['OP-INJ', '사용 중지', 'block'],
      ['OP-PNT', '재사용', 'restart_alt'],
      ['OP-INJ', '수정', 'edit'],
    ] as const) {
      const glyph = (await findRowButton(code, name)).querySelector<HTMLElement>(
        '[aria-hidden="true"]',
      );
      expect(glyph).toHaveTextContent(icon);
      expect(glyph).toHaveStyle({ fontSize: '16px' });
    }
  });

  it('줄을 눌러도 아무 일이 없다 — 상세 상자 · 주소 선택값 · 목록 접기가 없다(#360)', async () => {
    const { recorded, user } = renderScreen();
    await user.click(await screen.findByText('OP-INJ'));
    await user.click(screen.getByText('사출'));

    expect(screen.queryByRole('button', { name: 'OP-INJ' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('region', { name: '공정 상세' })).toBeNull();
    expect(document.querySelector('[aria-current="true"]')).toBeNull();
    expect(recorded.some((request) => request.url.pathname === '/mdm/processes/9001')).toBe(false);
    expect(
      screen.queryByRole('button', { name: messages.common.inspectionHub.listCollapse }),
    ).toBeNull();
    const split = document.querySelector('.routing-process-split');
    expect(split?.children).toHaveLength(1);
    expect(screen.getByRole('heading', { name: '공정 목록' })).toBeInTheDocument();
  });

  it('줄 끝 [수정]의 상세 조회에 실패하면 팝업 대신 오류 배너와 다시 시도가 뜬다(#360)', async () => {
    const { user } = renderScreen([
      {
        match: (request) =>
          request.method === 'GET' && new URL(request.url).pathname === '/mdm/processes/9001',
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);
    await user.click(await findRowButton('OP-INJ', '수정'));

    expect(await screen.findByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('새 공정은 팝업에서 코드·명칭·동적 유형만 등록하고, 저장하면 팝업이 닫힌다', async () => {
    const { recorded, user } = renderScreen(SESSION_PLANT_ROUTES);
    await screen.findByText('OP-INJ');
    await user.click(screen.getByRole('button', { name: '공정' }));

    const form = await screen.findByRole('dialog', { name: '공정 추가' });
    await user.type(within(form).getByLabelText('공정코드'), ' OP-CUT ');
    await user.type(within(form).getByLabelText('공정명'), ' 절단 ');
    await user.click(within(form).getByLabelText('공정 유형'));
    await user.click(screen.getByRole('option', { name: '가공' }));
    await user.click(within(form).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(
        recorded.filter(
          (request) => request.method === 'POST' && request.url.pathname === '/mdm/processes',
        ),
      ).toHaveLength(1);
    });
    const create = recorded.find(
      (request) => request.method === 'POST' && request.url.pathname === '/mdm/processes',
    );
    expect(JSON.parse(create?.body ?? '{}')).toEqual({
      plantId: 8401,
      processCode: 'OP-CUT',
      processName: '절단',
      nameVi: null,
      processTypeCode: 'MACHINING',
      materialReadyRequired: false,
    });
    expect(create?.headers.get('If-Match')).toBeNull();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '공정 추가' })).toBeNull());
    expect(screen.queryByRole('region', { name: '공정 상세' })).toBeNull();
  });
});
