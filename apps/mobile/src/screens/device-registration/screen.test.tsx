import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { noteServerAnswered } from '../../patterns/online-status';
import { currentPlantId } from '../../patterns/plant';
import type { QrCamera } from '../../patterns/qr-camera';
import { DeviceRegistrationScreen } from './screen';

const keystore = vi.hoisted(() => ({ token: null as string | null }));
const store = vi.hoisted(() => new Map<string, string>());

vi.mock('../../patterns/device-token', () => ({
  readDeviceToken: () => Promise.resolve(keystore.token),
  writeDeviceToken: (value: string) => {
    keystore.token = value;
    return Promise.resolve();
  },
  clearDeviceToken: () => {
    keystore.token = null;
    return Promise.resolve();
  },
  currentDeviceToken: () => keystore.token,
}));

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

const tokenWith = (payload: unknown): string => {
  const body = btoa(JSON.stringify(payload)).replaceAll('+', '-').replaceAll('/', '_');
  return `header.${body}.signature`;
};

/*
 * 실서버 토큰의 모양이다. sub 와 함께 terminalCode·plantId 가 실려 온다. 단말 유형은 없다.
 *
 * 토큰 확인은 단말 상세로 한다 — 유형을 보려면 거기뿐이다. 서버가 자기 단말 상세를 MOBILE 에도
 * 열었다(REG-ALL-01 D6). 보여 줄 값은 여전히 클레임에서 읽는다.
 */
const TERMINAL_ID = 1001;
const PLANT_ID = 7;
const REGISTRATION_TOKEN = tokenWith({
  sub: TERMINAL_ID,
  terminalCode: 'SYN-TERM-01',
  plantId: PLANT_ID,
  iss: 'omf-mes',
  iat: 1757000000,
});

interface StubCamera extends QrCamera {
  read: (value: string) => void;
  fail: (message: string) => void;
  closed: () => number;
  opened: () => number;
}

const stubCamera = (
  overrides: Partial<Pick<QrCamera, 'isSupported' | 'requestPermission'>> = {},
): StubCamera => {
  let onRead: ((value: string) => void) | null = null;
  let onError: ((message: string) => void) | null = null;
  let closes = 0;
  let opens = 0;

  return {
    isSupported: overrides.isSupported ?? (() => Promise.resolve(true)),
    requestPermission: overrides.requestPermission ?? (() => Promise.resolve('granted' as const)),
    open: (listener, failed) => {
      opens += 1;
      onRead = listener;
      onError = failed ?? null;
      return Promise.resolve(() => {
        closes += 1;
        return Promise.resolve();
      });
    },
    read: (value) => onRead?.(value),
    fail: (message) => onError?.(message),
    closed: () => closes,
    opened: () => opens,
  };
};

const workersRoute = (items: { workerNo: string; workerName: string }[], seen: URL[] = []) => ({
  match: (request: Request) => new URL(request.url).pathname === '/mdm/workers',
  respond: (request: Request) => {
    seen.push(new URL(request.url));
    return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
  },
});

const terminalRoute = (terminalTypeCode = 'MOBILE', seen: Request[] = []) => ({
  match: (request: Request) =>
    request.method === 'GET' && new URL(request.url).pathname === `/mdm/terminals/${TERMINAL_ID}`,
  respond: (request: Request) => {
    seen.push(request);
    return jsonResponse({
      terminalId: TERMINAL_ID,
      terminalCode: 'SYN-TERM-01',
      plantId: PLANT_ID,
      terminalTypeCode,
      statusCode: 'RUNNING',
      isActive: true,
    });
  },
});

const confirmRoute = (seenConfirmations: Request[] = []) => ({
  match: (request: Request) =>
    request.method === 'POST' &&
    new URL(request.url).pathname === `/mdm/terminals/${TERMINAL_ID}:confirm-registration`,
  respond: (request: Request) => {
    seenConfirmations.push(request);
    return jsonResponse({
      terminalId: TERMINAL_ID,
      tokenVersion: 1,
      registrationStatusCode: 'REGISTERED',
      registrationConfirmedAt: '2026-09-14T09:00:00.000Z',
    });
  },
});

