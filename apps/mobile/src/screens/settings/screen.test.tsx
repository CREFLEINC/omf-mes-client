import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OUTBOX_KEY, OUTBOX_REJECTED_KEY } from '../../patterns/outbox';
import { forgetPlant } from '../../patterns/plant';
import { createStubFetch, renderWithProviders, type StubRoute } from '../../test/api-harness';
import { WorkerSignInScreen } from '../device-registration/sign-in';
import { UnregisterDevice } from '../device-registration/unregister';
import { SettingsScreen } from './screen';

const store = vi.hoisted(() => new Map<string, string>());

const token = vi.hoisted(() => ({ cleared: 0, refuse: false, value: 't' as string | null }));

const steps = vi.hoisted(() => [] as string[]);

const refuse = vi.hoisted(() => ({ key: null as string | null, removeKey: null as string | null }));

vi.mock('../../patterns/device-token', () => ({
  readDeviceToken: () => Promise.resolve(token.value),
  writeDeviceToken: () => Promise.resolve(),
  currentDeviceToken: () => token.value,
  clearDeviceToken: () => {
    if (token.refuse) {
      return Promise.reject(new Error('보안 저장소가 거절했습니다'));
    }

    token.cleared += 1;
    token.value = null;
    steps.push('토큰 지움');
    return Promise.resolve();
  },
}));

const reads = vi.hoisted(() => ({ gate: null as Promise<void> | null }));

vi.mock('../../patterns/local-store', () => ({
  readLocal: async (key: string) => {
    if (reads.gate !== null && key === 'outbox') {
      await reads.gate;
    }

    return store.get(key) ?? null;
  },
  writeLocal: (key: string, value: string) => {
    if (key === refuse.key) {
      return Promise.reject(new Error('보관소가 거절했습니다'));
    }

    if (key === 'outbox' && value === '[]') {
      steps.push('큐 버림');
    }

    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    if (key === refuse.removeKey) {
      return Promise.reject(new Error('보관소가 거절했습니다'));
    }

    store.delete(key);
    return Promise.resolve();
  },
}));

const DIRECTORY = [
  { workerNo: '900028', workerName: '작업자 1' },
  { workerNo: '900029', workerName: '작업자 2' },
];

const mount = (routes: StubRoute[] = []) =>
  renderWithProviders(
    <MemoryRouter>
      <WorkerSignInScreen />
      <SettingsScreen />
    </MemoryRouter>,
    { fetch: createStubFetch(routes) },
  );

const mountExpired = () =>
  renderWithProviders(
    <MemoryRouter>
      <UnregisterDevice
        trigger={(open) => (
          <button type="button" onClick={open}>
            기기 등록 해제
          </button>
        )}
      />
    </MemoryRouter>,
    { fetch: createStubFetch([]) },
  );

const press = async (user: ReturnType<typeof userEvent.setup>, digits: string) => {
  for (const digit of digits) {
    await user.click(screen.getByRole('button', { name: digit }));
  }
};

const queuedEntry = (id: string) => ({
  id,
  label: '입하 등록',
  idempotencyKey: id,
  method: 'POST',
  path: '/logistics/inbound-receipts',
  body: {},
  occurredAt: '2026-09-01T02:30:00.000Z',
  confirmation: 'pending',
});

const signedIn = async (user: ReturnType<typeof userEvent.setup>) => {
  await screen.findByRole('group', { name: '사번 입력' });
  await press(user, '900028');
  await screen.findByText('작업자 1 · 900028');
};

beforeEach(async () => {
  reads.gate = null;
  refuse.key = null;
  refuse.removeKey = null;
  steps.length = 0;
  token.cleared = 0;
  token.refuse = false;
  token.value = 't';
  store.clear();
  store.set('worker-directory', JSON.stringify(DIRECTORY));
  await forgetPlant();
});

