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
import { FLAG_KEYS } from './flags';
import { TerminalProcessMapScreen } from './screen';
import { SessionProvider } from '../../patterns/session';

const t = messages.terminalProcessMap;
const path = (request: Request): string => new URL(request.url).pathname;
const page = (items: unknown[]) => ({ items, page: { page: 1, size: 50, total: items.length } });

const terminal = (id: number, code: string, overrides: Record<string, unknown> = {}) => ({
  terminalId: id,
  terminalCode: code,
  plantId: 1,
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
  it('목록은 단말 유형을 공통코드 이름으로, 사용 상태를 운영 상태 자리에 보인다', async () => {
    renderScreen();
    const table = await screen.findByRole('table');
    await within(table).findAllByText('합성 유형');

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
    expect(firstRow.children[2]?.textContent).toBe(t.list.yes);
    expect(firstRow.children[3]?.textContent).toBe(t.list.no);
    expect(within(table).queryByText('SYN-TYPE')).not.toBeInTheDocument();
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
});

describe('TerminalProcessMapScreen 사용 공정 저장 (omf-all-around#402 1단계)', () => {
  const processRow = (
    processId: number,
    processName: string,
    flags: Partial<Record<(typeof FLAG_KEYS)[number], boolean>> = {},
  ) => ({
    terminalProcessId: processId + 1000,
    terminalId: 701,
    processId,
    processName,
    ...Object.fromEntries(FLAG_KEYS.map((key) => [key, true])),
    ...flags,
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
  const openEdit = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: t.terminal.edit }));
    const dialog = await screen.findByRole('dialog', { name: t.terminal.edit });
    await within(dialog).findByRole('heading', { name: t.panes.grid });
    return dialog;
  };
  const processesCell = () =>
    screen.getByRole('rowheader', { name: t.panes.grid }).nextElementSibling;

  it('공정 줄에서 「시작·투입」을 고르고 [저장]하면 그 줄은 작업 시작 · 자재 투입 · 투입 취소만 켜서 보낸다', async () => {
    const { user, puts } = renderWith([processRow(11, '합성 사출'), processRow(12, '합성 조립')]);

    const dialog = await openEdit(user);
    await user.click(
      within(dialog).getByRole('combobox', { name: t.grid.functionsOf('합성 조립') }),
    );
    await user.click(await screen.findByRole('option', { name: t.grid.bundles.front }));
    await user.click(within(dialog).getByRole('button', { name: t.terminal.save }));

    await waitFor(() => expect(puts).toHaveLength(1));
    const items = (puts[0] as { items: Record<string, unknown>[] }).items;
    expect(items.find((item) => item.processId === 11)).toMatchObject(
      Object.fromEntries(FLAG_KEYS.map((key) => [key, true])),
    );
    expect(
      FLAG_KEYS.filter((key) => items.find((item) => item.processId === 12)?.[key] === true),
    ).toEqual(['canStartWork', 'canInputMaterial', 'canCancelInput']);
  });

  it('저장된 기능이 묶음과 다르면 「직접 고르기」로 아홉 칸을 펴 보이고, 칸을 바꿔 저장한다', async () => {
    const { user, puts } = renderWith([
      processRow(12, '합성 조립', { canInputMaterial: false, canReturnMaterial: false }),
    ]);

    const dialog = await openEdit(user);
    expect(
      within(dialog).getByRole('combobox', { name: t.grid.functionsOf('합성 조립') }),
    ).toHaveTextContent(t.grid.bundles.custom);
    expect(
      within(dialog).getByRole('checkbox', { name: t.flags.canInputMaterial }),
    ).not.toBeChecked();
    await user.click(within(dialog).getByRole('checkbox', { name: t.flags.canReturnMaterial }));
    await user.click(within(dialog).getByRole('button', { name: t.terminal.save }));

    await waitFor(() => expect(puts).toHaveLength(1));
    expect((puts[0] as { items: Record<string, unknown>[] }).items[0]).toMatchObject({
      processId: 12,
      canInputMaterial: false,
      canReturnMaterial: true,
      canStartWork: true,
    });
  });

  it('수정 창에서 「어디서든 사용 가능한 단말」을 켜고 [저장]하면 단말 수정으로 isAnyProcess=true 를 보낸다', async () => {
    const { user, terminalPuts, puts } = renderWith([processRow(11, '합성 사출')]);

    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole('checkbox', { name: t.grid.anyProcess }));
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
      expect(within(picker).queryByRole('checkbox', { name: /합성 사출/ })).toBeNull();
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

  it('[취소]하면 고친 구성과 서버가 짚은 문구를 버리고, 다시 열면 저장된 구성이다', async () => {
    const { user, dialog, puts } = await saveAndReject();

    await user.click(within(dialog).getByRole('button', { name: t.terminal.cancel }));
    expect(screen.queryByRole('dialog', { name: t.terminal.edit })).not.toBeInTheDocument();

    const reopened = await openEdit(user);
    expect(within(reopened).queryByText(SERVER_MESSAGE)).not.toBeInTheDocument();
    expect(within(reopened).getByText('합성 도장')).toBeInTheDocument();
    expect(puts).toHaveLength(1);
  });
});
