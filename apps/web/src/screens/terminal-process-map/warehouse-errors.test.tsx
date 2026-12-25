import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { TerminalProcessMapScreen } from './screen';

const t = messages.terminalProcessMap;
const path = (request: Request): string => new URL(request.url).pathname;
const page = (items: unknown[]) => ({ items, page: { page: 1, size: 50, total: items.length } });
const REASON = '없거나 사용 중지된 창고입니다.';
const RAW = 'A01 합성 자재창고';
const SUPPLY = 'B01 합성 부자재창고';

const warehouse = (warehouseId: number, warehouseCode: string, warehouseName: string) => ({
  warehouseId,
  warehouseCode,
  warehouseName,
  warehouseTypeCode: 'RAW',
  plantId: 1,
  isActive: true,
});
const warehouses = [warehouse(31, 'A01', '합성 자재창고'), warehouse(32, 'B01', '합성 부자재창고')];

const terminal = {
  terminalId: 701,
  terminalCode: 'SYN-TERM-01',
  plantId: 1,
  terminalTypeCode: 'POP',
  statusCode: 'RUNNING',
  registrationStatusCode: 'UNREGISTERED',
  isActive: true,
  isAnyProcess: false,
  versionNo: 1,
  warehouseId: 31,
  warehouseName: '합성 자재창고',
  warehouses,
};

const refuse = (index: number) =>
  jsonResponse(
    {
      errors: [
        {
          scope: 'field',
          field: `warehouseIds.${String(index)}`,
          code: 'INVALID',
          message: REASON,
        },
      ],
    },
    { status: 400 },
  );

const mount = (route: string) => {
  const saved: Record<string, unknown>[] = [];
  const refuseSecond: StubRoute['respond'] = async (request) => {
    saved.push((await request.clone().json()) as Record<string, unknown>);
    return refuse(1);
  };
  const lists: Record<string, unknown[]> = {
    '/mdm/plants': [{ plantId: 1, plantCode: 'G1', plantName: '합성 1공장', isActive: true }],
    '/mdm/warehouses': warehouses,
    '/mdm/code-values': [
      { codeValueId: 1, code: 'POP', codeName: 'POP', displayOrder: 1, isActive: true },
    ],
  };

  renderWithProviders(
    <SessionProvider>
      <TerminalProcessMapScreen />
    </SessionProvider>,
    {
      fetch: createStubFetch([
        {
          match: (request) => ['POST', 'PUT'].includes(request.method),
          respond: refuseSecond,
        },
        {
          match: (request) => path(request) === '/mdm/terminals/701',
          respond: () => jsonResponse(terminal, { headers: { ETag: '"1"' } }),
        },
        {
          match: (request) => path(request) === '/mdm/terminals',
          respond: () => jsonResponse(page([terminal])),
        },
        {
          match: () => true,
          respond: (request) =>
            jsonResponse(page(lists[path(request)] ?? []), { headers: { ETag: '"1"' } }),
        },
      ]),
      route,
      session: null,
      dataRouter: true,
    },
  );

  return { saved, user: userEvent.setup() };
};

const warehouseBox = (dialog: HTMLElement) =>
  within(dialog).getByRole('combobox', { name: new RegExp(`^${t.terminal.warehouse}`) });

describe('단말 창고 오류', () => {
  it('거절된 창고의 이름을 창고 칸 옆에 표시하고, 다른 창고를 뺀 뒤에도 그 이름을 유지한다', async () => {
    const { saved, user } = mount('/system/terminal-process-map?terminal=701');
    await user.click(await screen.findByRole('button', { name: t.terminal.edit }));
    const dialog = await screen.findByRole('dialog', { name: t.terminal.edit });
    await user.click(
      within(dialog).getByRole('radio', { name: `${t.terminal.warehouseMain} ${SUPPLY}` }),
    );
    await user.click(within(dialog).getByRole('button', { name: t.terminal.save }));

    expect(await within(dialog).findByText(`${SUPPLY}: ${REASON}`)).toBeInTheDocument();
    expect(saved[0]).toMatchObject({ warehouseId: 32, warehouseIds: [31, 32] });
    expect(warehouseBox(dialog)).toHaveAccessibleDescription(`${SUPPLY}: ${REASON}`);
    expect(within(dialog).queryByText(REASON)).toBeNull();

    await user.click(
      within(dialog).getByRole('button', { name: `${RAW} ${t.terminal.warehouseRemove}` }),
    );
    expect(within(dialog).getByText(`${SUPPLY}: ${REASON}`)).toBeInTheDocument();
  });

  it('단말을 추가하다 창고가 거절되면 단말 정보 단계로 돌아가 그 창고를 알린다', async () => {
    const { saved, user } = mount('/system/terminal-process-map');
    await screen.findByRole('button', { name: 'SYN-TERM-01' });
    await user.click(screen.getByRole('button', { name: '단말' }));
    const dialog = await screen.findByRole('dialog', { name: t.terminal.create });
    await user.click(within(dialog).getByRole('radio', { name: /^POP/ }));
    await user.click(within(dialog).getByRole('combobox', { name: t.terminal.plant }));
    await user.click(await screen.findByRole('option', { name: 'G1 · 합성 1공장' }));
    for (const name of [RAW, SUPPLY]) {
      await user.click(warehouseBox(dialog));
      await user.click(await screen.findByRole('option', { name }));
    }
    await waitFor(() => {
      expect(within(dialog).getByRole('textbox', { name: t.terminal.code })).not.toHaveValue('');
    });
    await user.click(within(dialog).getByRole('button', { name: t.wizard.next }));
    await user.click(within(dialog).getByRole('button', { name: t.wizard.register }));

    expect(await within(dialog).findByText(`${SUPPLY}: ${REASON}`)).toBeInTheDocument();
    expect(saved[0]).toMatchObject({ warehouseIds: [31, 32] });
    expect(within(dialog).getByText(t.wizard.stepInfo).closest('li')).toHaveAttribute(
      'aria-current',
      'step',
    );
  });
});
