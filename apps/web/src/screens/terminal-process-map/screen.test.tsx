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
import { TerminalProcessMapScreen } from './screen';
import { SessionProvider } from '../../patterns/session';

const t = messages.terminalProcessMap;
const path = (request: Request): string => new URL(request.url).pathname;
const page = (items: unknown[]) => ({ items, page: { page: 1, size: 50, total: items.length } });

const terminal = (id: number, code: string, overrides: Record<string, unknown> = {}) => ({
  terminalId: id,
  terminalCode: code,
  plantId: 1,
  /* 공정별 기능 구성은 POP 단말에만 보인다 — 기본 단말은 POP. */
  terminalTypeCode: 'POP',
  statusCode: 'SYN-RUN',
  registrationStatusCode: 'UNREGISTERED',
  isActive: true,
  versionNo: 1,
  ...overrides,
});
const unregistered = terminal(701, 'SYN-TERM-01');
const registered = terminal(702, 'SYN-TERM-02', {
  registrationStatusCode: 'REGISTERED',
  terminalTypeCode: 'SYN-TYPE',
});

/* 공통코드 표시명 — 이름이 없는 코드는 화면이 코드를 그대로 보인다. */
const codeNames: Record<string, { code: string; codeName: string }[]> = {
  TERMINAL_TYPE: [
    { code: 'POP', codeName: 'POP' },
    { code: 'SYN-TYPE', codeName: '합성 유형' },
  ],
  TERMINAL_STATUS: [{ code: 'SYN-RUN', codeName: '합성 가동' }],
};

const routes: StubRoute[] = [
  {
    match: (request) => path(request) === '/mdm/terminals',
    respond: () => jsonResponse(page([unregistered, registered])),
  },
  {
    match: (request) => /^\/mdm\/terminals\/\d+$/.test(path(request)),
    respond: (request) =>
      jsonResponse(path(request).endsWith('/702') ? registered : unregistered, {
        headers: { ETag: '"1"' },
      }),
  },
  {
    match: (request) => /^\/mdm\/terminals\/\d+\/processes$/.test(path(request)),
    respond: () => jsonResponse(page([]), { headers: { ETag: '"1"' } }),
  },
  {
    match: (request) => path(request) === '/mdm/code-values',
    respond: (request) => {
      const group = new URL(request.url).searchParams.get('codeGroupCode') ?? '';
      return jsonResponse(
        page(
          (codeNames[group] ?? []).map((value, index) => ({
            ...value,
            codeValueId: index + 1,
            displayOrder: index + 1,
            isActive: true,
          })),
        ),
      );
    },
  },
  {
    match: (request) =>
      ['/mdm/plants', '/mdm/equipments', '/mdm/processes'].includes(path(request)),
    respond: () => jsonResponse(page([])),
  },
];

const renderScreen = (route = '/system/terminal-process-map') =>
  renderWithProviders(
    <SessionProvider>
      <TerminalProcessMapScreen />
    </SessionProvider>,
    {
      fetch: createStubFetch(routes),
      route,
      session: null,
      dataRouter: true,
    },
  );

