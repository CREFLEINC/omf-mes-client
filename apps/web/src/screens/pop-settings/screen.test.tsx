import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { setPrinterTerminal, terminalPrinterName } from '../../patterns/pop-printer-choice';
import type { PopWarehouse } from '../../patterns/pop-terminal-warehouse';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { PrinterTab } from './printer-tab';
import { ServerSettings, pressServerKey } from './server-settings';
import { TerminalSettings, selectableWarehouses } from './terminal-tab';

const t = messages.popChrome.settingsScreen;

const IDENTITY: PopIdentity = {
  terminalId: 101,
  processes: [],
  equipment: null,
  workerNo: null,
  plantId: 1,
  warehouseId: 21,
};

const warehouse = (
  fields: Pick<PopWarehouse, 'warehouseId' | 'warehouseCode' | 'warehouseName' | 'isExternal'>,
): PopWarehouse => ({
  plantId: 1,
  businessUnitId: 1,
  warehouseTypeCode: 'MATERIAL',
  isDefect: false,
  isActive: true,
  replenishSourceWarehouseId: null,
  locationPrefix: '',
  ...fields,
});

const WAREHOUSES: PopWarehouse[] = [
  warehouse({
    warehouseId: 22,
    warehouseCode: 'SYN-WH22',
    warehouseName: '부자재 창고',
    isExternal: false,
  }),
  warehouse({
    warehouseId: 21,
    warehouseCode: 'SYN-WH21',
    warehouseName: '원자재 창고',
    isExternal: false,
  }),
  warehouse({
    warehouseId: 31,
    warehouseCode: 'SYN-OUT1',
    warehouseName: '외주처',
    isExternal: true,
  }),
];

const carrier = globalThis as { pop?: unknown };

afterEach(() => {
  delete carrier.pop;
  localStorage.clear();
  setPrinterTerminal(null);
});

const withIdentity = (identity: Partial<PopIdentity>, ui: ReactNode) => (
  <PopIdentityProvider value={{ ...IDENTITY, ...identity }}>{ui}</PopIdentityProvider>
);

