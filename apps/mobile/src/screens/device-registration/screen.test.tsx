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

    await screen.findByText('등록되었습니다');
    expect(screen.getAllByText(/SYN-TERM-01/)).toHaveLength(1);
  });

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

  it('스캐너가 도중에 실패하면 조용히 기다리지 않는다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([]),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.fail('카메라를 쓸 수 없습니다');

    expect(await screen.findByText('카메라를 잠시 쓸 수 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('이 기기에서 카메라 인식을 쓸 수 없습니다')).not.toBeInTheDocument();
    expect(camera.closed()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
    expect(screen.getByLabelText('등록 코드')).toBeInTheDocument();
  });

  it('스캐너가 도중에 실패해도 다시 시도하면 카메라를 다시 연다', async () => {
    const camera = stubCamera();
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([]),
    });

    await waitFor(() => expect(camera.opened()).toBe(1));
    camera.fail('카메라를 쓸 수 없습니다');
    await screen.findByText('카메라를 잠시 쓸 수 없습니다');

    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));

    await waitFor(() => expect(camera.opened()).toBe(2));
    await waitFor(() =>
      expect(screen.queryByText('카메라를 잠시 쓸 수 없습니다')).not.toBeInTheDocument(),
    );
  });

  it('촬영을 시작하고 한동안 읽은 것이 없으면 검은 화면일 때 할 일을 말한다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const camera = stubCamera();
      renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
        fetch: createStubFetch([]),
      });

      await waitFor(() => expect(camera.opened()).toBe(1));
      expect(
        screen.queryByText('카메라 화면이 검게 보이면 다시 시도해 주세요'),
      ).not.toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(9_000);
      });
      expect(
        screen.queryByText('카메라 화면이 검게 보이면 다시 시도해 주세요'),
      ).not.toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_500);
      });
      expect(screen.getByText('카메라 화면이 검게 보이면 다시 시도해 주세요')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
      await waitFor(() => expect(camera.opened()).toBe(2));
      await waitFor(() => expect(camera.closed()).toBe(1));
      expect(
        screen.queryByText('카메라 화면이 검게 보이면 다시 시도해 주세요'),
      ).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('직접 입력으로 바꾸면 검은 화면 안내를 띄우지 않는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const camera = stubCamera();
      renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
        fetch: createStubFetch([]),
      });

      await waitFor(() => expect(camera.opened()).toBe(1));
      fireEvent.click(screen.getByRole('button', { name: '등록 코드 직접 입력' }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15_000);
      });

      expect(
        screen.queryByText('카메라 화면이 검게 보이면 다시 시도해 주세요'),
      ).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('카메라가 열리다 실패하면 잠시 못 쓴다고 말하고 다시 시도하게 한다', async () => {
    let opens = 0;
    const camera: QrCamera = {
      isSupported: () => Promise.resolve(true),
      requestPermission: () => Promise.resolve('granted' as const),
      open: () => {
        opens += 1;
        return opens === 1
          ? Promise.reject(new Error('camera busy'))
          : Promise.resolve(() => Promise.resolve());
      },
    };
    renderWithProviders(<DeviceRegistrationScreen camera={camera} />, {
      fetch: createStubFetch([]),
    });

    expect(await screen.findByText('카메라를 잠시 쓸 수 없습니다')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));

    await waitFor(() => expect(opens).toBe(2));
    await waitFor(() =>
      expect(screen.queryByText('카메라를 잠시 쓸 수 없습니다')).not.toBeInTheDocument(),
    );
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
