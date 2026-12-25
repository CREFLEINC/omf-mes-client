import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { setPrinterTerminal } from '../../patterns/pop-printer-choice';
import type { PopWarehouse } from '../../patterns/pop-terminal-warehouse';
import { popViewMode } from '../../patterns/pop-view-mode';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { ServerSettings } from './server-settings';
import { TerminalSettings } from './terminal-tab';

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
});

describe('설정 › 단말', () => {
  const fetch = () =>
    createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/mdm/warehouses',
        respond: () => jsonResponse({ items: WAREHOUSES, page: { page: 1, size: 50, total: 3 } }),
      },
    ]);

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

  it('보기 방식을 바꾸면 이 단말에 기억한다', async () => {
    const user = userEvent.setup();
    window.localStorage.removeItem('omf-mes.pop.view-mode');
    renderWithProviders(
      withIdentity(
        {},
        <TerminalSettings terminalCode="SYN-POP-9" terminalTypeCode="POP" onReRegister={vi.fn()} />,
      ),
      { fetch: fetch() },
    );

    const choice = within(screen.getByRole('tablist', { name: t.terminal.viewMode }));
    expect(choice.getByRole('tab', { name: t.terminal.viewModes.pc })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.click(choice.getByRole('tab', { name: t.terminal.viewModes.pop }));
    expect(choice.getByRole('tab', { name: t.terminal.viewModes.pop })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(popViewMode(21)).toBe('pop');
    window.localStorage.removeItem('omf-mes.pop.view-mode');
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