describe('설정 › 단말 › 서버 연결', () => {
  const installShell = (overrides: Record<string, unknown> = {}) => {
    const shell = {
      read: vi.fn().mockResolvedValue({
        target: 'http://10.9.8.7:3110',
        source: 'build',
        buildTarget: 'http://10.9.8.7:3110',
        editable: true,
      }),
      test: vi.fn().mockResolvedValue({ ok: true, status: 200, elapsedMs: 12, reason: null }),
      save: vi.fn().mockResolvedValue(undefined),
      ...overrides,
    };
    carrier.pop = { serverTarget: shell };
    return shell;
  };

  it('지금 주소를 IP · 포트 칸으로 나눠 채우고 연결 상태를 보인다', async () => {
    const shell = installShell();
    renderWithProviders(withIdentity({}, <ServerSettings />));

    expect(await screen.findByLabelText(t.server.ip)).toHaveValue('10.9.8.7');
    expect(screen.getByLabelText(t.server.port)).toHaveValue('3110');
    expect(await screen.findByText(t.server.connected)).toBeInTheDocument();
    expect(shell.test).toHaveBeenCalledWith('http://10.9.8.7:3110');
  });

  it('⛔ 시험을 통과한 그 주소만 저장한다 — 확인 창을 거쳐 셸에 보낸다', async () => {
    const user = userEvent.setup();
    const shell = installShell();
    renderWithProviders(withIdentity({}, <ServerSettings />));

    const ip = await screen.findByLabelText(t.server.ip);
    await user.clear(ip);
    await user.type(ip, '10.9.8.20');
    const save = screen.getByRole('button', { name: t.server.save });
    expect(save).toBeDisabled();

    await user.click(screen.getByRole('button', { name: t.server.test }));
    expect(await screen.findByText(t.server.testOk)).toBeInTheDocument();
    expect(shell.test).toHaveBeenLastCalledWith('http://10.9.8.20:3110');
    expect(save).toBeEnabled();

    await user.click(save);
    const dialog = screen.getByRole('dialog', { name: t.server.confirmTitle });
    await user.click(within(dialog).getByRole('button', { name: t.server.confirm }));
    await waitFor(() => {
      expect(shell.save).toHaveBeenCalledWith('http://10.9.8.20:3110');
    });
  });

  it('시험한 뒤 칸을 고치면 다시 시험해야 한다', async () => {
    const user = userEvent.setup();
    installShell();
    renderWithProviders(withIdentity({}, <ServerSettings />));

    const ip = await screen.findByLabelText(t.server.ip);
    await user.clear(ip);
    await user.type(ip, '10.9.8.20');
    await user.click(screen.getByRole('button', { name: t.server.test }));
    await screen.findByText(t.server.testOk);

    await user.type(ip, '1');
    expect(screen.getByRole('button', { name: t.server.save })).toBeDisabled();
  });

  it('시험이 실패하면 사유를 보이고 저장하지 못한다', async () => {
    const user = userEvent.setup();
    const shell = installShell();
    renderWithProviders(withIdentity({}, <ServerSettings />));
    const ip = await screen.findByLabelText(t.server.ip);
    shell.test.mockResolvedValue({
      ok: false,
      status: null,
      elapsedMs: 5000,
      reason: 'ECONNREFUSED',
    });

    await user.clear(ip);
    await user.type(ip, '10.9.8.21');
    await user.click(screen.getByRole('button', { name: t.server.test }));

    expect(await screen.findByText(t.server.testFailed('ECONNREFUSED'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.server.save })).toBeDisabled();
  });

  it('⛔ IP 가 아니거나 포트가 범위를 벗어나면 시험도 하지 않는다', async () => {
    const user = userEvent.setup();
    installShell();
    renderWithProviders(withIdentity({}, <ServerSettings />));

    const ip = await screen.findByLabelText(t.server.ip);
    await user.clear(ip);
    await user.type(ip, '10.9.8.300');
    expect(screen.getByText(t.server.invalidIp)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.server.test })).toBeDisabled();

    await user.clear(ip);
    await user.type(ip, '10.9.8.7');
    const port = screen.getByLabelText(t.server.port);
    await user.clear(port);
    await user.type(port, '70000');
    expect(screen.getByText(t.server.invalidPort)).toBeInTheDocument();
  });

  it('⛔ 사번을 넣은 뒤에는 바꾸지 못한다', async () => {
    installShell();
    renderWithProviders(withIdentity({ workerNo: '3391' }, <ServerSettings />));

    expect(await screen.findByLabelText(t.server.ip)).toBeDisabled();
    expect(screen.getByText(t.lockedHint)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.server.test })).toBeDisabled();
  });

  it('바꾼 주소로 켜져 있으면 [설치 파일 주소로 되돌리기]가 서고 null 을 보낸다', async () => {
    const user = userEvent.setup();
    const shell = installShell({
      read: vi.fn().mockResolvedValue({
        target: 'http://10.9.8.20:3110',
        source: 'saved',
        buildTarget: 'http://10.9.8.7:3110',
        editable: true,
      }),
    });
    renderWithProviders(withIdentity({}, <ServerSettings />));

    await user.click(await screen.findByRole('button', { name: t.server.reset }));
    expect(shell.save).toHaveBeenCalledWith(null);
  });

  it('셸 통로가 없거나 중계가 꺼진 설치본이면 바꿀 수 없다고만 말한다', async () => {
    renderWithProviders(withIdentity({}, <ServerSettings />));
    expect(screen.getByText(t.server.unavailable)).toBeInTheDocument();
  });

  it('키패드 — IP 칸은 점을 받고 포트 칸은 받지 않는다 · 자리 수를 막는다', () => {
    expect(pressServerKey('host', '10', '.')).toBe('10.');
    expect(pressServerKey('port', '31', '.')).toBe('31');
    expect(pressServerKey('port', '31100', '1')).toBe('31100');
    expect(pressServerKey('host', '10.9.', 'back')).toBe('10.9');
  });
});