describe('TerminalProcessMapScreen 표시', () => {
  it('선택 전에는 오른쪽 카드가 고르라는 안내 하나만 보이고 기능 구성은 아직 없다', async () => {
    renderScreen();
    await screen.findByRole('button', { name: 'SYN-TERM-01' });

    expect(screen.getAllByText(t.grid.selectTerminalTitle)).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: t.panes.grid })).not.toBeInTheDocument();
    /* 머리글(경로 · 화면 이름)은 두지 않는다 — 단말 추가는 목록 제목 줄 맨 오른쪽 「+ 단말」이다(사용자 결정 2026-12-05). */
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    const listPane = screen.getByRole('region', { name: t.panes.list });
    expect(
      within(listPane).getByRole('button', { name: t.terminal.addTarget }),
    ).toBeInTheDocument();
  });

  it('목록은 단말 유형을 공통코드 이름으로, 사용 상태를 운영 상태 자리에 보인다', async () => {
    renderScreen();
    const table = await screen.findByRole('table');
    await within(table).findAllByText('합성 유형');

    /* 열 순서: 유형 · 단말 코드 · 사용 · 등록 · 설치 설비 · 창고(용어 정리 2026-11-20 · #333, 2026-12-04 · 유형 맨 앞 2026-12-09) */
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => (cell.textContent ?? '').replace('drag_indicator', ''));
    expect(headers.slice(0, 4)).toEqual([
      t.list.type,
      t.list.code,
      t.list.activeHeader,
      t.list.registration,
    ]);
    expect(headers).not.toContain(t.list.status);

    const firstRow = within(table).getByRole('button', { name: 'SYN-TERM-01' }).closest('tr');
    if (firstRow === null) throw new Error('행 없음');
    /* 사용 · 등록 값은 Y · N(사용자 지시 2026-12-04) — SYN-TERM-01 은 사용 중 · 미등록. */
    expect(firstRow.children[2]?.textContent).toBe(t.list.yes);
    expect(firstRow.children[3]?.textContent).toBe(t.list.no);
    expect(within(table).queryByText('SYN-TYPE')).not.toBeInTheDocument();
  });

  it('운영 상태는 단말 정보에서 공통코드 이름으로 보이고, 미등록 단말은 되풀이하지 않는다', async () => {
    const { unmount } = renderScreen('/system/terminal-process-map?terminal=702');
    expect(await screen.findByText('합성 가동')).toBeInTheDocument();
    unmount();

    renderScreen('/system/terminal-process-map?terminal=701');
    /* 단말 정보 표 — 항목 칸(th) 바로 옆 값 칸(td). */
    const label = await screen.findByRole('rowheader', { name: t.terminal.status });
    await waitFor(() => expect(label.nextElementSibling?.textContent).toBe(t.list.notAvailable));
  });

  it('단말 정보 표는 한 줄에 정보 하나만 — 항목 칸 하나와 값 칸 하나', async () => {
    renderScreen('/system/terminal-process-map?terminal=701');
    const registration = await screen.findByRole('rowheader', { name: t.terminal.registration });
    await waitFor(() => expect(registration.nextElementSibling?.textContent).toBe(t.list.no));

    const table = registration.closest('table');
    if (table === null) throw new Error('표 없음');
    const rows = within(table).getAllByRole('row');
    expect(rows.map((row) => within(row).getByRole('rowheader').textContent)).toEqual([
      t.terminal.code,
      t.terminal.type,
      t.terminal.status,
      t.terminal.registration,
      t.terminal.registeredAt,
      t.terminal.plant,
      t.terminal.equipment,
      t.terminal.warehouse,
      /* POP 단말은 사용 공정 한 줄 — 고치는 곳은 [단말 수정] 창(사용자 지시 2026-12-09). */
      t.panes.grid,
    ]);
    for (const row of rows) expect(row.children).toHaveLength(2);
  });

  it('공장은 「코드 · 이름」, 창고는 「코드 이름」으로 보인다(omf-all-around#431)', async () => {
    const withWarehouse = terminal(703, 'SYN-TERM-03', {
      warehouseId: 9,
      warehouseName: '합성 창고',
    });
    renderWithProviders(
      <SessionProvider>
        <TerminalProcessMapScreen />
      </SessionProvider>,
      {
        fetch: createStubFetch([
          {
            match: (request) => path(request) === '/mdm/terminals/703',
            respond: () => jsonResponse(withWarehouse, { headers: { ETag: '"1"' } }),
          },
          {
            match: (request) => path(request) === '/mdm/plants',
            respond: () =>
              jsonResponse(
                page([{ plantId: 1, plantCode: 'SYN-PL', plantName: '합성 공장', isActive: true }]),
              ),
          },
          {
            match: (request) => path(request) === '/mdm/warehouses/9',
            respond: () =>
              jsonResponse({
                warehouse: {
                  warehouseId: 9,
                  warehouseCode: 'SYN-WH',
                  warehouseName: '합성 창고',
                  plantId: 1,
                  isActive: true,
                },
              }),
          },
          ...routes,
        ]),
        route: '/system/terminal-process-map?terminal=703',
        session: null,
        dataRouter: true,
      },
    );

    const plant = await screen.findByRole('rowheader', { name: t.terminal.plant });
    await waitFor(() => expect(plant.nextElementSibling?.textContent).toBe('SYN-PL · 합성 공장'));
    const warehouse = screen.getByRole('rowheader', { name: t.terminal.warehouse });
    await waitFor(() => expect(warehouse.nextElementSibling?.textContent).toBe('SYN-WH 합성 창고'));
  });

  it('고른 단말은 목록에서 aria-current 로 표시되고, 제목 옆 안내 문구는 없다', async () => {
    renderScreen('/system/terminal-process-map?terminal=701');

    const current = await screen.findByRole('button', { name: 'SYN-TERM-01' });
    expect(current).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'SYN-TERM-02' })).not.toHaveAttribute('aria-current');

    /* 사용 공정 구획 · 저장 줄은 단말 상세에 없다 — [단말 수정] 창으로 옮겼다(사용자 지시 2026-12-09). */
    await screen.findByRole('heading', { name: t.panes.terminal });
    expect(screen.queryByRole('heading', { name: t.panes.grid })).toBeNull();
    expect(screen.queryByRole('button', { name: t.grid.save })).toBeNull();
  });
});