const registrationRoutes = (
  items: { workerNo: string; workerName: string }[],
  seenWorkers: URL[] = [],
  seenConfirmations: Request[] = [],
) => [terminalRoute(), workersRoute(items, seenWorkers), confirmRoute(seenConfirmations)];

const worker = { workerNo: 'SYN-W-0001', workerName: '작업자 1' };

/** 명부 응답을 붙잡아 둔다 — 「받는 중」을 지켜볼 수 있게. `release` 로 놓는다. */
const heldRegistrationRoutes = () => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const workers = workersRoute([worker]);
  return {
    release: () => release(),
    routes: [
      terminalRoute(),
      {
        match: workers.match,
        respond: async (request: Request) => {
          await held;
          return workers.respond(request);
        },
      },
      confirmRoute(),
    ],
  };
};

beforeEach(() => {
  keystore.token = null;
  store.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('기기 등록 화면', () => {
  it('기본 QR 촬영을 자동 시작하고 직접 입력 전환을 보인다', async () => {
    const isSupported = vi.fn(() => Promise.resolve(true));
    const requestPermission = vi.fn(() => Promise.resolve('granted' as const));
    const camera = stubCamera({ isSupported, requestPermission });
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([]),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    expect(isSupported).toHaveBeenCalledTimes(1);
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('등록 코드')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '등록 코드 직접 입력' })).toBeInTheDocument();
  });

  it('QR 촬영에서 직접 입력으로 전환하면 카메라를 닫고, 다시 QR로 돌아간다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([]),
    });
    await waitFor(() => expect(camera.opened()).toBe(1));

    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    await waitFor(() => expect(camera.closed()).toBe(1));
    expect(screen.getByLabelText('등록 코드')).toBeInTheDocument();
    expect(screen.queryByText('카메라를 준비하는 중입니다')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'QR 촬영으로 돌아가기' }));
    await waitFor(() => expect(camera.opened()).toBe(2));
    expect(screen.queryByLabelText('등록 코드')).not.toBeInTheDocument();
  });

  it('카메라 열림을 기다리는 중 직접 입력으로 바꾸면 늦게 열린 카메라를 닫는다', async () => {
    let finishOpen: ((close: () => Promise<void>) => void) | undefined;
    const close = vi.fn(async () => undefined);
    const open = vi.fn(
      () =>
        new Promise<() => Promise<void>>((resolve) => {
          finishOpen = resolve;
        }),
    );
    const camera: QrCamera = {
      isSupported: async () => true,
      requestPermission: async () => 'granted',
      open,
    };
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([]),
    });
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    await act(async () => {
      finishOpen?.(close);
    });
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText('등록 코드')).toBeInTheDocument();
  });

  it('붙여넣은 현재 등록 코드로 명부 저장 뒤 서버 확인을 보낸다', async () => {
    const requestPermission = vi.fn(() => Promise.resolve('granted' as const));
    const confirmations: Request[] = [];
    renderWithProviders(<DeviceRegistrationScreen camera={stubCamera({ requestPermission })} />, {
      fetch: createStubFetch(registrationRoutes([worker], [], confirmations)),
    });

    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    fireEvent.change(screen.getByLabelText('등록 코드'), {
      target: { value: REGISTRATION_TOKEN },
    });
    fireEvent.click(screen.getByRole('button', { name: '등록 코드로 등록' }));

    expect(await screen.findByText('등록되었습니다')).toBeInTheDocument();
    await waitFor(() => expect(confirmations).toHaveLength(1));
    expect(confirmations[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(store.get('worker-directory')).toBe(JSON.stringify([worker]));
    expect(keystore.token).toBe(REGISTRATION_TOKEN);
  });

  it('잘못 붙여넣은 코드는 미등록으로 남기고 카메라를 열지 않는다', async () => {
    const requestPermission = vi.fn(() => Promise.resolve('granted' as const));
    renderWithProviders(<DeviceRegistrationScreen camera={stubCamera({ requestPermission })} />, {
      fetch: createStubFetch([]),
    });
    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    fireEvent.change(screen.getByLabelText('등록 코드'), {
      target: { value: '잘못된 등록 코드' },
    });
    fireEvent.click(screen.getByRole('button', { name: '등록 코드로 등록' }));

    expect(await screen.findByText('등록 코드를 확인할 수 없습니다')).toBeInTheDocument();
    expect(keystore.token).toBeNull();
  });

  it('등록되지 않았음을 먼저 말한다', () => {
    renderWithProviders(<DeviceRegistrationScreen camera={stubCamera()} />, {
      fetch: createStubFetch([]),
    });

    expect(screen.getByRole('heading', { name: '이 기기는 아직 등록되지 않았습니다' }));
  });

  it('읽은 QR이 가리키는 단말을 보인다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch(registrationRoutes([worker])),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(REGISTRATION_TOKEN);

    /* 받는 중에는 등록 표시가 그 자리를 대신한다. 같은 코드를 두 번 보이지 않는다. */
    await screen.findByText('등록되었습니다');
    expect(screen.getAllByText(/SYN-TERM-01/)).toHaveLength(1);
  });

  /*
   * 미등록 단말에는 대조할 기대값이 없어 틀린 QR 을 기계가 잡을 수 없다. 잡을 수 있는 것은
   * 사람뿐이고, 사람이 잡으려면 무엇으로 등록됐는지 보여야 한다. 맞춰 보라는 안내 문장은 두지
   * 않는다(사용자 지시 2026-12-04).
   */
  it('무엇으로 등록됐는지 보인다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch(registrationRoutes([worker])),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(REGISTRATION_TOKEN);

    expect(await screen.findByText('등록되었습니다')).toBeInTheDocument();
    expect(screen.getByText('SYN-TERM-01')).toBeInTheDocument();
  });

  /*
   * 받는 동안에는 아직 등록되지 않았다 — 「등록되었습니다」를 앞당겨 말하지 않는다. 다 받으면 받는 표시를
   * 걷고 등록 표시와 [확인]만 남긴다(omf-all-around#437).
   */
  it('받는 중에는 등록됐다고 말하지 않고, 다 받으면 등록 표시와 [확인]만 남긴다', async () => {
    const camera = stubCamera();
    const held = heldRegistrationRoutes();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch(held.routes),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(REGISTRATION_TOKEN);

    await screen.findByText('작업자 정보를 받는 중입니다');
    expect(screen.queryByText('등록되었습니다')).toBeNull();

    held.release();

    expect(await screen.findByText('등록되었습니다')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '확인' })).toBeInTheDocument();
    expect(screen.queryByText('작업자 정보를 받는 중입니다')).toBeNull();
    expect(screen.queryByRole('button', { name: '등록 코드 직접 입력' })).toBeNull();
  });

  /*
   * 토큰도 발급 응답도 공장을 정수로만 갖고 이름이 없다. 정수를 그대로 보이면 작업자가
   * 대조할 것이 없고, 단말 코드가 전역 유일이라 코드가 맞으면 공장도 함께 맞는다.
   */
  it('공장을 따로 보이지 않는다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch(registrationRoutes([worker])),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(REGISTRATION_TOKEN);

    await screen.findByText(/SYN-TERM-01/);
    expect(screen.queryByText(/공장/)).toBeNull();
  });

  /*
   * 대조는 편의고 등록은 필수다. 계약이 클레임 규격을 아직 갖지 않아 코드가 안 실려 올 수
   * 있는데, 그것으로 등록을 막으면 그 단말은 아무 일도 못 한다.
   */
  it('코드가 없는 토큰으로도 등록된다 — 대조만 생략한다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch(registrationRoutes([worker])),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(tokenWith({ sub: TERMINAL_ID, plantId: PLANT_ID }));

    expect(await screen.findByText('등록되었습니다')).toBeInTheDocument();
    expect(screen.queryByText('SYN-TERM-01')).toBeNull();
    expect(keystore.token).not.toBeNull();
  });

  /*
   * 공장이 없으면 확인할 조회를 부를 수 없고, 쓰기 화면도 첫 저장에서 막힌다. 등록을 세워 두면
   * 그 사실이 한참 뒤 다른 화면에서 드러난다.
   */
  it('공장이 없는 토큰은 등록을 세우지 않는다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch(registrationRoutes([worker])),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(tokenWith({ sub: TERMINAL_ID, terminalCode: 'SYN-TERM-01' }));

    expect(await screen.findByText('등록 코드를 확인할 수 없습니다')).toBeInTheDocument();
    expect(keystore.token).toBeNull();
  });

  /*
   * ⭐ **공장은 토큰에 없다.** 등록할 때 남겨 두지 않으면 `currentPlantId()` 가 늘 null 이고,
   * 공장을 알아야 하는 쓰기 화면(입하 등록·자재LOT 스캔·제품 입고)이 전부 막힌다 — 등록은
   * 멀쩡히 끝나므로 한참 뒤 다른 화면에서 드러난다.
   */
  it('등록하면서 서버가 말한 공장을 단말에 남긴다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch(registrationRoutes([worker])),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(REGISTRATION_TOKEN);

    await screen.findByText('등록되었습니다');
    await waitFor(() => {
      expect(currentPlantId()).toBe(7);
    });
  });

  /* 등록 QR 이 아닌 코드가 먼저 잡히는 일이 흔하다. 그때 화면이 멈추면 다시 비출 수 없다. */
  it('등록 QR이 아닌 코드는 무시하고 계속 기다린다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([]),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read('https://example.test/not-a-token');

    expect(screen.queryByText('등록되었습니다')).not.toBeInTheDocument();
    expect(camera.closed()).toBe(0);
  });

  it('읽은 뒤 기준정보를 받는 동안 그것을 말한다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch(heldRegistrationRoutes().routes),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(REGISTRATION_TOKEN);

    expect(await screen.findByText('작업자 정보를 받는 중입니다')).toBeInTheDocument();
  });

  /* 받는 중에 미등록이라고 말하면 방금 읽은 것이 헛일이 된 줄로 읽힌다. */
  it('기준정보를 받는 동안에는 등록되지 않았다고 말하지 않는다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch(heldRegistrationRoutes().routes),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(REGISTRATION_TOKEN);

    await screen.findByText('작업자 정보를 받는 중입니다');
    expect(
      screen.queryByRole('heading', { name: '이 기기는 아직 등록되지 않았습니다' }),
    ).not.toBeInTheDocument();
  });

  it('읽은 뒤에는 카메라를 닫는다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch(registrationRoutes([worker])),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(REGISTRATION_TOKEN);

    await waitFor(() => {
      expect(camera.closed()).toBe(1);
    });
  });

  it('받은 작업자 목록을 단말에 남긴다', async () => {
    const camera = stubCamera();
    const seen: URL[] = [];
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch(registrationRoutes([worker], seen)),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(REGISTRATION_TOKEN);

    await waitFor(() => {
      expect(store.get('worker-directory')).toBe(JSON.stringify([worker]));
    });
    expect(seen[0]?.searchParams.get('plantId')).toBe('7');
  });

  /* 서버가 받지 않은 토큰을 남기면 다음 실행에서 등록된 것처럼 보인다. */
  it('서버가 토큰을 거절하면 등록을 세우지 않는다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([
        {
          match: (request: Request) =>
            new URL(request.url).pathname === `/mdm/terminals/${TERMINAL_ID}`,
          respond: () => jsonResponse({ code: 'UNAUTHENTICATED' }, { status: 401 }),
        },
      ]),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(REGISTRATION_TOKEN);

    expect(await screen.findByText('등록 코드를 확인할 수 없습니다')).toBeInTheDocument();
    expect(keystore.token).toBeNull();
  });

  /* 잠깐 끊긴 것을 만료라 하면 다시 시도하면 될 일에 관리자를 찾아가게 된다. */
  it('받는 도중 닿지 못한 것은 만료라 하지 않는다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([
        terminalRoute(),
        {
          match: (request: Request) => new URL(request.url).pathname === '/mdm/workers',
          respond: () => {
            throw new TypeError('Failed to fetch');
          },
        },
      ]),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.read(REGISTRATION_TOKEN);

    expect(await screen.findByText('연결되지 않아 등록할 수 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('등록 코드를 확인할 수 없습니다')).not.toBeInTheDocument();
    expect(keystore.token).toBeNull();
  });

  /*
   * REG-ALL-01 S18 - POP 단말의 코드를 넣자 명부를 받고 서버 확인까지 끝나, POP 단말이 이 기기로
   * 「등록 완료」가 됐다. POP 화면의 wrong-type 과 같은 자리(보관 전)에서 멈춰야 한다.
   */
  it('POP 단말의 등록 코드는 보관하기 전에 거절한다', async () => {
    const seenWorkers: URL[] = [];
    const confirmations: Request[] = [];
    renderWithProviders(<DeviceRegistrationScreen camera={stubCamera()} />, {
      fetch: createStubFetch([
        terminalRoute('POP'),
        ...registrationRoutes([worker], seenWorkers, confirmations).slice(1),
      ]),
    });

    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    fireEvent.change(screen.getByLabelText('등록 코드'), {
      target: { value: REGISTRATION_TOKEN },
    });
    fireEvent.click(screen.getByRole('button', { name: '등록 코드로 등록' }));

    expect(await screen.findByText('모바일 기기용 등록 코드가 아닙니다')).toBeInTheDocument();
    expect(screen.queryByText('등록되었습니다')).not.toBeInTheDocument();
    expect(keystore.token).toBeNull();
    expect(seenWorkers).toHaveLength(0);
    expect(confirmations).toHaveLength(0);
    expect(store.has('worker-directory')).toBe(false);
    expect(currentPlantId()).toBeNull();
    // 다른 코드를 다시 넣을 수 있게 입력은 열어 둔다.
    expect(screen.getByRole('button', { name: '등록 코드로 등록' })).toBeEnabled();
  });

  it('단말 확인은 아직 보관하지 않은 코드로 먼저 묻는다', async () => {
    const terminalRequests: Request[] = [];
    const order: string[] = [];
    renderWithProviders(<DeviceRegistrationScreen camera={stubCamera()} />, {
      fetch: createStubFetch([
        {
          ...terminalRoute('MOBILE', terminalRequests),
          respond: (request: Request) => {
            order.push(`terminal:${keystore.token === null ? '보관 전' : '보관 후'}`);
            return terminalRoute('MOBILE', terminalRequests).respond(request);
          },
        },
        ...registrationRoutes([worker]).slice(1),
      ]),
    });

    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    fireEvent.change(screen.getByLabelText('등록 코드'), {
      target: { value: REGISTRATION_TOKEN },
    });
    fireEvent.click(screen.getByRole('button', { name: '등록 코드로 등록' }));

    expect(await screen.findByText('등록되었습니다')).toBeInTheDocument();
    expect(order).toEqual(['terminal:보관 전']);
    expect(terminalRequests[0]?.headers.get('Authorization')).toBe(`Bearer ${REGISTRATION_TOKEN}`);
    expect(keystore.token).toBe(REGISTRATION_TOKEN);
  });

  it('단말 확인에서 닿지 못하면 보관하지 않고 연결을 말한다', async () => {
    renderWithProviders(<DeviceRegistrationScreen camera={stubCamera()} />, {
      fetch: createStubFetch([
        {
          match: (request: Request) =>
            new URL(request.url).pathname === `/mdm/terminals/${TERMINAL_ID}`,
          respond: () => {
            throw new TypeError('Failed to fetch');
          },
        },
      ]),
    });

    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    fireEvent.change(screen.getByLabelText('등록 코드'), {
      target: { value: REGISTRATION_TOKEN },
    });
    fireEvent.click(screen.getByRole('button', { name: '등록 코드로 등록' }));

    expect(await screen.findByText('연결되지 않아 등록할 수 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('모바일 기기용 등록 코드가 아닙니다')).not.toBeInTheDocument();
    expect(keystore.token).toBeNull();
  });

  /* 한 번 못 닿았다고 「연결 안 됨」에 갇히면 연결이 돌아와도 다시 넣을 수 없다(2026-12-04). */
  it('못 닿은 뒤 다시 닿으면 「연결 안 됨」을 풀고 다시 넣게 한다', async () => {
    renderWithProviders(<DeviceRegistrationScreen camera={stubCamera()} />, {
      fetch: createStubFetch([
        {
          match: (request: Request) =>
            new URL(request.url).pathname === `/mdm/terminals/${TERMINAL_ID}`,
          respond: () => {
            throw new TypeError('Failed to fetch');
          },
        },
      ]),
    });

    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    fireEvent.change(screen.getByLabelText('등록 코드'), {
      target: { value: REGISTRATION_TOKEN },
    });
    fireEvent.click(screen.getByRole('button', { name: '등록 코드로 등록' }));

    expect(await screen.findByText('연결되지 않아 등록할 수 없습니다')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '등록 코드로 등록' })).toBeDisabled();

    /* 셸의 상태 확인이 답을 받은 자리다. */
    act(() => {
      noteServerAnswered();
    });

    await waitFor(() => {
      expect(screen.queryByText('연결되지 않아 등록할 수 없습니다')).not.toBeInTheDocument();
    });
    expect(screen.getByLabelText('등록 코드')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '등록 코드로 등록' })).toBeEnabled();
  });

  it('끊긴 상태에서는 카메라를 열지 않고 이유를 말한다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const camera = stubCamera();

    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([]),
    });

    expect(await screen.findByText('연결되지 않아 등록할 수 없습니다')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    expect(screen.getByLabelText('등록 코드')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '등록 코드로 등록' })).toBeDisabled();
    expect(camera.opened()).toBe(0);
  });

  it('권한이 없으면 무엇을 해야 하는지 말한다', async () => {
    const camera = stubCamera({ requestPermission: () => Promise.resolve('denied' as const) });

    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([]),
    });

    expect(
      await screen.findByText('카메라 권한이 없어 등록 QR을 읽을 수 없습니다'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    expect(screen.getByLabelText('등록 코드')).toBeInTheDocument();
  });

  /* 듣지 않으면 화면이 스캔 대기에 머물러 「비추고 있는데 아무 일도 안 일어난다」가 된다. */
  it('스캐너가 도중에 실패하면 조용히 기다리지 않는다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([]),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.fail('카메라를 쓸 수 없습니다');

    expect(await screen.findByText('이 기기에서 카메라 인식을 쓸 수 없습니다')).toBeInTheDocument();
    /* 쓸 수 없다고 말해 놓고 카메라만 계속 돌면 배터리와 카메라 표시등이 그대로 남는다. */
    expect(camera.closed()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    expect(screen.getByLabelText('등록 코드')).toBeInTheDocument();
  });

  it('카메라 인식을 쓸 수 없으면 그렇게 말한다', async () => {
    const camera = stubCamera({ isSupported: () => Promise.resolve(false) });

    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([]),
    });

    expect(await screen.findByText('이 기기에서 카메라 인식을 쓸 수 없습니다')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    expect(screen.getByLabelText('등록 코드')).toBeInTheDocument();
  });
});