describe('기기 등록 해제', () => {
  it('보내지 못한 기록이 있으면 건수를 보이고 해제를 막는다', async () => {
    store.set(OUTBOX_KEY, JSON.stringify([queuedEntry('a'), queuedEntry('b')]));
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    const panel = await screen.findByRole('dialog', { name: '기기 등록을 해제할 수 없습니다' });
    const dialog = within(panel);
    expect(dialog.getByText('보내지 못한 기록 2건이 남아 있습니다')).toBeInTheDocument();
    expect(panel).toHaveTextContent('전송 대기 기록은 모두 보내고');
    expect(dialog.queryByRole('button', { name: '등록 해제' })).not.toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: '닫기' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(token.cleared).toBe(0);
    expect(JSON.parse(store.get(OUTBOX_KEY) ?? '[]')).toHaveLength(2);
  });

  it('전송 실패한 기록만 남아 있어도 해제를 막는다', async () => {
    store.set(
      OUTBOX_REJECTED_KEY,
      JSON.stringify([
        {
          entry: queuedEntry('b'),
          error: { kind: 'http', status: 409 },
          cascaded: false,
          rejectedAt: '2026-09-01T03:00:00.000Z',
        },
      ]),
    );
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    const dialog = within(
      await screen.findByRole('dialog', { name: '기기 등록을 해제할 수 없습니다' }),
    );
    expect(dialog.getByText('전송 실패한 기록 1건이 남아 있습니다')).toBeInTheDocument();
    expect(dialog.queryByText(/보내지 못한 기록/u)).not.toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: '등록 해제' })).not.toBeInTheDocument();
  });

  it('보내지 못한 기록이 없으면 사라진다고 말하지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    await screen.findByRole('button', { name: '등록 해제' });
    expect(screen.queryByText(/사라집니다/)).not.toBeInTheDocument();
  });

  it('두 단계를 거쳐야 풀린다', async () => {
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));
    expect(screen.getByText('작업자 1 · 900028')).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: '등록 해제' }));

    await waitFor(() => {
      expect(token.cleared).toBe(1);
    });
  });

  it('닫으면 등록이 그대로 남는다', async () => {
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));
    await user.click(await screen.findByRole('button', { name: '취소' }));

    expect(token.cleared).toBe(0);
    expect(screen.getByText('작업자 1 · 900028')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('큐를 읽기 전에는 확인을 막는다', async () => {
    let release = () => {
    };
    reads.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    expect(await screen.findByText('보내지 못한 기록을 세는 중입니다')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '등록 해제' })).toBeDisabled();

    release();
  });

  it('되돌아온 기록은 따로 센다', async () => {
    store.set(OUTBOX_KEY, JSON.stringify([queuedEntry('a')]));
    store.set(
      OUTBOX_REJECTED_KEY,
      JSON.stringify([
        {
          entry: queuedEntry('b'),
          error: { kind: 'http', status: 401 },
          cascaded: false,
          rejectedAt: '2026-09-01T03:00:00.000Z',
        },
      ]),
    );
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    const dialog = within(await screen.findByRole('dialog'));
    expect(await dialog.findByText('보내지 못한 기록 1건이 남아 있습니다')).toBeInTheDocument();
    expect(dialog.getByText('전송 실패한 기록 1건이 남아 있습니다')).toBeInTheDocument();
  });

  it('풀면 담아 둔 것도 함께 버린다', async () => {
    store.set(OUTBOX_KEY, JSON.stringify([queuedEntry('a')]));
    const user = userEvent.setup();
    mountExpired();

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));
    await user.click(await screen.findByRole('button', { name: '등록 해제' }));

    await waitFor(() => {
      expect(store.get(OUTBOX_KEY)).toBe('[]');
    });
  });

  it('토큰을 지우기 전에 담아 둔 것을 먼저 버린다', async () => {
    store.set(OUTBOX_KEY, JSON.stringify([queuedEntry('a')]));
    const user = userEvent.setup();
    mountExpired();

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));
    await user.click(await screen.findByRole('button', { name: '등록 해제' }));

    await waitFor(() => {
      expect(token.cleared).toBe(1);
    });
    expect(steps).toEqual(['큐 버림', '토큰 지움']);
  });

  it('버리지 못하면 등록을 풀지 않고 그렇게 말한다', async () => {
    store.set(OUTBOX_KEY, JSON.stringify([queuedEntry('a')]));
    const user = userEvent.setup();
    mountExpired();

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));
    refuse.key = OUTBOX_KEY;
    await user.click(await screen.findByRole('button', { name: '등록 해제' }));

    expect(
      await screen.findByText('등록을 해제하지 못했습니다. 다시 시도해 주십시오'),
    ).toBeInTheDocument();
    expect(token.cleared).toBe(0);
  });

  it('토큰을 지우지 못해도 그렇게 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));
    token.refuse = true;
    await user.click(await screen.findByRole('button', { name: '등록 해제' }));

    expect(
      await screen.findByText('등록을 해제하지 못했습니다. 다시 시도해 주십시오'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('실패한 뒤 창을 다시 열면 앞 실패를 지운다', async () => {
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));
    token.refuse = true;
    await user.click(await screen.findByRole('button', { name: '등록 해제' }));
    await screen.findByText('등록을 해제하지 못했습니다. 다시 시도해 주십시오');

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    expect(
      screen.queryByText('등록을 해제하지 못했습니다. 다시 시도해 주십시오'),
    ).not.toBeInTheDocument();
  });

  it('등록 풀기가 도중에 걸려도 사번은 끊는다', async () => {
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));
    refuse.removeKey = 'plant-id';
    await user.click(await screen.findByRole('button', { name: '등록 해제' }));

    expect(await screen.findByRole('group', { name: '사번 입력' })).toBeInTheDocument();
  });

  it('창에 X 단추를 두지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByRole('button', { name: '취소' })).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: '닫기' })).not.toBeInTheDocument();
  });

  it('Esc 로도 등록을 풀지 않고 창이 닫힌다', async () => {
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));
    fireEvent(await screen.findByRole('dialog'), new Event('cancel', { cancelable: true }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(token.cleared).toBe(0);
  });

  it('창 배치 규칙이 기대는 자리가 그대로다', async () => {
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    const dialog = await screen.findByRole('dialog');

    const bodies = dialog.querySelectorAll(':scope > div > div');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]?.querySelector('.device-unregister__notice')).not.toBeNull();

    expect(dialog.querySelector('header .device-unregister__title')).not.toBeNull();
    expect(dialog.querySelectorAll('.device-unregister__actions > button')).toHaveLength(2);
  });

  it('창 단추를 화면의 다른 단추와 같은 크기로 세운다', async () => {
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    const dialog = within(await screen.findByRole('dialog'));
    for (const name of ['취소', '등록 해제']) {
      expect(dialog.getByRole('button', { name })).toHaveClass(/_xl_/);
    }
  });

  it('창 본문을 한 상자에 담는다', async () => {
    store.set(OUTBOX_KEY, JSON.stringify([queuedEntry('a')]));
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    const dialog = await screen.findByRole('dialog');
    const warning = await within(dialog).findByText('보내지 못한 기록 1건이 남아 있습니다');
    const box = warning.closest('.device-unregister__body');

    expect(box).not.toBeNull();
    expect(box?.querySelector('.device-unregister__notice')).toHaveTextContent(
      '다시 시도해 주세요',
    );
  });

  it('창 본문 상자가 간격을 준다', () => {
    const css = readFileSync(
      join(import.meta.dirname, '../device-registration/unregister.css'),
      'utf-8',
    );

    expect(css).toMatch(/\.device-unregister__body\s*\{[^}]*gap:/);
  });

  it('풀면 사번도 함께 끊는다', async () => {
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));
    await user.click(await screen.findByRole('button', { name: '등록 해제' }));

    expect(await screen.findByRole('group', { name: '사번 입력' })).toBeInTheDocument();
  });
});