describe('TerminalProcessMapScreen 조회 조건', () => {
  it('초기화는 조건이 처음 값과 다를 때만 보이고, 누르면 치던 검색어와 걸린 조건을 비운다', async () => {
    const user = userEvent.setup();
    renderScreen('/system/terminal-process-map?includeInactive=1');
    await screen.findByRole('button', { name: 'SYN-TERM-01' });
    expect(screen.getByRole('checkbox', { name: t.filters.includeInactive })).toBeChecked();

    const search = screen.getByPlaceholderText(t.filters.searchPlaceholder);
    await user.type(search, 'SYN');
    await user.click(screen.getByRole('button', { name: t.filters.clear }));

    expect(search).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: t.filters.includeInactive })).not.toBeChecked();
    expect(screen.queryByRole('button', { name: t.filters.clear })).toBeNull();
  });

  it('조건이 처음 그대로면 초기화가 없고, 검색어를 치면 나타난다', async () => {
    const user = userEvent.setup();
    renderScreen('/system/terminal-process-map');
    await screen.findByRole('button', { name: 'SYN-TERM-01' });
    expect(screen.queryByRole('button', { name: t.filters.clear })).toBeNull();

    await user.type(screen.getByPlaceholderText(t.filters.searchPlaceholder), 'SYN');
    expect(screen.getByRole('button', { name: t.filters.clear })).toBeInTheDocument();
  });

  it('위 줄 [좌우 | 상하] 에서 상하를 고르면 위아래로 쌓인다', async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByRole('button', { name: 'SYN-TERM-01' });

    const stacked = screen.getByRole('button', {
      name: messages.common.inspectionHub.layoutStack,
    });
    await user.click(stacked);

    expect(document.querySelector('.po-board-split.is-stacked')).not.toBeNull();
  });

  it('단말 추가 팝업은 닫기(X) 없이 [취소]로만 닫히고, 필수 칸이 비면 [다음] · [등록]이 잠긴다', async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByRole('button', { name: 'SYN-TERM-01' });

    await user.click(screen.getByRole('button', { name: '단말' }));
    const dialog = await screen.findByRole('dialog', { name: t.terminal.create });
    expect(within(dialog).queryByRole('button', { name: /닫기|close/i })).not.toBeInTheDocument();
    /* 아무것도 고르지 않았다 — [다음]이 잠긴다(사용자 지시 2026-12-10). */
    expect(within(dialog).getByRole('button', { name: t.wizard.next })).toBeDisabled();

    /* 단말 코드는 유형을 고르면 채워진다(사용자 결정 2026-11-24). */
    const code = within(dialog).getByRole('textbox', { name: t.terminal.code });
    expect(code).toBeDisabled();
    /* 자주 쓰지 않는 유형은 [더보기] 뒤에 있다(사용자 지시 2026-11-24). */
    expect(within(dialog).queryByRole('radio', { name: /합성 유형/ })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: t.terminal.moreTypes }));
    await user.click(within(dialog).getByRole('radio', { name: /합성 유형/ }));
    await waitFor(() => {
      expect(code).not.toHaveValue('');
    });
    /* POP 이 아니면 공정 단계를 건너뛰어 첫 단계에서 바로 [등록] — 공장이 비어 아직 잠긴다. */
    expect(within(dialog).getByRole('button', { name: t.wizard.register })).toBeDisabled();

    await user.click(within(dialog).getByRole('button', { name: t.terminal.cancel }));
    expect(screen.queryByRole('dialog', { name: t.terminal.create })).not.toBeInTheDocument();
  });
});

describe('TerminalProcessMapScreen 단말 정보 정리 (사용자 지시 2026-11-24)', () => {
  it('POP 이 아닌 단말(창고에서 쓰는 단말)은 공정별 기능 구성을 보이지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen('/system/terminal-process-map?terminal=702');
    await screen.findByRole('heading', { name: t.panes.terminal });
    expect(screen.queryByRole('rowheader', { name: t.panes.grid })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.terminal.edit }));
    const dialog = await screen.findByRole('dialog', { name: t.terminal.edit });
    expect(within(dialog).queryByRole('heading', { name: t.panes.grid })).toBeNull();
    expect(within(dialog).queryByRole('checkbox', { name: t.grid.anyProcess })).toBeNull();
  });

  it('사용 중지는 단말 정보가 아니라 [단말 수정] 창 본문에 있고, 수정 창에서 유형은 바꿀 수 없다', async () => {
    const user = userEvent.setup();
    renderScreen('/system/terminal-process-map?terminal=701');
    await screen.findByRole('heading', { name: t.panes.terminal });
    expect(
      screen.queryByRole('button', { name: t.terminal.deactivateAction }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.terminal.edit }));
    const dialog = await screen.findByRole('dialog', { name: t.terminal.edit });
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(t.terminal.type)).toHaveTextContent('POP');

    await user.click(within(dialog).getByRole('button', { name: t.terminal.deactivateAction }));
    expect(
      await screen.findByRole('dialog', { name: t.terminal.deactivateTitle }),
    ).toBeInTheDocument();
  });
});

