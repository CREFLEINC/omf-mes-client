import { screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { useWorkerSession } from '../../patterns/worker-session';
import { EquipmentFailureScreen } from './screen';

const store = vi.hoisted(() => new Map<string, string>());
const tone = vi.hoisted(() => ({ played: 0 }));

vi.mock('../../patterns/error-tone', () => ({
  playErrorTone: () => {
    tone.played += 1;
  },
}));
const held = vi.hoisted(() => ({ failWrite: null as string | null }));

vi.mock('../../patterns/photo-capture', () => ({
  capturePhoto: () => Promise.resolve({ type: 'photo', uri: 'file:///syn.jpg' }),
  readCapturedPhoto: vi.fn(() =>
    Promise.resolve({
      fileName: 'syn.jpg',
      mimeType: 'image/jpeg',
      data: 'AAAA',
      previewUrl: 'blob:syn',
      byteLength: 10,
    }),
  ),
}));

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    if (held.failWrite === key) {
      return Promise.reject(new Error('보관소가 가득 찼습니다'));
    }

    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

const equipment = (id: number, code: string, name: string) => ({
  equipmentId: id,
  plantId: 1,
  equipmentCode: code,
  equipmentName: name,
  equipmentTypeCode: 'PRESS',
  locationId: 3001,
  statusCode: 'IN_SERVICE',
  calibrationRequired: false,
  isActive: true,
});

const EQUIPMENTS = [equipment(7, 'PRS-01', '프레스 1호기'), equipment(8, 'PRS-02', '프레스 2호기')];

const routes = (options: { openBreakdowns?: number; seen?: URL[]; recent?: string[] } = {}) => [
  {
    match: (request: Request) => /^\/mdm\/locations\/\d+$/.test(new URL(request.url).pathname),
    respond: () =>
      jsonResponse({
        location: {
          locationId: 3001,
          warehouseId: 1,
          locationCode: 'A-01',
          locationName: '프레스라인A 1구역',
          aliasName: null,
          locationLevelCode: 'CELL',
          isLeaf: true,
          systemRoleCode: null,
          hasItemRestriction: false,
          isActive: true,
        },
        editability: {},
      }),
  },
  {
    match: (request: Request) => new URL(request.url).pathname === '/mdm/equipments',
    respond: (request: Request) => {
      options.seen?.push(new URL(request.url));
      return jsonResponse({
        items: EQUIPMENTS,
        page: { page: 0, size: 200, total: EQUIPMENTS.length },
      });
    },
  },
  {
    match: (request: Request) =>
      new URL(request.url).pathname === '/maintenance/breakdowns' && request.method === 'GET',
    respond: (request: Request) => {
      const url = new URL(request.url);
      options.seen?.push(url);

      const past = url.searchParams.get('openOnly') === 'true' ? [] : (options.recent ?? []);

      return jsonResponse({
        items: past.map((symptom, index) => ({
          breakdownId: 900 + index,
          equipmentId: 7,
          symptom,
          occurrenceStateCode: 'STOPPED',
          reportedAt: '2026-08-11T09:12:00+09:00',
          reporterWorkerNo: '900028',
          statusCode: 'DONE',
        })),
        page: { page: 0, size: 1, total: options.openBreakdowns ?? 0 },
      });
    },
  },
];

const SignedIn = ({ children }: { children: React.ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) {
      signIn({ workerNo: '900028', workerName: '김철수' });
    }
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const mount = (extra: ReturnType<typeof routes> = [], options: Parameters<typeof routes>[0] = {}) =>
  renderWithProviders(
    <SignedIn>
      <EquipmentFailureScreen />
    </SignedIn>,
    { fetch: createStubFetch([...routes(options), ...extra]) },
  );

const scan = (code: string) => {
  const field = screen.getByLabelText(/설비 스캔/) as HTMLInputElement;
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, code);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

beforeEach(() => {
  held.failWrite = null;
  store.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('설비 고장 보고 화면', () => {
  it('사번을 확인하기 전에는 다 채워도 보고할 수 없다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EquipmentFailureScreen />, {
      fetch: createStubFetch(routes()),
    });

    await screen.findByLabelText(/설비 스캔/);
    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');
    await user.type(screen.getByLabelText(/증상/), '유압 누유');
    await user.click(screen.getByRole('radio', { name: '설비가 멈췄다' }));

    expect(screen.getByRole('button', { name: '고장 보고' })).toBeDisabled();
  });

  it('설비를 고르기 전에는 보고할 수 없다', async () => {
    mount();

    await screen.findByLabelText(/설비 스캔/);

    expect(screen.getByRole('button', { name: '고장 보고' })).toBeDisabled();
  });

  it('스캔한 코드로 설비를 고른다', async () => {
    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');

    await waitFor(() => {
      expect(screen.getByText('PRS-01 프레스 1호기')).toBeInTheDocument();
    });
  });

  it('목록이 도착하기 전에 쏜 코드도 도착한 뒤에 맞춘다', async () => {
    mount();

    scan('PRS-01');

    expect(await screen.findByText('PRS-01 프레스 1호기')).toBeInTheDocument();
    expect(screen.queryByText('PRS-01 설비를 찾지 못했습니다')).not.toBeInTheDocument();
  });

  it('없는 코드를 스캔하면 그렇게 말하고 목록은 그대로 둔다', async () => {
    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('SYN-NONE');

    expect(await screen.findByText('SYN-NONE 설비를 찾지 못했습니다')).toBeInTheDocument();
    expect(screen.getByLabelText('목록에서 고르기')).toBeInTheDocument();
  });

  it('운용 중인 설비만 청한다', async () => {
    const seen: URL[] = [];
    renderWithProviders(
      <SignedIn>
        <EquipmentFailureScreen />
      </SignedIn>,
      {
        fetch: createStubFetch(routes({ seen })),
      },
    );

    await waitFor(() => {
      expect(seen.some((url) => url.pathname === '/mdm/equipments')).toBe(true);
    });
    const url = seen.find((item) => item.pathname === '/mdm/equipments');
    expect(url?.searchParams.get('statusCode')).toBe('IN_SERVICE');
  });

  it('처리 중인 고장이 있으면 알리되 막지 않는다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SignedIn>
        <EquipmentFailureScreen />
      </SignedIn>,
      {
        fetch: createStubFetch(routes({ openBreakdowns: 1 })),
      },
    );
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');

    expect(await screen.findByText('이 설비에 처리 중인 고장 1건')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/증상/), '유압 누유');
    await user.click(screen.getByRole('radio', { name: '설비가 멈췄다' }));

    expect(screen.getByRole('button', { name: '고장 보고' })).toBeEnabled();
  });

  it('증상을 적지 않으면 보고할 수 없다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await user.click(await screen.findByRole('radio', { name: '설비가 멈췄다' }));

    expect(screen.getByRole('button', { name: '고장 보고' })).toBeDisabled();
  });

  it('알림은 기본으로 켜져 있다', async () => {
    mount();

    expect(await screen.findByRole('checkbox', { name: '설비담당에게 알린다' })).toBeChecked();
  });

  it('끊겨 있어도 알림을 끄지 않고 아직 못 갔음을 말한다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    mount();

    expect(await screen.findByRole('checkbox', { name: '설비담당에게 알린다' })).toBeChecked();
    expect(screen.getByText('연결되면 알립니다. 급하면 직접 연락하세요.')).toBeInTheDocument();
  });

  it('멈췄다를 고르면 정지 시각과 비가동 안내를 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await user.click(await screen.findByRole('radio', { name: '설비가 멈췄다' }));

    expect(screen.getByLabelText('정지 시각')).toBeInTheDocument();
    expect(screen.getByText('비가동 실적은 POP에서 따로 입력합니다.')).toBeInTheDocument();
  });

  it('돌지만 이상하다를 고르면 정지 시각을 묻지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await user.click(await screen.findByRole('radio', { name: '돌지만 이상하다' }));

    expect(screen.queryByLabelText('정지 시각')).not.toBeInTheDocument();
  });

  it('멈췄다로 적은 정지 시각은 상태를 바꾸면 함께 지운다', async () => {
    const user = userEvent.setup();
    const sent: Record<string, unknown>[] = [];

    renderWithProviders(
      <SignedIn>
        <EquipmentFailureScreen />
      </SignedIn>,
      {
        fetch: createStubFetch([
          ...routes(),
          {
            match: (request: Request) =>
              new URL(request.url).pathname === '/maintenance/breakdowns' &&
              request.method === 'POST',
            respond: (request: Request) => {
              void request
                .clone()
                .json()
                .then((body: Record<string, unknown>) => {
                  sent.push(body);
                });
              return jsonResponse({ breakdownId: 1 }, { status: 201 });
            },
          },
        ]),
      },
    );
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');
    await user.type(screen.getByLabelText(/증상/), '유압 누유');
    await user.click(screen.getByRole('radio', { name: '설비가 멈췄다' }));
    await user.type(screen.getByLabelText('정지 시각'), '14:20');
    await user.click(screen.getByRole('radio', { name: '돌지만 이상하다' }));
    await user.click(screen.getByRole('button', { name: '고장 보고' }));

    await screen.findByText('고장을 보고했습니다');
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.stoppedAt).toBeNull();
  });

  it('보고하면 큐를 거쳐 계약 경로로 나간다', async () => {
    const user = userEvent.setup();
    const seen: URL[] = [];
    renderWithProviders(
      <SignedIn>
        <EquipmentFailureScreen />
      </SignedIn>,
      {
        fetch: createStubFetch([
          ...routes(),
          {
            match: (request: Request) =>
              new URL(request.url).pathname === '/maintenance/breakdowns' &&
              request.method === 'POST',
            respond: (request: Request) => {
              seen.push(new URL(request.url));
              return jsonResponse({ breakdownId: 1 }, { status: 201 });
            },
          },
        ]),
      },
    );
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');
    await user.type(screen.getByLabelText(/증상/), '유압 누유');
    await user.click(screen.getByRole('radio', { name: '설비가 멈췄다' }));
    await user.click(screen.getByRole('button', { name: '고장 보고' }));

    expect(await screen.findByText('고장을 보고했습니다')).toBeInTheDocument();
    expect(seen.some((url) => url.pathname === '/maintenance/breakdowns')).toBe(true);
  });

  it('큐에 있던 다른 건이 거부돼도 이 보고의 결과로 말한다', async () => {
    const user = userEvent.setup();
    store.set(
      'outbox',
      JSON.stringify([
        {
          id: 'old',
          idempotencyKey: 'old-key',
          method: 'POST',
          path: '/production/results',
          body: {},
          occurredAt: '2026-09-01T00:00:00.000Z',
          confirmation: 'immediate',
        },
      ]),
    );

    renderWithProviders(
      <SignedIn>
        <EquipmentFailureScreen />
      </SignedIn>,
      {
        fetch: createStubFetch([
          ...routes(),
          {
            match: (request: Request) => new URL(request.url).pathname === '/production/results',
            respond: () => jsonResponse({ code: 'CONFLICT' }, { status: 409 }),
          },
          {
            match: (request: Request) =>
              new URL(request.url).pathname === '/maintenance/breakdowns' &&
              request.method === 'POST',
            respond: () => jsonResponse({ breakdownId: 1 }, { status: 201 }),
          },
        ]),
      },
    );
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');
    await user.type(screen.getByLabelText(/증상/), '유압 누유');
    await user.click(screen.getByRole('radio', { name: '설비가 멈췄다' }));
    await user.click(screen.getByRole('button', { name: '고장 보고' }));

    expect(await screen.findByText('고장을 보고했습니다')).toBeInTheDocument();
  });

  it('사진보다 본문을 먼저 담는다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');
    await user.click(screen.getByRole('button', { name: /촬영/ }));
    await screen.findByAltText('찍은 사진');

    await user.type(screen.getByLabelText(/증상/), '유압 누유');
    await user.click(screen.getByRole('radio', { name: '설비가 멈췄다' }));
    await user.click(screen.getByRole('button', { name: '고장 보고' }));

    await waitFor(() => {
      expect(store.get('outbox')).toBeDefined();
    });
    const queued = JSON.parse(store.get('outbox') ?? '[]') as { path: string }[];
    const paths = queued.map((item) => item.path);

    expect(paths[0]).toBe('/maintenance/breakdowns');
    expect(paths[1]).toBe('/maintenance/breakdowns/:breakdownId/attachments');
  });

  it('같은 파일명 세 장도 key 경고 없이 순서대로 보이고 더 찍을 수 없다', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');

    for (let index = 0; index < 3; index += 1) {
      await user.click(screen.getByRole('button', { name: /촬영/ }));
      await waitFor(() => {
        expect(screen.getAllByAltText('찍은 사진')).toHaveLength(index + 1);
      });
    }

    expect(screen.getByRole('button', { name: /촬영/ })).toBeDisabled();
    expect(screen.getByText('사진은 세 장까지 붙일 수 있습니다.')).toBeInTheDocument();
    expect(consoleError.mock.calls.flat().join(' ')).not.toContain('same key');
  });

  it('이미 큐에 쌓인 사진도 한도에 센다', async () => {
    const heavy = 'A'.repeat(5 * 1024 * 1024);
    store.set(
      'outbox',
      JSON.stringify([
        {
          id: 'old',
          idempotencyKey: 'old-key',
          method: 'POST',
          path: '/maintenance/breakdowns/9/attachments',
          body: null,
          file: { fileName: 'old.jpg', mimeType: 'image/jpeg', data: heavy },
          occurredAt: '2026-09-01T00:00:00.000Z',
          confirmation: 'pending',
        },
      ]),
    );

    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /촬영/ })).toBeDisabled();
    });
    expect(
      screen.getByText('보내지 못한 사진이 많아 지금은 더 찍을 수 없습니다.'),
    ).toBeInTheDocument();
  });

  it('설비를 고르기 전에는 찍을 수 없다', async () => {
    mount();

    expect(await screen.findByRole('button', { name: /촬영/ })).toBeDisabled();
  });

  it('담긴 건이 그때의 사번을 들고 있다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');
    await user.type(screen.getByLabelText(/증상/), '유압 누유');
    await user.click(screen.getByRole('radio', { name: '설비가 멈췄다' }));
    await user.click(screen.getByRole('button', { name: '고장 보고' }));

    await waitFor(() => {
      expect(store.get('outbox')).toBeDefined();
    });
    const queued = JSON.parse(store.get('outbox') ?? '[]') as { workerNo?: string }[];

    expect(queued[0]?.workerNo).toBe('900028');
  });

  it('보내지 못하면 담아 두었다고만 말한다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SignedIn>
        <EquipmentFailureScreen />
      </SignedIn>,
      {
        fetch: createStubFetch([
          ...routes(),
          {
            match: (request: Request) =>
              new URL(request.url).pathname === '/maintenance/breakdowns' &&
              request.method === 'POST',
            respond: () => {
              throw new TypeError('Failed to fetch');
            },
          },
        ]),
      },
    );
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');
    await user.type(screen.getByLabelText(/증상/), '유압 누유');
    await user.click(screen.getByRole('radio', { name: '설비가 멈췄다' }));
    await user.click(screen.getByRole('button', { name: '고장 보고' }));

    expect(await screen.findByText('보고를 전송 대기에 넣었습니다')).toBeInTheDocument();
    expect(
      screen.getByText('연결되면 보냅니다. 아직 설비담당에게 가지 않았습니다.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('고장을 보고했습니다')).not.toBeInTheDocument();
  });

  it('서버가 되돌리면 담아 두었다고 하지 않는다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <MemoryRouter>
        <SignedIn>
          <EquipmentFailureScreen />
        </SignedIn>
      </MemoryRouter>,
      {
        fetch: createStubFetch([
          ...routes(),
          {
            match: (request: Request) =>
              new URL(request.url).pathname === '/maintenance/breakdowns' &&
              request.method === 'POST',
            respond: () => jsonResponse({ message: '이미 처리 중인 고장입니다' }, { status: 409 }),
          },
        ]),
      },
    );
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');
    await user.type(screen.getByLabelText(/증상/), '유압 누유');
    await user.click(screen.getByRole('radio', { name: '설비가 멈췄다' }));
    await user.click(screen.getByRole('button', { name: '고장 보고' }));

    expect(await screen.findByText('보고를 전송하지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByText('보고를 전송 대기에 넣었습니다')).not.toBeInTheDocument();
    expect(screen.queryByText('고장을 보고했습니다')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '전송 실패한 기록 보기' })).toBeInTheDocument();
  });
  it('같은 틱에 고장 보고를 세 번 눌러도 한 건만 담긴다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');
    await user.type(screen.getByLabelText(/증상/), '유압 누유');
    await user.click(screen.getByRole('radio', { name: '설비가 멈췄다' }));

    const button = screen.getByRole('button', { name: '고장 보고' });

    button.click();
    button.click();
    button.click();

    await waitFor(() => {
      expect(store.get('outbox')).toBeDefined();
    });

    const queued = JSON.parse(store.get('outbox') ?? '[]') as { path: string }[];

    expect(queued.filter((item) => item.path === '/maintenance/breakdowns')).toHaveLength(1);
  });

  it('담아 두지 못하면 보고되지 않았다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');
    await user.type(screen.getByLabelText(/증상/), '유압 누유');
    await user.click(screen.getByRole('radio', { name: '설비가 멈췄다' }));

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: '고장 보고' }));

    expect(await screen.findByText('보고를 저장하지 못했습니다')).toBeInTheDocument();
    expect(store.get('outbox')).toBeUndefined();
  });

  it('고른 설비의 위치를 보인다', async () => {
    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');

    expect(await screen.findByText('위치 A-01 프레스라인A 1구역')).toBeInTheDocument();
  });

  it('같은 설비의 지난 증상을 눌러 넣을 수 있다', async () => {
    const user = userEvent.setup();
    mount([], { recent: ['유압 누유 · 실린더 하부'] });
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');

    await user.click(await screen.findByRole('button', { name: '유압 누유 · 실린더 하부' }));

    expect(await screen.findByDisplayValue('유압 누유 · 실린더 하부')).toBeInTheDocument();
  });

  it('이 공장의 설비가 아닌 코드를 소리로도 알린다', async () => {
    mount();
    await screen.findByLabelText(/설비 스캔/);

    scan('NOPE-99');

    await screen.findByText('NOPE-99 설비를 찾지 못했습니다');
    expect(tone.played).toBeGreaterThan(0);
  });

  it('보내지 못한 고장 보고가 남아 있으면 결과 화면을 닫아도 상시 알린다', async () => {
    const user = userEvent.setup();
    mount([
      {
        match: (request: Request) =>
          new URL(request.url).pathname === '/maintenance/breakdowns' && request.method === 'POST',
        respond: () => {
          throw new TypeError('Failed to fetch');
        },
      },
    ]);
    await screen.findByLabelText(/설비 스캔/);

    scan('PRS-01');
    await screen.findByText('PRS-01 프레스 1호기');
    await user.type(screen.getByLabelText(/증상/), '유압 누유');
    await user.click(screen.getByRole('radio', { name: '설비가 멈췄다' }));
    await user.click(screen.getByRole('button', { name: '고장 보고' }));

    await screen.findByText(/전송 대기/);
    await user.click(screen.getByRole('button', { name: '다른 고장 보고' }));

    expect(await screen.findByText(/호출이 가지 않았습니다/)).toBeInTheDocument();
    expect(screen.getByText('급하면 직접 연락하세요.')).toBeInTheDocument();
  });
});
