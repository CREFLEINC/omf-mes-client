import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { OA_PLANT_GROUP } from '../../patterns/oa-access';
import { SessionProvider } from '../../patterns/session';
import { TerminalProcessMapScreen } from './screen';

const t = messages.terminalProcessMap;
const path = (request: Request): string => new URL(request.url).pathname;
const page = (items: unknown[]) => ({ items, page: { page: 1, size: 50, total: items.length } });

const PLANTS = [
  { plantId: 1, plantCode: 'PL11', plantName: '부품', businessUnitId: 1, isActive: true },
  { plantId: 2, plantCode: 'PL13', plantName: 'OA', businessUnitId: 1, isActive: true },
];

const terminal = (id: number, code: string, plantId: number) => ({
  terminalId: id,
  terminalCode: code,
  plantId,
  terminalTypeCode: 'MOBILE',
  statusCode: 'RUNNING',
  registrationStatusCode: 'UNREGISTERED',
  isActive: true,
  versionNo: 1,
});

const renderScreen = (mode: 'oa' | 'parts') => {
  globalThis.localStorage.setItem(
    `omf-mes.shell.plant-mode.${String(SYNTHETIC_SESSION.userId)}`,
    mode,
  );
  const listPlants: (string | null)[] = [];
  const created: unknown[] = [];
  renderWithProviders(
    <SessionProvider>
      <TerminalProcessMapScreen />
    </SessionProvider>,
    {
      fetch: createStubFetch([
        {
          match: (request) => request.method === 'POST' && path(request) === '/mdm/terminals',
          respond: async (request) => {
            created.push(await request.json());
            return jsonResponse(terminal(900, 'PDA-001', 2), {
              status: 201,
              headers: { ETag: '"1"' },
            });
          },
        },
        {
          match: (request) => path(request) === '/mdm/terminals',
          respond: (request) => {
            const url = new URL(request.url);
            if (url.searchParams.get('q') !== null) return jsonResponse(page([]));
            const plantId = url.searchParams.get('plantId');
            listPlants.push(plantId);
            return jsonResponse(
              page(
                [terminal(1, 'PDA-PARTS', 1), terminal(2, 'PDA-OA', 2)].filter(
                  (row) => plantId === null || String(row.plantId) === plantId,
                ),
              ),
            );
          },
        },
        {
          match: (request) => path(request).endsWith(':issue-token'),
          respond: () =>
            jsonResponse(
              {
                terminalId: 900,
                token: 'a.b.c',
                issuedAt: '2026-12-15T00:00:00Z',
                expiresAt: null,
              },
              { status: 201 },
            ),
        },
        {
          match: (request) => path(request) === '/mdm/code-values',
          respond: (request) => {
            const group = new URL(request.url).searchParams.get('codeGroupCode') ?? '';
            const values =
              group === OA_PLANT_GROUP
                ? [{ code: 'PL13', codeName: 'PL13' }]
                : group === 'TERMINAL_TYPE'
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
          respond: () => jsonResponse(page(PLANTS)),
        },
        {
          match: (request) =>
            ['/mdm/equipments', '/mdm/processes', '/mdm/warehouses'].includes(path(request)),
          respond: () => jsonResponse(page([])),
        },
      ]),
      route: '/system/terminal-process-map',
      session: { ...SYNTHETIC_SESSION, scopes: [] },
      dataRouter: true,
    },
  );
  return { listPlants, created };
};

describe('단말 관리는 위 줄 사업부의 단말만', () => {
  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it('OA 사업부면 OA 공장 단말만 조회하고, 사업부가 정해지기 전에는 목록을 부르지 않는다', async () => {
    const { listPlants } = renderScreen('oa');

    expect(await screen.findByRole('button', { name: 'PDA-OA' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'PDA-PARTS' })).not.toBeInTheDocument();
    expect(listPlants).toEqual(['2']);
  });

  it('부품 사업부면 부품 공장 단말만 보인다', async () => {
    renderScreen('parts');

    expect(await screen.findByRole('button', { name: 'PDA-PARTS' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'PDA-OA' })).not.toBeInTheDocument();
  });

  it('단말 추가에는 공장 칸이 없고, 등록하면 지금 사업부 공장으로 만든다', async () => {
    const user = userEvent.setup();
    const { created } = renderScreen('oa');
    await screen.findByRole('button', { name: 'PDA-OA' });

    await user.click(screen.getByRole('button', { name: '단말' }));
    const dialog = await screen.findByRole('dialog', { name: t.terminal.create });
    expect(within(dialog).queryByRole('combobox', { name: t.terminal.plant })).toBeNull();

    await user.click(within(dialog).getByRole('radio', { name: /^PDA/ }));
    await waitFor(() => {
      expect(within(dialog).getByRole('textbox', { name: t.terminal.code })).not.toHaveValue('');
    });
    await user.click(within(dialog).getByRole('button', { name: t.wizard.register }));

    await within(dialog).findByText(t.wizard.registered('PDA-001'));
    expect(created[0]).toMatchObject({ plantId: 2, terminalTypeCode: 'MOBILE' });
  });
});