describe('설정 › 단말', () => {
  const fetch = () =>
    createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/mdm/warehouses',
        respond: () => jsonResponse({ items: WAREHOUSES, page: { page: 1, size: 50, total: 3 } }),
      },
    ]);

  it('사내 창고만 코드 순으로 고르게 하고, 지금 소속 창고를 표시한다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      withIdentity(
        {},
        <TerminalSettings terminalCode="SYN-POP-9" terminalTypeCode="POP" onReRegister={vi.fn()} />,
      ),
      { fetch: fetch() },
    );

    const select = await screen.findByRole('combobox', { name: t.terminal.warehouseTitle });
    await waitFor(() => expect(select).toHaveTextContent('원자재 창고 (SYN-WH21)'));
    expect(screen.getByText(t.terminal.current('원자재 창고 (SYN-WH21)'))).toBeInTheDocument();
    await user.click(select);
    const list = await screen.findByRole('listbox');
    const names = within(list)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(names).toEqual([t.terminal.unset, '원자재 창고 (SYN-WH21)', '부자재 창고 (SYN-WH22)']);
    expect(within(list).getByRole('option', { name: '원자재 창고 (SYN-WH21)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('SYN-POP-9')).toBeInTheDocument();
  });

  it('표시 언어를 고르면 기억해 두고 화면을 다시 연다 — 사번이 있어도 고를 수 있다', async () => {
    const user = userEvent.setup();
    const reload = vi.fn();
    window.localStorage.removeItem('omf-mes.shell.locale');
    renderWithProviders(
      withIdentity(
        { workerNo: '900001' },
        <TerminalSettings
          terminalCode="SYN-POP-9"
          terminalTypeCode="POP"
          onReRegister={vi.fn()}
          reload={reload}
        />,
      ),
      { fetch: fetch() },
    );

    const choice = screen.getByRole('tablist', { name: '언어' });
    expect(within(choice).getByRole('tab', { name: '한국어' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await user.click(within(choice).getByRole('tab', { name: '한국어' }));
    expect(reload).not.toHaveBeenCalled();

    await user.click(within(choice).getByRole('tab', { name: 'Tiếng Việt' }));
    expect(window.localStorage.getItem('omf-mes.shell.locale')).toBe('vi');
    expect(reload).toHaveBeenCalledTimes(1);
    window.localStorage.removeItem('omf-mes.shell.locale');
  });

  it('지금 소속이 외부 창고면 그것도 남긴다 — 무엇이 골라져 있는지 보여야 한다', () => {
    expect(
      selectableWarehouses(WAREHOUSES, 31).map((warehouse) => warehouse.warehouseCode),
    ).toEqual(['SYN-OUT1', 'SYN-WH21', 'SYN-WH22']);
  });

  it('사번을 넣기 전에는 [단말 재등록]이 눌리고, 넣은 뒤에는 창고와 재등록이 잠긴다', async () => {
    const user = userEvent.setup();
    const onReRegister = vi.fn();
    const { unmount } = renderWithProviders(
      withIdentity(
        {},
        <TerminalSettings
          terminalCode="SYN-POP-9"
          terminalTypeCode="POP"
          onReRegister={onReRegister}
        />,
      ),
      { fetch: fetch() },
    );
    await user.click(
      screen.getByRole('button', { name: messages.workerAssignment.registration.reRegister }),
    );
    expect(onReRegister).toHaveBeenCalledOnce();
    unmount();

    renderWithProviders(
      withIdentity(
        { workerNo: '3391' },
        <TerminalSettings terminalCode="SYN-POP-9" terminalTypeCode="POP" onReRegister={vi.fn()} />,
      ),
      { fetch: fetch() },
    );
    expect(await screen.findByRole('combobox', { name: t.terminal.warehouseTitle })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: messages.workerAssignment.registration.reRegister }),
    ).toBeDisabled();
    expect(screen.getByText(t.lockedHint)).toBeInTheDocument();
  });
});

describe('설정 › 단말 › 프로그램 종료', () => {
  it('확인 창을 거친다 — [취소]는 닫기만, [종료]는 POP 앱이면 앱 종료, 아니면 창 닫기', async () => {
    const user = userEvent.setup();
    const exit = messages.popChrome.exit;
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    renderWithProviders(
      withIdentity(
        {},
        <TerminalSettings terminalCode="SYN-POP-9" terminalTypeCode="POP" onReRegister={vi.fn()} />,
      ),
      { fetch: createStubFetch([]) },
    );
    const openExit = async () => {
      await user.click(screen.getByRole('button', { name: t.exit }));
    };

    await openExit();
    const dialog = screen.getByRole('dialog', { name: exit.title });
    expect(within(dialog).getByText(exit.body)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(close).not.toHaveBeenCalled();

    await openExit();
    await user.click(
      within(screen.getByRole('dialog', { name: exit.title })).getByRole('button', {
        name: exit.confirm,
      }),
    );
    expect(close).toHaveBeenCalledTimes(1);

    const quit = vi.fn(() => Promise.resolve());
    carrier.pop = { app: { quit } };
    try {
      await openExit();
      await user.click(
        within(screen.getByRole('dialog', { name: exit.title })).getByRole('button', {
          name: exit.confirm,
        }),
      );
      expect(quit).toHaveBeenCalledTimes(1);
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      close.mockRestore();
    }
  });
});

describe('설정 › 프린터', () => {
  it('줄을 누르면 이 단말의 프린터로 기억한다 — 모든 발행 화면이 따른다', async () => {
    const user = userEvent.setup();
    setPrinterTerminal('SYN-POP-9');
    renderWithProviders(withIdentity({}, <PrinterTab />), {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === '/app/printers',
          respond: () =>
            jsonResponse({
              items: [
                {
                  printerName: 'SYN-PRN-A',
                  displayName: '합성 프린터 A',
                  status: 'READY',
                  isDefault: true,
                },
                {
                  printerName: 'SYN-PRN-B',
                  displayName: '합성 프린터 B',
                  status: 'OFFLINE',
                  isDefault: false,
                },
              ],
            }),
        },
      ]),
    });

    const list = await screen.findByRole('listbox', { name: t.printer.title });
    expect(within(list).getByRole('option', { name: /합성 프린터 A/u })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await user.click(within(list).getByRole('option', { name: /합성 프린터 B/u }));
    expect(terminalPrinterName()).toBe('SYN-PRN-B');
    expect(within(list).getByRole('option', { name: /합성 프린터 B/u })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      within(within(list).getByRole('option', { name: /합성 프린터 B/u })).getByText(
        messages.popChrome.printerPicker.defaultMark,
      ),
    ).toBeInTheDocument();
    expect(
      within(within(list).getByRole('option', { name: /합성 프린터 A/u })).queryByText(
        messages.popChrome.printerPicker.defaultMark,
      ),
    ).toBeNull();
  });
});