describe('기기 등록 해제 - 기기 코드 입력', () => {
  const claims = btoa(JSON.stringify({ sub: 1001, terminalCode: 'SYN-TERM-01', plantId: 7 }))
    .replaceAll('+', '-')
    .replaceAll('/', '_');
  const terminalRoute: StubRoute = {
    match: (request) => new URL(request.url).pathname === '/mdm/terminals/1001',
    respond: () =>
      new Response(JSON.stringify({ terminalId: 1001, terminalCode: 'SYN-TERM-01', plantId: 7 }), {
        headers: { 'Content-Type': 'application/json' },
      }),
  };

  const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
    token.value = `header.${claims}.signature`;
    mount([terminalRoute]);
    await signedIn(user);
    await screen.findByText('SYN-TERM-01');
    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    return screen.findByRole('dialog', { name: '기기 등록을 해제하시겠습니까?' });
  };

  it('기기 코드를 입력하기 전에는 [등록 해제]가 잠긴다', async () => {
    const user = userEvent.setup();
    const panel = await openDialog(user);
    const dialog = within(panel);

    expect(panel).toHaveTextContent(/해제하려면 이 기기 코드\(SYN.TERM.01\)를 입력해 주세요\./u);
    expect(dialog.getByRole('button', { name: '등록 해제' })).toBeDisabled();

    await user.type(dialog.getByRole('textbox', { name: '기기 코드' }), 'SYN-TERM-02');

    expect(dialog.getByRole('button', { name: '등록 해제' })).toBeDisabled();
    expect(token.cleared).toBe(0);
  });

  it('코드가 맞으면 풀린다 - 대소문자와 앞뒤 빈칸은 가리지 않는다', async () => {
    const user = userEvent.setup();
    const dialog = within(await openDialog(user));

    await user.type(dialog.getByRole('textbox', { name: '기기 코드' }), ' syn-term-01 ');
    await user.click(dialog.getByRole('button', { name: '등록 해제' }));

    await waitFor(() => {
      expect(token.cleared).toBe(1);
    });
  });

  it('창을 다시 열면 입력한 코드를 비운다', async () => {
    const user = userEvent.setup();
    const dialog = within(await openDialog(user));

    await user.type(dialog.getByRole('textbox', { name: '기기 코드' }), 'SYN-TERM-01');
    await user.click(dialog.getByRole('button', { name: '취소' }));
    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    const again = within(await screen.findByRole('dialog'));
    expect(again.getByRole('textbox', { name: '기기 코드' })).toHaveValue('');
    expect(again.getByRole('button', { name: '등록 해제' })).toBeDisabled();
  });

  it('기기 코드를 모르면 입력을 요구하지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await signedIn(user);

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    const dialog = within(await screen.findByRole('dialog'));
    expect(await dialog.findByRole('button', { name: '등록 해제' })).toBeEnabled();
    expect(dialog.queryByRole('textbox', { name: '기기 코드' })).not.toBeInTheDocument();
  });
});