describe('TerminalProcessMapScreen 설비를 고른 POP 은 사용 공정 필수 (omf-all-around#490)', () => {
  const withEquipment = terminal(703, 'POP-EQ-01', { equipmentId: 5, equipmentCode: 'EQ-5' });

  it('사용 공정이 없으면 [저장]이 잠기고 공정을 고르라는 안내가 보인다 — 어디서든 사용을 켜면 풀린다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SessionProvider>
        <TerminalProcessMapScreen />
      </SessionProvider>,
      {
        fetch: createStubFetch([
          {
            match: (request) => path(request) === '/mdm/terminals',
            respond: () => jsonResponse(page([withEquipment])),
          },
          {
            match: (request) => path(request) === '/mdm/terminals/703',
            respond: () => jsonResponse(withEquipment, { headers: { ETag: '"1"' } }),
          },
          ...routes,
        ]),
        route: '/system/terminal-process-map?terminal=703',
        session: null,
        dataRouter: true,
      },
    );
    await screen.findByRole('heading', { name: t.panes.terminal });
    await user.click(screen.getByRole('button', { name: t.terminal.edit }));
    const dialog = await screen.findByRole('dialog', { name: t.terminal.edit });

    expect(await within(dialog).findByText(t.grid.processRequired)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: t.terminal.save })).toBeDisabled();
    expect(
      within(dialog).getByRole('button', { name: t.terminal.save }),
    ).toHaveAccessibleDescription(t.grid.processRequired);

    await user.click(within(dialog).getByRole('checkbox', { name: t.grid.anyProcess }));
    expect(within(dialog).queryByText(t.grid.processRequired)).toBeNull();
    expect(within(dialog).getByRole('button', { name: t.terminal.save })).toBeEnabled();
  });

  it('설비가 없는 POP 은 사용 공정 없이도 저장할 수 있다', async () => {
    const user = userEvent.setup();
    renderScreen('/system/terminal-process-map?terminal=701');
    await screen.findByRole('heading', { name: t.panes.terminal });
    await user.click(screen.getByRole('button', { name: t.terminal.edit }));
    const dialog = await screen.findByRole('dialog', { name: t.terminal.edit });
    await within(dialog).findByRole('checkbox', { name: t.grid.anyProcess });
    expect(within(dialog).queryByText(t.grid.processRequired)).toBeNull();
    expect(within(dialog).getByRole('button', { name: t.terminal.save })).toBeEnabled();
  });
});

