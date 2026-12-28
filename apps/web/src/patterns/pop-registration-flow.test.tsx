import { act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  PopRegistrationProvider,
  usePopRegistration,
  type PopRegistration,
} from './pop-registration';
import { popWorkWarehouse } from './pop-work-warehouse';
import { forgetTerminalToken } from './pop-terminal-token';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
} from '../test/api-harness';

const tokenFor = (sub: number): string =>
  `header.${btoa(JSON.stringify({ sub, kind: 'terminal' })).replace(/=+$/, '')}.signature`;

const TOKEN_A = tokenFor(1001);

interface TerminalRow {
  terminalId: number;
  plantId: number;
  warehouseId?: number;
  warehouseIds?: number[];
}

const stubFor = (
  rows: TerminalRow[],
  confirm?: (request: Request) => Response | Promise<Response>,
) =>
  createStubFetch([
    {
      match: (request) =>
        request.method === 'POST' &&
        /\/mdm\/terminals\/\d+:confirm-registration(\?|$)/.test(request.url),
      respond: (request) => {
        if (confirm !== undefined) return confirm(request);
        const terminalId = Number(
          /\/mdm\/terminals\/(\d+):confirm-registration/.exec(request.url)?.[1],
        );
        return jsonResponse({
          terminalId,
          tokenVersion: 1,
          registrationStatusCode: 'REGISTERED',
          registrationConfirmedAt: '2026-09-14T00:00:00.000Z',
        });
      },
    },
    {
      match: (request) => /\/mdm\/terminals\/\d+\/processes(\?|$)/.test(request.url),
      respond: () => jsonResponse({ items: [{ processId: 1001, processName: '사출' }] }),
    },
    {
      match: (request) => /\/mdm\/terminals\/\d+(\?|$)/.test(request.url),
      respond: (request) => {
        const id = Number(/\/mdm\/terminals\/(\d+)/.exec(request.url)?.[1]);
        const row = rows.find((candidate) => candidate.terminalId === id);

        return row === undefined
          ? jsonResponse({ message: '없다' }, { status: 401 })
          : jsonResponse({
              terminalId: row.terminalId,
              terminalCode: `POP-${String(row.terminalId)}`,
              terminalTypeCode: 'POP',
              plantId: row.plantId,
              isActive: true,
              warehouseId: row.warehouseId ?? null,
              warehouses: (row.warehouseIds ?? []).map((warehouseId) => ({
                warehouseId,
                warehouseCode: `WH${String(warehouseId)}`,
                warehouseName: `창고 ${String(warehouseId)}`,
                warehouseTypeCode: 'MATERIAL',
              })),
            });
      },
    },
  ]);

const openRegistration = (
  rows: TerminalRow[],
  fetch: StubFetch = stubFor(rows),
): {
  current: PopRegistration;
  queryClient: ReturnType<typeof renderWithProviders>['queryClient'];
} => {
  const box = { current: null as PopRegistration | null };

  const Probe = () => {
    box.current = usePopRegistration();

    return null;
  };

  const { queryClient } = renderWithProviders(
    <PopRegistrationProvider>
      <Probe />
    </PopRegistrationProvider>,
    { fetch, session: null },
  );

  return Object.assign(box as { current: PopRegistration }, { queryClient });
};

const register = async (registration: { current: PopRegistration }, token: string) => {
  await act(async () => {
    await registration.current.verify(token);
  });
  await act(async () => {
    await registration.current.apply();
  });
  await waitFor(() => expect(registration.current.phase).toBe('ready'));
};

afterEach(() => {
  popWorkWarehouse.rememberDefault(null);
  delete (globalThis as { pop?: unknown }).pop;
  forgetTerminalToken();
});

describe('POP 단말 등록 — 상태 전이', () => {
  it.each([
    ['여러 곳이면 기본 창고를', [31, 32], 32],
    ['한 곳이면 아무것도', [32], null],
  ])('지정된 창고가 %s 새 작업에 남긴다', async (_name, warehouseIds, expected) => {
    (globalThis as { pop?: unknown }).pop = {
      deviceToken: { get: async () => undefined, set: async () => undefined },
      outbox: { size: async () => 0 },
    };
    const registration = openRegistration([
      { terminalId: 1021, plantId: 1001, warehouseId: 32, warehouseIds },
    ]);
    await register(registration, tokenFor(1021));

    expect(popWorkWarehouse.forNewWork()).toBe(expected);
  });

  it('토큰을 저장한 뒤 현재 단말 등록을 확인하고 공정을 조회한다', async () => {
    const order: string[] = [];
    (globalThis as { pop?: unknown }).pop = {
      deviceToken: {
        get: async () => undefined,
        set: async () => {
          order.push('stored');
        },
      },
      outbox: { size: async () => 0 },
    };
    const fetch = stubFor([{ terminalId: 1001, plantId: 10 }], async (request) => {
      order.push('confirmed');
      expect(request.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
      expect(await request.json()).toEqual({});
      return jsonResponse({
        terminalId: 1001,
        tokenVersion: 1,
        registrationStatusCode: 'REGISTERED',
        registrationConfirmedAt: '2026-09-14T00:00:00.000Z',
      });
    });
    const registration = openRegistration([{ terminalId: 1001, plantId: 10 }], fetch);

    await register(registration, TOKEN_A);
    expect(order).toEqual(['stored', 'confirmed']);
  });
});
