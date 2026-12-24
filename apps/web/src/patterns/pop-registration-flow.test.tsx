import { act, waitFor } from '@testing-library/react';
import { useNavigate } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import {
  PopRegistrationProvider,
  usePopRegistration,
  useRefreshPopTerminalOnScreenEntry,
  type PopRegistration,
} from './pop-registration';
import { forgetTerminalToken } from './pop-terminal-token';
import { popAccessKeys } from './pop-access';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
} from '../test/api-harness';

const tokenFor = (sub: number): string =>
  `header.${btoa(JSON.stringify({ sub, kind: 'terminal' })).replace(/=+$/, '')}.signature`;

const TOKEN_A = tokenFor(1001);
const TOKEN_B = tokenFor(2002);

interface TerminalRow {
  terminalId: number;
  plantId: number;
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
            });
      },
    },
  ]);

const putShell = (pendingCount: number): void => {
  (globalThis as { pop?: unknown }).pop = {
    deviceToken: { get: async () => undefined, set: async () => undefined },
    outbox: { size: async () => pendingCount },
  };
};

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
  delete (globalThis as { pop?: unknown }).pop;
  forgetTerminalToken();
});

describe('POP 단말 등록 — 상태 전이', () => {
  it('붙여넣기 → 검증 → 적용 → 준비까지 가면 업무로 넘어간다', async () => {
    putShell(0);
    const registration = openRegistration([{ terminalId: 1001, plantId: 10 }]);

    await act(async () => {
      await registration.current.verify(TOKEN_A);
    });

    expect(registration.current.phase).toBe('verified');
    expect(registration.current.terminal?.terminalCode).toBe('POP-1001');
    expect(registration.current.verifiedProcessNames).toHaveLength(1);

    await act(async () => {
      await registration.current.apply();
    });

    await waitFor(() => expect(registration.current.phase).toBe('ready'));
    expect(registration.current.processes).toHaveLength(1);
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

  it('등록 확인 실패는 업무로 넘기지 않고 보관 코드를 유지하며 재시도한다', async () => {
    let confirmations = 0;
    let processReads = 0;
    const fetch = stubFor([{ terminalId: 1001, plantId: 10 }], () => {
      confirmations += 1;
      return confirmations === 1
        ? jsonResponse(
            { errors: [{ scope: 'screen', code: 'UNAVAILABLE', message: '점검 중' }] },
            { status: 503 },
          )
        : jsonResponse({
            terminalId: 1001,
            tokenVersion: 1,
            registrationStatusCode: 'REGISTERED',
            registrationConfirmedAt: '2026-09-14T00:00:00.000Z',
          });
    });
    const observed: StubFetch = async (request) => {
      if (/\/mdm\/terminals\/\d+\/processes(\?|$)/.test(request.url)) processReads += 1;
      return fetch(request);
    };
    putShell(0);
    const registration = openRegistration([{ terminalId: 1001, plantId: 10 }], observed);

    await act(async () => {
      await registration.current.verify(TOKEN_A);
    });
    expect(processReads).toBe(1);
    await act(async () => {
      await registration.current.apply();
    });
    expect(registration.current.phase).toBe('prepare-failed');
    expect(processReads).toBe(1);

    await act(async () => {
      await registration.current.retryPrepare();
    });
    expect(registration.current.phase).toBe('ready');
    expect(confirmations).toBe(2);
    expect(processReads).toBe(2);
  });

  it('기존 보관 토큰은 켤 때 재발급·재입력 없이 등록 확인과 준비를 마친다', async () => {
    let confirmations = 0;
    putShell(0);
    const registration = openRegistration(
      [{ terminalId: 1001, plantId: 10 }],
      stubFor([{ terminalId: 1001, plantId: 10 }], () => {
        confirmations += 1;
        return jsonResponse({
          terminalId: 1001,
          tokenVersion: 1,
          registrationStatusCode: 'REGISTERED',
          registrationConfirmedAt: '2026-09-14T00:00:00.000Z',
        });
      }),
    );

    await act(async () => {
      await registration.current.verify(TOKEN_A, 'stored');
    });
    expect(registration.current.phase).toBe('ready');
    expect(confirmations).toBe(1);
  });

  it('같은 단말의 새 토큰을 적용하면 예전 화면 정책 캐시를 버린다', async () => {
    putShell(0);
    const registration = openRegistration([{ terminalId: 1001, plantId: 10 }]);
    const key = popAccessKeys.terminal(1001);
    registration.queryClient.setQueryData(key, { codes: ['P-01-01'] });

    await register(registration, TOKEN_A);
    expect(registration.queryClient.getQueryData(key)).toBeUndefined();
  });

  it('⛔ 다른 단말로 바꾸는데 미전송이 남아 있으면 적용을 막는다', async () => {
    putShell(3);
    const registration = openRegistration([
      { terminalId: 1001, plantId: 10 },
      { terminalId: 2002, plantId: 10 },
    ]);

    await register(registration, TOKEN_A);

    await act(() => {
      registration.current.restart();
    });
    await act(async () => {
      await registration.current.verify(TOKEN_B);
    });
    await act(async () => {
      await registration.current.apply();
    });

    expect(registration.current.failure).toBe('queue-blocked');
    expect(registration.current.pendingCount).toBe(3);
    expect(registration.current.phase).not.toBe('ready');
  });

  it('같은 단말 재등록은 미전송이 남아 있어도 막지 않는다 — 큐는 새 토큰으로 그대로 간다', async () => {
    putShell(3);
    const registration = openRegistration([{ terminalId: 1001, plantId: 10 }]);

    await register(registration, TOKEN_A);

    await act(() => {
      registration.current.restart();
    });
    await register(registration, TOKEN_A);

    expect(registration.current.failure).toBeNull();
  });

  it('없는 단말·폐기된 세대는 재발급 안내로 떨어진다', async () => {
    putShell(0);
    const registration = openRegistration([{ terminalId: 1001, plantId: 10 }]);

    await act(async () => {
      await registration.current.verify(TOKEN_B);
    });

    expect(registration.current.failure).toBe('rejected');
    expect(registration.current.phase).toBe('unregistered');
  });

  it('보관된 토큰이 걸러지면 그 판정이 사람이 넣은 값의 것이 아님을 밝힌다', async () => {
    putShell(0);
    const registration = openRegistration([{ terminalId: 1001, plantId: 10 }]);

    await act(async () => {
      await registration.current.verify(TOKEN_B, 'stored');
    });

    expect(registration.current.failure).toBe('rejected');
    expect(registration.current.failureSource).toBe('stored');
  });

  it('사람이 붙여넣은 값의 판정은 보관 토큰 이야기로 새지 않는다', async () => {
    putShell(0);
    const registration = openRegistration([{ terminalId: 1001, plantId: 10 }]);

    await act(async () => {
      await registration.current.verify(TOKEN_B);
    });

    expect(registration.current.failureSource).toBe('entered');
  });

  it('서버가 보관 토큰을 거절하면 그 자리에서 버린다', async () => {
    putShell(0);
    const written: string[] = [];
    (globalThis as { pop?: unknown }).pop = {
      deviceToken: {
        get: async () => TOKEN_B,
        set: async (value: string) => {
          written.push(value);
        },
      },
      outbox: { size: async () => 0 },
    };

    const registration = openRegistration([{ terminalId: 1001, plantId: 10 }]);

    await act(async () => {
      await registration.current.verify(TOKEN_B, 'stored');
    });

    expect(written).toEqual(['']);
  });

  it('사람이 넣은 값이 거절돼도 보관 토큰은 그대로 둔다', async () => {
    const written: string[] = [];
    (globalThis as { pop?: unknown }).pop = {
      deviceToken: {
        get: async () => TOKEN_A,
        set: async (value: string) => {
          written.push(value);
        },
      },
      outbox: { size: async () => 0 },
    };

    const registration = openRegistration([{ terminalId: 1001, plantId: 10 }]);

    await act(async () => {
      await registration.current.verify(TOKEN_B);
    });

    expect(registration.current.failure).toBe('rejected');
    expect(written).toEqual([]);
  });

  it('서버가 잠깐 앓는 동안에는 보관 토큰을 버리지 않는다', async () => {
    const written: string[] = [];
    (globalThis as { pop?: unknown }).pop = {
      deviceToken: {
        get: async () => TOKEN_A,
        set: async (value: string) => {
          written.push(value);
        },
      },
      outbox: { size: async () => 0 },
    };

    const box = { current: null as PopRegistration | null };
    const Probe = () => {
      box.current = usePopRegistration();

      return null;
    };

    renderWithProviders(
      <PopRegistrationProvider>
        <Probe />
      </PopRegistrationProvider>,
      {
        fetch: createStubFetch([
          {
            match: (request) => /\/mdm\/terminals\/\d+(\?|$)/.test(request.url),
            respond: () =>
              jsonResponse(
                { errors: [{ scope: 'screen', code: 'UNAVAILABLE', message: '점검 중' }] },
                { status: 503 },
              ),
          },
        ]),
        session: null,
      },
    );

    const registration = box as { current: PopRegistration };

    await act(async () => {
      await registration.current.verify(TOKEN_A, 'stored');
    });

    expect(registration.current.failure).toBe('unreachable');
    expect(written).toEqual([]);
  });

  it('서버에 닿지 못했으면 보관 토큰을 버리지 않는다', async () => {
    const written: string[] = [];
    (globalThis as { pop?: unknown }).pop = {
      deviceToken: {
        get: async () => TOKEN_A,
        set: async (value: string) => {
          written.push(value);
        },
      },
      outbox: { size: async () => 0 },
    };

    const box = { current: null as PopRegistration | null };
    const Probe = () => {
      box.current = usePopRegistration();

      return null;
    };

    renderWithProviders(
      <PopRegistrationProvider>
        <Probe />
      </PopRegistrationProvider>,
      {
        fetch: () => Promise.reject(new TypeError('Failed to fetch')),
        session: null,
      },
    );

    const registration = box as { current: PopRegistration };

    await act(async () => {
      await registration.current.verify(TOKEN_A, 'stored');
    });

    expect(registration.current.failure).toBe('unreachable');
    expect(written).toEqual([]);
  });

  it('토큰 모양이 아니면 서버에 묻지 않는다 — 붙여넣기 실수를 등록 시도로 만들지 않는다', async () => {
    putShell(0);
    const registration = openRegistration([{ terminalId: 1001, plantId: 10 }]);

    await act(async () => {
      await registration.current.verify('붙여넣기-실수');
    });

    expect(registration.current.failure).toBe('malformed');
  });

  it('응답이 아예 없으면 토큰을 의심하지 않는다 — 연결 실패는 거절이 아니다', async () => {
    putShell(0);
    const box = { current: null as PopRegistration | null };

    const Probe = () => {
      box.current = usePopRegistration();

      return null;
    };

    renderWithProviders(
      <PopRegistrationProvider>
        <Probe />
      </PopRegistrationProvider>,
      { fetch: () => Promise.reject(new TypeError('Failed to fetch')), session: null },
    );

    const registration = box as { current: PopRegistration };

    await act(async () => {
      await registration.current.verify(TOKEN_A);
    });

    expect(registration.current.failure).toBe('unreachable');
  });

  it('다른 단말을 가리키면 거절이 아니라 「남의 토큰」이다', async () => {
    putShell(0);
    const box = { current: null as PopRegistration | null };

    const Probe = () => {
      box.current = usePopRegistration();

      return null;
    };

    renderWithProviders(
      <PopRegistrationProvider>
        <Probe />
      </PopRegistrationProvider>,
      {
        fetch: createStubFetch([
          {
            match: (request) => /\/mdm\/terminals\/\d+(\?|$)/.test(request.url),
            respond: () =>
              jsonResponse(
                { errors: [{ scope: 'screen', code: 'FORBIDDEN', message: '남의 단말' }] },
                { status: 403 },
              ),
          },
        ]),
        session: null,
      },
    );

    const registration = box as { current: PopRegistration };

    await act(async () => {
      await registration.current.verify(TOKEN_A);
    });

    expect(registration.current.failure).toBe('foreign');
  });
});

describe('POP 단말 등록 — 화면 진입 시 다시 받기', () => {
  const liveServer = () => {
    const server = {
      processIds: [] as number[],
      equipmentId: null as number | null,
      down: false,
      processCalls: 0,
      hold: null as Promise<void> | null,
    };
    const fetch = createStubFetch([
      {
        match: (request) =>
          request.method === 'POST' &&
          /\/mdm\/terminals\/\d+:confirm-registration(\?|$)/.test(request.url),
        respond: () =>
          jsonResponse({
            terminalId: 1001,
            tokenVersion: 1,
            registrationStatusCode: 'REGISTERED',
            registrationConfirmedAt: '2026-09-14T00:00:00.000Z',
          }),
      },
      {
        match: (request) => /\/mdm\/terminals\/\d+\/processes(\?|$)/.test(request.url),
        respond: async () => {
          server.processCalls += 1;
          if (server.down) throw new TypeError('Failed to fetch');

          const items = server.processIds.map((processId) => ({ processId, canStartWork: true }));
          const hold = server.hold;
          if (hold !== null) await hold;

          return jsonResponse({ items });
        },
      },
      {
        match: (request) => /\/mdm\/terminals\/\d+(\?|$)/.test(request.url),
        respond: () => {
          if (server.down) throw new TypeError('Failed to fetch');

          return jsonResponse({
            terminalId: 1001,
            terminalCode: 'POP-1001',
            terminalTypeCode: 'POP',
            plantId: 10,
            isActive: true,
            equipmentId: server.equipmentId,
          });
        },
      },
    ]);

    return { server, fetch };
  };

  const open = (fetch: ReturnType<typeof liveServer>['fetch'], withNav = false) => {
    const box = {
      current: null as PopRegistration | null,
      go: null as ((to: string) => void) | null,
    };

    const Probe = () => {
      box.current = usePopRegistration();

      return null;
    };

    const Nav = () => {
      useRefreshPopTerminalOnScreenEntry();
      const navigate = useNavigate();
      box.go = (to) => void navigate(to);

      return null;
    };

    renderWithProviders(
      <PopRegistrationProvider>
        <Probe />
        {withNav ? <Nav /> : null}
      </PopRegistrationProvider>,
      { fetch, session: null },
    );

    return box as { current: PopRegistration; go: ((to: string) => void) | null };
  };

  it('다시 받으면 관리웹에서 새로 매핑한 공정·설비가 신원에 들어온다', async () => {
    putShell(0);
    const { server, fetch } = liveServer();
    const registration = open(fetch);

    await register(registration, TOKEN_A);
    expect(registration.current.processes).toEqual([]);

    server.processIds = [7];
    server.equipmentId = 55;

    await act(async () => {
      await registration.current.refresh();
    });

    expect(registration.current.processes?.map((row) => row.processId)).toEqual([7]);
    expect(registration.current.terminal?.equipmentId).toBe(55);
  });

  it('⛔ 다시 받지 못하면 알고 있던 값을 그대로 쓰고 등록을 무르지 않는다', async () => {
    putShell(0);
    const { server, fetch } = liveServer();
    server.processIds = [7];
    const registration = open(fetch);

    await register(registration, TOKEN_A);

    server.processIds = [];
    server.down = true;

    await act(async () => {
      await registration.current.refresh();
    });

    expect(registration.current.phase).toBe('ready');
    expect(registration.current.processes?.map((row) => row.processId)).toEqual([7]);
  });

  it('⛔ 늦게 도착한 앞 요청의 답이 뒤 요청의 답을 덮지 않는다', async () => {
    putShell(0);
    const { server, fetch } = liveServer();
    server.processIds = [1];
    const registration = open(fetch);

    await register(registration, TOKEN_A);

    let release: () => void = () => undefined;
    server.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = registration.current.refresh();
    });

    server.hold = null;
    server.processIds = [9];
    await act(async () => {
      await registration.current.refresh();
    });
    expect(registration.current.processes?.map((row) => row.processId)).toEqual([9]);

    await act(async () => {
      release();
      await first;
    });

    expect(registration.current.processes?.map((row) => row.processId)).toEqual([9]);
  });

  it('화면 주소가 바뀌면 다시 받는다', async () => {
    putShell(0);
    const { server, fetch } = liveServer();
    const registration = open(fetch, true);

    await register(registration, TOKEN_A);
    const before = server.processCalls;

    server.processIds = [7];

    await act(async () => {
      registration.go?.('/pop/work-start');
    });

    await waitFor(() =>
      expect(registration.current.processes?.map((row) => row.processId)).toEqual([7]),
    );
    expect(server.processCalls).toBeGreaterThan(before);
  });
});