describe('등록이 끊긴 기기의 등록 해제', () => {
  it('보내지 못한 기록이 있어도 막지 않고 사라지는 건수를 보인다', async () => {
    store.set(OUTBOX_KEY, JSON.stringify([queuedEntry('a'), queuedEntry('b')]));
    store.set(
      OUTBOX_REJECTED_KEY,
      JSON.stringify([
        {
          entry: queuedEntry('c'),
          error: { kind: 'http', status: 401 },
          cascaded: false,
          rejectedAt: '2026-09-01T03:00:00.000Z',
        },
      ]),
    );
    const user = userEvent.setup();
    mountExpired();

    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    const dialog = within(
      await screen.findByRole('dialog', { name: '기기 등록을 해제하시겠습니까?' }),
    );
    expect(await dialog.findByText(/보내지 못한 기록 2건이 사라집니다/u)).toBeInTheDocument();
    expect(dialog.getByText(/전송 실패한 기록 1건도 사라집니다/u)).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: '등록 해제' })).toBeEnabled();
    expect(dialog.queryByRole('textbox')).not.toBeInTheDocument();
  });
});

describe('기기(단말) 코드', () => {
  const claims = btoa(JSON.stringify({ sub: 1001, terminalCode: 'SYN-TERM-01', plantId: 7 }))
    .replaceAll('+', '-')
    .replaceAll('/', '_');
  const terminalRoute = (terminalCode: string): StubRoute => ({
    match: (request) => new URL(request.url).pathname === '/mdm/terminals/1001',
    respond: () =>
      new Response(JSON.stringify({ terminalId: 1001, terminalCode, plantId: 7 }), {
        headers: { 'Content-Type': 'application/json' },
      }),
  });

  it('「기기」 맨 위에 서버가 아는 단말 코드를 누르는 행이 아닌 줄로 보인다', async () => {
    token.value = `header.${claims}.signature`;
    mount([terminalRoute('SYN-TERM-02')]);

    const group = screen.getByRole('region', { name: '기기' });
    expect(await within(group).findByText('SYN-TERM-02')).toBeInTheDocument();
    const row = within(group).getByText('기기 코드').parentElement!;
    expect(row.tagName).not.toBe('BUTTON');
    expect(group.children[1]).toBe(row);
  });

  it('단말을 묻지 못하면 등록 코드에 실린 코드로 대신한다', async () => {
    token.value = `header.${claims}.signature`;
    mount([
      {
        match: (request) => new URL(request.url).pathname === '/mdm/terminals/1001',
        respond: () => new Response('{}', { status: 500 }),
      },
    ]);

    expect(await screen.findByText('SYN-TERM-01')).toBeInTheDocument();
  });
});