describe('TerminalProcessMapScreen 단말 추가 단계 (사용자 결정 2026-11-24)', () => {
  const created = terminal(801, 'POP-001', { terminalTypeCode: 'POP' });
  const issuedToken = {
    token: 'header.payload.signature',
    issuedAt: '2026-11-24T04:00:00Z',
    expiresAt: null,
  };

  const renderWizard = (extra: StubRoute[] = []) => {
    const calls: string[] = [];
    const puts: { body: unknown; ifMatch: string | null }[] = [];
    const view = renderWithProviders(
      <SessionProvider>
        <TerminalProcessMapScreen />
      </SessionProvider>,
      {
        fetch: createStubFetch([
          ...extra,
          {
            match: (request) => request.method === 'POST' && path(request) === '/mdm/terminals',
            respond: () => {
              calls.push('create');
              return jsonResponse(created, { status: 201, headers: { ETag: '"1"' } });
            },
          },
          {
            match: (request) => request.method === 'PUT' && path(request).endsWith('/processes'),
            respond: async (request) => {
              calls.push('processes');
              puts.push({ body: await request.json(), ifMatch: request.headers.get('If-Match') });
              return jsonResponse(page([]), { headers: { ETag: '"2"' } });
            },
          },
          {
            match: (request) => path(request).endsWith(':issue-token'),
            respond: () => {
              calls.push('token');
              return jsonResponse(issuedToken, { status: 201 });
            },
          },
          {
            match: (request) => path(request) === '/mdm/code-values',
            respond: (request) => {
              const group = new URL(request.url).searchParams.get('codeGroupCode') ?? '';
              const values =
                group === 'TERMINAL_TYPE'
                  ? [
                      { code: 'POP', codeName: 'POP' },
                      { code: 'MOBILE', codeName: 'PDA' },
                    ]
                  : [];
              return jsonResponse(
                page(
                  values.map((value, index) => ({
                    ...value,
                    codeValueId: index + 1,
                    displayOrder: index + 1,
                    isActive: true,
                  })),
                ),
              );
            },
          },
          {
            match: (request) => path(request) === '/mdm/plants',
            respond: () =>
              jsonResponse(
                page([{ plantId: 1, plantCode: 'G1', plantName: '합성 1공장', isActive: true }]),
              ),
          },
          {
            match: (request) => path(request) === '/mdm/processes',
            respond: () =>
              jsonResponse(
                page([
                  { processId: 31, processCode: 'SYN-P', processName: '합성 사출', isActive: true },
                ]),
              ),
          },
          ...routes,
        ]),
        route: '/system/terminal-process-map',
        session: null,
        /* 기능 구성 나가기 확인(LeaveGuard · #358)은 데이터 라우터가 있어야 선다. */
        dataRouter: true,
      },
    );
    return { calls, puts, router: view.router };
  };

  const fillInfo = async (user: ReturnType<typeof userEvent.setup>, type: RegExp) => {
    await screen.findByRole('button', { name: 'SYN-TERM-01' });
    await user.click(screen.getByRole('button', { name: '단말' }));
    const dialog = await screen.findByRole('dialog', { name: t.terminal.create });
    await user.click(within(dialog).getByRole('radio', { name: type }));
    await user.click(within(dialog).getByRole('combobox', { name: t.terminal.plant }));
    await user.click(await screen.findByRole('option', { name: 'G1 · 합성 1공장' }));
    await waitFor(() => {
      expect(within(dialog).getByRole('textbox', { name: t.terminal.code })).not.toHaveValue('');
    });
    return dialog;
  };

  it('POP — 단말 정보 → 공정 기능 → [등록]이 만들기 · 구성 저장 · 토큰 발급을 잇고 기기 연결에 QR 을 보인다', async () => {
    const user = userEvent.setup();
    const { calls, puts } = renderWizard();
    const dialog = await fillInfo(user, /^POP/);

    await user.click(within(dialog).getByRole('button', { name: t.wizard.next }));
    expect(within(dialog).getByText(t.wizard.stepProcesses).closest('li')).toHaveAttribute(
      'aria-current',
      'step',
    );

    await user.click(within(dialog).getByRole('button', { name: t.grid.add }));
    const picker = await screen.findByRole('dialog', { name: t.grid.add });
    await user.click(within(picker).getByRole('checkbox', { name: 'SYN-P · 합성 사출' }));
    await user.click(within(picker).getByRole('button', { name: t.grid.add }));
    await user.click(within(dialog).getByRole('button', { name: t.wizard.register }));

    expect(await within(dialog).findByText(t.wizard.registered('POP-001'))).toBeInTheDocument();
    expect(calls).toEqual(['create', 'processes', 'token']);
    /* 구성 저장은 새 단말의 구성 조회가 준 잠금 토큰을 싣는다. */
    expect(puts[0]?.ifMatch).toBe('"1"');
    expect(puts[0]?.body).toMatchObject({ items: [{ processId: 31, canStartWork: true }] });

    await user.click(within(dialog).getByRole('button', { name: t.wizard.done }));
    expect(screen.queryByRole('dialog', { name: t.terminal.create })).not.toBeInTheDocument();
  });

  it('창고에서 쓰는 단말(PDA)은 공정 단계를 건너뛴다 — 첫 단계 [등록]이 만들기 · 토큰 발급만 한다', async () => {
    const user = userEvent.setup();
    const { calls } = renderWizard();
    const dialog = await fillInfo(user, /^PDA/);

    expect(within(dialog).getByText(t.wizard.popOnly)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: t.wizard.next })).not.toBeInTheDocument();
    /* 필수 칸(단말 코드)을 비우면 [등록]이 잠기고, 채우면 풀린다(사용자 지시 2026-12-10). */
    const register = within(dialog).getByRole('button', { name: t.wizard.register });
    expect(register).toBeEnabled();
    const code = within(dialog).getByRole('textbox', { name: t.terminal.code });
    await user.clear(code);
    expect(register).toBeDisabled();
    await user.type(code, 'POP-001');
    await user.click(register);

    expect(await within(dialog).findByText(t.wizard.registered('POP-001'))).toBeInTheDocument();
    expect(calls).toEqual(['create', 'token']);
  });

  /* 목록은 코드 순이다 — 새 단말이 다른 쪽에 있으면 그 쪽으로 옮기고 그 줄이 보이게 스크롤한다(omf-all-around#438). */
  it('[완료]로 닫으면 새 단말이 있는 쪽으로 옮겨 그 줄을 보이게 스크롤한다', async () => {
    const scrolled: Element[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    /* 앞에 단말 25대 — 20건씩이면 새 단말(26번째)은 2쪽이다. */
    const before = Array.from({ length: 25 }, (_, index) =>
      terminal(900 + index, `AAA-${String(index).padStart(2, '0')}`),
    );
    const listOf = (request: Request) => {
      const query = new URL(request.url).searchParams;
      const all = [...before, created];
      const size = Number(query.get('size') ?? 20);
      const at = Number(query.get('page') ?? 1);
      return jsonResponse({
        items: all.slice((at - 1) * size, at * size),
        page: { page: at, size, total: all.length },
      });
    };
    try {
      const user = userEvent.setup();
      const { router } = renderWizard([
        {
          match: (request) => request.method === 'GET' && path(request) === '/mdm/terminals',
          respond: listOf,
        },
        {
          match: (request) => request.method === 'GET' && path(request) === '/mdm/terminals/801',
          respond: () => jsonResponse(created, { headers: { ETag: '"1"' } }),
        },
      ]);
      await screen.findByRole('button', { name: 'AAA-00' });
      await user.click(screen.getByRole('button', { name: '단말' }));
      const dialog = await screen.findByRole('dialog', { name: t.terminal.create });
      await user.click(within(dialog).getByRole('radio', { name: /^PDA/ }));
      await user.click(within(dialog).getByRole('combobox', { name: t.terminal.plant }));
      await user.click(await screen.findByRole('option', { name: 'G1 · 합성 1공장' }));
      await waitFor(() => {
        expect(within(dialog).getByRole('textbox', { name: t.terminal.code })).not.toHaveValue('');
      });
      await user.click(within(dialog).getByRole('button', { name: t.wizard.register }));
      await within(dialog).findByText(t.wizard.registered('POP-001'));
      await user.click(within(dialog).getByRole('button', { name: t.wizard.done }));

      const row = await screen.findByRole('button', { name: 'POP-001' });
      expect(row).toHaveAttribute('aria-current', 'true');
      const params = new URLSearchParams(router?.state.location.search);
      expect(params.get('page')).toBe('2');
      expect(params.get('terminal')).toBe('801');
      await waitFor(() => {
        expect(scrolled).toContain(row);
      });
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});

describe('TerminalProcessMapScreen 사용 공정 저장 (omf-all-around#402 1단계)', () => {
  const processRow = (processId: number, processName: string) => ({
    terminalProcessId: processId + 1000,
    terminalId: 701,
    processId,
    processName,
  });
  const renderWith = (
    rows: unknown[],
    put?: StubRoute['respond'],
    terminalOverrides: Record<string, unknown> = {},
  ) => {
    const puts: unknown[] = [];
    const terminalPuts: unknown[] = [];
    const extra: StubRoute[] = [
      {
        match: (request) =>
          request.method === 'PUT' && path(request) === '/mdm/terminals/701/processes',
        respond: async (request) => {
          puts.push(await request.clone().json());
          return put === undefined ? jsonResponse(page(rows)) : put(request);
        },
      },
      {
        match: (request) => path(request) === '/mdm/terminals/701/processes',
        respond: () => jsonResponse(page(rows), { headers: { ETag: '"1"' } }),
      },
      {
        match: (request) => request.method === 'PUT' && path(request) === '/mdm/terminals/701',
        respond: async (request) => {
          const body = (await request.clone().json()) as Record<string, unknown>;
          terminalPuts.push(body);
          return jsonResponse(
            { ...unregistered, ...terminalOverrides, ...body },
            { headers: { ETag: '"2"' } },
          );
        },
      },
      {
        match: (request) => path(request) === '/mdm/terminals/701',
        respond: () =>
          jsonResponse({ ...unregistered, ...terminalOverrides }, { headers: { ETag: '"1"' } }),
      },
    ];
    const view = renderWithProviders(
      <SessionProvider>
        <TerminalProcessMapScreen />
      </SessionProvider>,
      {
        fetch: createStubFetch([...extra, ...routes]),
        route: '/system/terminal-process-map?terminal=701',
        session: null,
        dataRouter: true,
      },
    );
    return { puts, terminalPuts, user: userEvent.setup(), router: view.router };
  };
  const removeButton = (processName: string) =>
    screen.getByRole('button', { name: `${processName} ${t.grid.remove}` });
  /** [단말 수정] 창을 열고 사용 공정 표(또는 안내)가 그려질 때까지 기다린다. */
  const openEdit = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: t.terminal.edit }));
    const dialog = await screen.findByRole('dialog', { name: t.terminal.edit });
    await within(dialog).findByRole('heading', { name: t.panes.grid });
    return dialog;
  };
  const processesCell = () =>
    screen.getByRole('rowheader', { name: t.panes.grid }).nextElementSibling;

  it('단말 정보 표에 사용 공정 이름이 보이고, 수정 창에는 공정과 [제외]만 있다(기능 칸 없음)', async () => {
    const { user } = renderWith([processRow(11, '합성 사출'), processRow(12, '합성 조립')]);

    await screen.findByRole('rowheader', { name: t.panes.grid });
    await waitFor(() => expect(processesCell()).toHaveTextContent('합성 사출, 합성 조립'));

    const dialog = await openEdit(user);
    expect(within(dialog).getByText('합성 사출')).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('checkbox', { name: `합성 사출 ${t.flags.canStartWork}` }),
    ).toBeNull();
    expect(within(dialog).getByText(t.grid.allFunctionsNote)).toBeInTheDocument();
    /* 창 폭은 좌우 가장자리 손잡이로 바꾼다(IQC 결과 입력 창과 같은 손잡이). */
    expect(within(dialog).getAllByRole('separator', { name: t.terminal.widthGrip })).toHaveLength(
      2,
    );
    expect(within(dialog).getByRole('checkbox', { name: t.grid.anyProcess })).not.toBeChecked();
  });

  it('수정 창에서 「어디서든 사용 가능한 단말」을 켜고 [저장]하면 단말 수정으로 isAnyProcess=true 를 보낸다', async () => {
    const { user, terminalPuts, puts } = renderWith([processRow(11, '합성 사출')]);

    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole('checkbox', { name: t.grid.anyProcess }));
    /* 켜면 공정 표는 감추고 안내만. 누르는 것만으로는 보내지 않는다. */
    expect(within(dialog).queryByText('합성 사출')).toBeNull();
    expect(within(dialog).getByText(t.grid.anyProcessNote)).toBeInTheDocument();
    expect(terminalPuts).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: t.terminal.save }));
    await waitFor(() => expect(terminalPuts).toHaveLength(1));
    expect(terminalPuts[0]).toMatchObject({
      plantId: 1,
      terminalTypeCode: 'POP',
      isAnyProcess: true,
    });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: t.terminal.edit })).not.toBeInTheDocument(),
    );
    expect(puts).toHaveLength(0);
  });

  it('공정 이름이 겹쳐도 가를 수 있게 단말 정보 표 · 수정 창에 「코드 · 이름」으로 보인다', async () => {
    routes.unshift({
      match: (request) => path(request) === '/mdm/processes',
      respond: () =>
        jsonResponse(
          page([
            { processId: 11, processCode: 'P11', processName: '합성 사출', isActive: true },
            { processId: 12, processCode: 'P12', processName: '합성 사출', isActive: true },
          ]),
        ),
    });
    try {
      const { user } = renderWith([processRow(11, '합성 사출'), processRow(12, '합성 사출')]);

      await screen.findByRole('rowheader', { name: t.panes.grid });
      await waitFor(() =>
        expect(processesCell()).toHaveTextContent('P11 · 합성 사출, P12 · 합성 사출'),
      );

      const dialog = await openEdit(user);
      expect(within(dialog).getByText('P11 · 합성 사출')).toBeInTheDocument();
      expect(removeButton('P12 · 합성 사출')).toBeInTheDocument();
    } finally {
      routes.shift();
    }
  });

  it('어디서든 사용 가능한 단말은 정보 표에 「전체 공정」, 수정 창은 공정 표 · 공정 추가를 감춘다', async () => {
    const { user } = renderWith([processRow(11, '합성 사출')], undefined, { isAnyProcess: true });

    await screen.findByRole('rowheader', { name: t.panes.grid });
    await waitFor(() => expect(processesCell()).toHaveTextContent(t.terminal.allProcesses));

    const dialog = await openEdit(user);
    expect(within(dialog).getByRole('checkbox', { name: t.grid.anyProcess })).toBeChecked();
    expect(within(dialog).getByText(t.grid.anyProcessNote)).toBeInTheDocument();
    expect(within(dialog).queryByText('합성 사출')).toBeNull();
    expect(within(dialog).queryByRole('button', { name: t.grid.add })).toBeNull();
  });

  it('어디서든 사용을 끄고 공정을 고쳐 저장하면 단말 정보를 먼저, 공정을 다음에 보낸다', async () => {
    const { user, terminalPuts, puts } = renderWith(
      [processRow(11, '합성 사출'), processRow(12, '합성 조립')],
      undefined,
      { isAnyProcess: true },
    );

    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole('checkbox', { name: t.grid.anyProcess }));
    await user.click(
      await within(dialog).findByRole('button', { name: `합성 조립 ${t.grid.remove}` }),
    );
    await user.click(within(dialog).getByRole('button', { name: t.terminal.save }));

    await waitFor(() => expect(puts).toHaveLength(1));
    expect(terminalPuts).toHaveLength(1);
    expect(terminalPuts[0]).toMatchObject({ isAnyProcess: false });
    expect(puts[0]).toMatchObject({ items: [{ processId: 11 }] });
    expect((puts[0] as { items: unknown[] }).items).toHaveLength(1);
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: t.terminal.edit })).not.toBeInTheDocument(),
    );
  });

  it('공정 추가 창에서 여러 공정을 한 번에 고르고, 공정만 고쳤으면 공정만 저장한다', async () => {
    const processes = [
      {
        processId: 11,
        processCode: 'P11',
        processName: '합성 사출',
        processTypeCode: 'X',
        isActive: true,
      },
      {
        processId: 12,
        processCode: 'P12',
        processName: '합성 조립',
        processTypeCode: 'X',
        isActive: true,
      },
      {
        processId: 13,
        processCode: 'P13',
        processName: '합성 도장',
        processTypeCode: 'X',
        isActive: true,
      },
    ];
    routes.unshift({
      match: (request) => path(request) === '/mdm/processes',
      respond: () => jsonResponse(page(processes)),
    });
    try {
      const { user, puts, terminalPuts } = renderWith([processRow(11, '합성 사출')]);
      const dialog = await openEdit(user);

      await user.click(within(dialog).getByRole('button', { name: t.grid.add }));
      const picker = await screen.findByRole('dialog', { name: t.grid.add });
      /* 이미 표에 있는 공정은 고를 거리에 없다. */
      expect(within(picker).queryByRole('checkbox', { name: /합성 사출/ })).toBeNull();
      /* 공정코드 · 공정명은 칸을 나눈다(사용자 지시 2026-12-09). */
      expect(
        within(picker)
          .getAllByRole('columnheader')
          .map((cell) => cell.textContent),
      ).toEqual(['', t.grid.processCode, t.grid.processName]);
      const p12 = within(picker).getByRole('checkbox', { name: 'P12 · 합성 조립' }).closest('tr');
      expect([...(p12?.children ?? [])].slice(1).map((cell) => cell.textContent)).toEqual([
        'P12',
        '합성 조립',
      ]);
      expect(within(picker).getByRole('button', { name: t.grid.add })).toBeDisabled();
      await user.click(within(picker).getByRole('checkbox', { name: t.grid.pickAll }));
      expect(within(picker).getByText(t.grid.pickedCount(2))).toBeInTheDocument();
      await user.click(within(picker).getByRole('button', { name: t.grid.add }));

      expect(screen.queryByRole('dialog', { name: t.grid.add })).toBeNull();
      expect(within(dialog).getByText(/합성 조립/)).toBeInTheDocument();
      expect(within(dialog).getByText(/합성 도장/)).toBeInTheDocument();

      await user.click(within(dialog).getByRole('button', { name: t.terminal.save }));
      await waitFor(() => expect(puts).toHaveLength(1));
      expect(puts[0]).toMatchObject({
        items: [{ processId: 11 }, { processId: 12 }, { processId: 13 }],
      });
      expect(terminalPuts).toHaveLength(0);
    } finally {
      routes.shift();
    }
  });

  const rejectSecondRow = () =>
    renderWith(
      [processRow(11, '합성 사출'), processRow(12, '합성 조립'), processRow(13, '합성 도장')],
      () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'items[1]',
                code: 'INVALID',
                message: '합성 서버 문구 — 공정 거절',
              },
            ],
          },
          { status: 400 },
        ),
    );
  const SERVER_MESSAGE = '합성 서버 문구 — 공정 거절';
  const saveAndReject = async () => {
    const rendered = rejectSecondRow();
    const dialog = await openEdit(rendered.user);
    await rendered.user.click(removeButton('합성 도장'));
    await rendered.user.click(within(dialog).getByRole('button', { name: t.terminal.save }));
    await waitFor(() => expect(rendered.puts).toHaveLength(1));
    await within(dialog).findByText(SERVER_MESSAGE);
    return { ...rendered, dialog };
  };

  it('서버가 줄을 짚어 거절하면 창을 닫지 않고 그 줄에 서버 문구를 붙인다', async () => {
    const { dialog } = await saveAndReject();

    const row = within(dialog).getByText(SERVER_MESSAGE).closest('tr');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('합성 조립')).toBeInTheDocument();
    /* 줄에 붙인 문구는 띠에 다시 내지 않는다. */
    expect(screen.getAllByText(SERVER_MESSAGE)).toHaveLength(1);
  });

  it('[취소]하면 고친 구성과 서버가 짚은 문구를 버리고, 다시 열면 저장된 구성이다', async () => {
    const { user, dialog, puts } = await saveAndReject();

    await user.click(within(dialog).getByRole('button', { name: t.terminal.cancel }));
    expect(screen.queryByRole('dialog', { name: t.terminal.edit })).not.toBeInTheDocument();

    const reopened = await openEdit(user);
    expect(within(reopened).queryByText(SERVER_MESSAGE)).not.toBeInTheDocument();
    expect(within(reopened).getByText('합성 도장')).toBeInTheDocument();
    expect(puts).toHaveLength(1);
  });

  /* 목록 접기(#350) — 접힌 탭에 건수, 펼치면 고른 단말이 그대로. */
  it('목록을 접으면 「목록 N건」 탭이 서고, 펼쳐도 고른 단말이 그대로다(#350)', async () => {
    const keys = [
      'omf-mes:terminal-process-map:split:collapsed',
      'omf-mes:terminal-process-map:split-orientation',
    ];
    keys.forEach((key) => window.localStorage.removeItem(key));
    const { user } = renderWith([processRow(11, '합성 사출'), processRow(12, '합성 조립')]);
    await screen.findByRole('heading', { name: t.panes.terminal });
    const split = document.querySelector('.users-roles-split');

    await user.click(
      screen.getAllByRole('button', { name: messages.common.inspectionHub.listCollapse })[0]!,
    );
    expect(split).toHaveAttribute('data-left-collapsed', 'true');
    const tab = split!.querySelector<HTMLElement>('.po-board-list-tab');
    expect(tab).toHaveTextContent('목록2건');

    await user.click(tab!);
    expect(split).not.toHaveAttribute('data-left-collapsed');
    expect(screen.getByRole('button', { name: 'SYN-TERM-01' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    keys.forEach((key) => window.localStorage.removeItem(key));
  });
});
