import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSearchParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  itemFixtures,
  locationFixtures,
  reasonCodeValueFixtures,
  shortageFixtures,
  uomFixtures,
  warehouseFixtures,
  workOrderFixtures,
} from './fixtures';
import { materialIssueRequestKeys } from './queries';
import { MaterialIssueRequestForm, readPrefill } from './screen';
import { HEADER_FORM_FIELDS } from './validation';
import { SessionProvider } from '../../patterns/session';

const t = messages.materialIssueRequest;

const FormUnderTest = () => {
  const [params] = useSearchParams();
  return <MaterialIssueRequestForm prefill={readPrefill(params)} onClose={() => {}} />;
};

const pickWorkOrder = async (
  user: ReturnType<typeof userEvent.setup>,
  workOrderNo: string,
): Promise<void> => {
  await user.click(screen.getByLabelText(t.formFields.workOrder));
  await user.click(
    await screen.findByRole('option', {
      name: new RegExp(`^${workOrderNo}( ·|$)`),
    }),
  );
};

const confirmPublish = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  const dialog = await screen.findByRole('dialog', { name: t.confirm.title });
  await user.click(within(dialog).getByRole('button', { name: t.confirm.submit }));
};

const WORK_ORDER = workOrderFixtures[0]!;
const WORK_ORDER_LABEL = WORK_ORDER.workOrderNo;

const SECOND_WORK_ORDER = workOrderFixtures[1]!;
const SECOND_WORK_ORDER_LABEL = SECOND_WORK_ORDER.workOrderNo;

const pageOf = (items: readonly unknown[]) => ({
  page: 1,
  size: items.length,
  total: items.length,
});

interface PostCapture {
  keys: string[];
}

const SERVER_ERROR = (): Response => jsonResponse({ message: '합성 서버 오류' }, { status: 500 });

const fieldRejection = (field: string, message: string) => (): Response =>
  jsonResponse({ errors: [{ scope: 'field', field, code: 'INVALID', message }] }, { status: 400 });

const routesFor = (
  capture: PostCapture,
  respondToPost: () => Response = SERVER_ERROR,
): StubRoute[] => {
  const get = (pathname: string, body: unknown): StubRoute => ({
    match: (request) => request.method === 'GET' && new URL(request.url).pathname === pathname,
    respond: () => jsonResponse(body),
  });

  return [
    get('/production/work-orders', {
      items: [WORK_ORDER, SECOND_WORK_ORDER],
      page: pageOf([WORK_ORDER, SECOND_WORK_ORDER]),
    }),
    get('/mdm/warehouses', { items: warehouseFixtures, page: pageOf(warehouseFixtures) }),
    get('/mdm/locations', { items: locationFixtures, page: pageOf(locationFixtures) }),
    get('/mdm/locations/7301', {
      location: locationFixtures[0],
      editability: { editableFields: [], readOnlyFields: [] },
    }),
    get('/mdm/items', { items: itemFixtures, page: pageOf(itemFixtures) }),
    {
      match: (request) =>
        request.method === 'GET' && /^\/mdm\/items\/\d+$/.test(new URL(request.url).pathname),
      respond: (request) => {
        const itemId = Number(new URL(request.url).pathname.split('/').at(-1));
        const item = itemFixtures.find((fixture) => fixture.itemId === itemId);

        return item === undefined
          ? jsonResponse({ message: '합성 없음' }, { status: 404 })
          : jsonResponse({
              item: { ...item, isActive: true },
              editability: { editableFields: [], readOnlyFields: [] },
            });
      },
    },
    get('/mdm/uoms', { items: uomFixtures, page: pageOf(uomFixtures) }),
    get('/mdm/code-values', {
      items: reasonCodeValueFixtures,
      page: pageOf(reasonCodeValueFixtures),
    }),
    get('/logistics/material-issue-requests/shortage', { items: shortageFixtures }),
    get('/logistics/material-issue-requests', { items: [], page: pageOf([]) }),
    {
      match: (request) =>
        request.method === 'POST' &&
        new URL(request.url).pathname === '/logistics/material-issue-requests',
      respond: (request) => {
        capture.keys.push(request.headers.get('Idempotency-Key') ?? '');

        return respondToPost();
      },
    },
  ];
};

const routesWithoutShortage = (): StubRoute[] =>
  routesFor({ keys: [] }).filter(
    (route) =>
      !route.match(
        new Request('http://api.test/logistics/material-issue-requests/shortage?workOrderId=7101'),
      ),
  );

const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

type User = ReturnType<typeof userEvent.setup>;

const selectWorkOrder = async (user: User): Promise<void> => {
  await pickWorkOrder(user, WORK_ORDER_LABEL);

  await user.click(screen.getByLabelText(t.formFields.warehouse));
  await user.click(await screen.findByRole('option', { name: /SAMPLE-WH-01/ }));
  await user.click(screen.getByLabelText(t.formFields.destinationLocation));
  await user.click(await screen.findByRole('option', { name: /SAMPLE-LOC-01/ }));

  await waitFor(() => {
    expect(screen.getByLabelText(t.formFields.destinationLocation)).toHaveTextContent(
      'SAMPLE-LOC-01',
    );
  });
};

const loadShortage = async (user: User): Promise<void> => {
  await user.click(screen.getByRole('button', { name: t.actions.loadShortage }));

  await waitFor(() => {
    expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(1))).toHaveValue('80');
  });
};

const useFrozenClock = (): void => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 8, 1, 0, 12, 30));
  });

  afterEach(() => {
    vi.useRealTimers();
  });
};

describe('발행 배선 — 같은 제출을 두 번 시도하면 같은 멱등 키가 나간다 (D-5)', () => {
  useFrozenClock();

  it('실패 뒤 아무것도 고치지 않고 다시 누르면 같은 키가 나간다', async () => {
    const capture: PostCapture = { keys: [] };
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch(routesFor(capture)),
      },
    );

    await selectWorkOrder(user);
    await loadShortage(user);

    await user.click(screen.getAllByRole('radio')[0]!);

    const publishButton = screen.getByRole('button', { name: t.actions.publish });

    await waitFor(() => {
      expect(publishButton).toBeEnabled();
    });

    await user.click(publishButton);
    await confirmPublish(user);

    await waitFor(() => {
      expect(capture.keys).toHaveLength(1);
    });
    await waitFor(() => {
      expect(publishButton).toBeEnabled();
    });

    vi.setSystemTime(new Date(2026, 8, 1, 0, 14, 0));

    await user.click(screen.getAllByRole('radio')[1]!);
    await user.click(screen.getAllByRole('radio')[0]!);

    await user.click(publishButton);
    await confirmPublish(user);

    await waitFor(() => {
      expect(capture.keys).toHaveLength(2);
    });

    expect(capture.keys[0]).toBeTruthy();
    expect(capture.keys[1]).toBe(capture.keys[0]);
  });

  it('진입 직후에는 도착 위치 오류가 서지 않는다 — 아직 아무 일도 하지 않았다', () => {
    renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch(routesFor({ keys: [] })),
      },
    );

    expect(screen.queryByText(t.errors.destinationRequired)).not.toBeInTheDocument();
  });

  it('창고를 바꿔 화면이 도착 위치를 비워도 그 칸이 붉어지지 않는다', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch(routesFor({ keys: [] })),
      },
    );

    await selectWorkOrder(user);

    await user.click(screen.getByLabelText(t.formFields.warehouse));
    await user.click(await screen.findByRole('option', { name: 'SAMPLE-WH-02 · 합성 부품창고' }));

    await waitFor(() => {
      expect(screen.getByLabelText(t.formFields.destinationLocation)).not.toHaveTextContent(
        'SAMPLE-LOC-01',
      );
    });

    expect(screen.queryByText(t.errors.destinationRequired)).not.toBeInTheDocument();

    expect(screen.getByRole('button', { name: t.actions.publish })).toBeDisabled();
    expect(screen.getByText(t.actionReasons.noDestination)).toBeInTheDocument();
  });
});

describe('도착 위치 선택지', () => {
  it('사용 중지된 위치는 고를 수 없다', async () => {
    const locations = [
      ...locationFixtures,
      {
        locationId: 7308,
        warehouseId: 7201,
        locationCode: 'SAMPLE-LOC-08',
        locationName: '합성 중지 위치',
        isActive: false,
      },
    ];
    const user = userEvent.setup();

    renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch([
          {
            match: (request) => new URL(request.url).pathname === '/mdm/locations',
            respond: () => jsonResponse({ items: locations, page: pageOf(locations) }),
          },
          ...routesFor({ keys: [] }),
        ]),
      },
    );

    await pickWorkOrder(user, WORK_ORDER_LABEL);
    await user.click(screen.getByLabelText(t.formFields.warehouse));
    await user.click(await screen.findByRole('option', { name: /SAMPLE-WH-01/ }));
    await user.click(screen.getByLabelText(t.formFields.destinationLocation));

    expect(await screen.findByRole('option', { name: /SAMPLE-LOC-01/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /SAMPLE-LOC-08/ })).toBeNull();
  });
});

describe('거부가 침묵하지 않는다 — 아는 이름마다 문구가 선다 (M-1)', () => {
  useFrozenClock();

  for (const field of HEADER_FORM_FIELDS) {
    it(`400 의 field 가 ${field} 여도 서버 문구가 화면에 선다`, async () => {
      const message = `합성 거부 문구 ${field}`;
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      renderWithProviders(
        <SessionProvider>
          <FormUnderTest />
        </SessionProvider>,
        {
          session: null,
          fetch: createStubFetch(routesFor({ keys: [] }, fieldRejection(field, message))),
        },
      );

      await selectWorkOrder(user);
      await loadShortage(user);
      await user.click(screen.getAllByRole('radio')[0]!);

      const publishButton = screen.getByRole('button', { name: t.actions.publish });

      await waitFor(() => {
        expect(publishButton).toBeEnabled();
      });

      await user.click(publishButton);
      await confirmPublish(user);

      await waitFor(() => {
        expect(screen.getAllByText(message).length).toBeGreaterThan(0);
      });
    });
  }
});

describe('불러오기 재실행 배선 — 서버 값이 같아도 누름이 반영된다 (D-6)', () => {
  useFrozenClock();

  it('고쳐 둔 요청 수량이 다시 부족량으로 선다', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch(routesFor({ keys: [] })),
      },
    );

    await selectWorkOrder(user);
    await loadShortage(user);

    const requestedQty = screen.getByLabelText(t.lineTable.requestedQtyLabel(1));

    await user.clear(requestedQty);
    await user.type(requestedQty, '999');

    expect(requestedQty).toHaveValue('999');

    await user.click(screen.getByRole('button', { name: t.actions.loadShortage }));

    await waitFor(() => {
      expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(1))).toHaveValue('80');
    });
  });

  it('누르지 않은 배경 재조회는 친 수량을 되돌리지 않는다', async () => {
    let call = 0;
    const changingShortage: StubRoute = {
      match: (request) =>
        request.method === 'GET' &&
        new URL(request.url).pathname === '/logistics/material-issue-requests/shortage',
      respond: () => {
        call += 1;

        return jsonResponse({
          items: shortageFixtures.map((row, index) =>
            index === 0 ? { ...row, shortageQty: call === 1 ? 80 : 55 } : row,
          ),
        });
      },
    };

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { queryClient } = renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch([changingShortage, ...routesWithoutShortage()]),
      },
    );

    await selectWorkOrder(user);
    await loadShortage(user);

    const requestedQty = screen.getByLabelText(t.lineTable.requestedQtyLabel(1));

    await user.clear(requestedQty);
    await user.type(requestedQty, '999');

    vi.setSystemTime(new Date(2026, 8, 1, 0, 20, 0));

    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: materialIssueRequestKeys.shortage(7101),
      });
    });

    expect(call).toBe(2);

    await settle();

    expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(1))).toHaveValue('999');
  });

  it('불러오기가 실패한 뒤 배경 재조회가 편집을 덮지 않는다', async () => {
    let call = 0;
    const flakyShortage: StubRoute = {
      match: (request) =>
        request.method === 'GET' &&
        new URL(request.url).pathname === '/logistics/material-issue-requests/shortage',
      respond: () => {
        call += 1;

        if (call === 2) return jsonResponse({ message: '합성 서버 오류' }, { status: 500 });

        return jsonResponse({
          items: shortageFixtures.map((row, index) =>
            index === 0 ? { ...row, shortageQty: call === 1 ? 80 : 55 } : row,
          ),
        });
      },
    };

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { queryClient } = renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch([flakyShortage, ...routesWithoutShortage()]),
      },
    );

    await selectWorkOrder(user);
    await loadShortage(user);

    const requestedQty = screen.getByLabelText(t.lineTable.requestedQtyLabel(1));

    await user.clear(requestedQty);
    await user.type(requestedQty, '999');

    await user.click(screen.getByRole('button', { name: t.actions.loadShortage }));

    await waitFor(() => {
      expect(call).toBe(2);
    });
    await settle();

    expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(1))).toHaveValue('999');

    vi.setSystemTime(new Date(2026, 8, 1, 0, 20, 0));

    await act(async () => {
      await queryClient.refetchQueries({ queryKey: materialIssueRequestKeys.shortage(7101) });
    });

    expect(call).toBe(3);
    await settle();

    expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(1))).toHaveValue('999');
  });

  it('서버 값이 달라져 있으면 재실행이 그 새 값을 반영한다 — 옛 캐시가 아니다', async () => {
    let call = 0;
    const changingShortage: StubRoute = {
      match: (request) =>
        request.method === 'GET' &&
        new URL(request.url).pathname === '/logistics/material-issue-requests/shortage',
      respond: () => {
        call += 1;

        return jsonResponse({
          items: shortageFixtures.map((row, index) =>
            index === 0 ? { ...row, shortageQty: call === 1 ? 80 : 55 } : row,
          ),
        });
      },
    };

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch([changingShortage, ...routesWithoutShortage()]),
      },
    );

    await selectWorkOrder(user);
    await loadShortage(user);

    await user.click(screen.getByRole('button', { name: t.actions.loadShortage }));

    await waitFor(() => {
      expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(1))).toHaveValue('55');
    });
  });

  it('불러오기가 도는 중에 대상을 바꾸면 새 대상의 줄이 서지 않는다', async () => {
    const shortageCalls: string[] = [];
    let releaseFirstLoad = (): void => undefined;
    const firstLoad = new Promise<void>((resolve) => {
      releaseFirstLoad = resolve;
    });
    const base = createStubFetch(routesWithoutShortage());

    const gatedFetch: StubFetch = async (request) => {
      const url = new URL(request.url);

      if (
        request.method === 'GET' &&
        url.pathname === '/logistics/material-issue-requests/shortage'
      ) {
        const workOrderId = url.searchParams.get('workOrderId') ?? '';

        shortageCalls.push(workOrderId);

        if (workOrderId === '7101') await firstLoad;

        return jsonResponse({
          items: [{ ...shortageFixtures[0]!, shortageQty: workOrderId === '7101' ? 80 : 11 }],
        });
      }

      return base(request);
    };

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: gatedFetch,
      },
    );

    await selectWorkOrder(user);
    await user.click(screen.getByRole('button', { name: t.actions.loadShortage }));

    await waitFor(() => {
      expect(shortageCalls).toEqual(['7101']);
    });

    await pickWorkOrder(user, SECOND_WORK_ORDER_LABEL);

    releaseFirstLoad();
    await settle();

    expect(screen.getByText(t.empty.noLinesTitle)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.lineTable.requestedQtyLabel(1))).not.toBeInTheDocument();
  });

  it('손으로 더한 줄은 재실행에도 남는다', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch(routesFor({ keys: [] })),
      },
    );

    await selectWorkOrder(user);
    await loadShortage(user);

    await user.click(screen.getByRole('button', { name: t.actions.addLine }));

    await waitFor(() => {
      expect(screen.getByLabelText(t.lineTable.itemLabel(4))).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: t.actions.loadShortage }));

    await waitFor(() => {
      expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(1))).toHaveValue('80');
    });

    expect(screen.getByLabelText(t.lineTable.itemLabel(4))).toBeInTheDocument();
  });
});

describe('BOM 유래 줄의 품목 이름 — 품목 목록 한 쪽에 없어도 선다', () => {
  it('품목 목록 첫 쪽에 없는 BOM 품목도 상세로 푼 이름이 서고, 없는 품목만 알 수 없음이다', async () => {
    const user = userEvent.setup();
    const listRequest = new Request('http://api.test/mdm/items?includeInactive=true');
    const missingItemId = shortageFixtures[2]!.itemId;
    const routes: StubRoute[] = [
      {
        match: (request) =>
          request.method === 'GET' &&
          new URL(request.url).pathname === `/mdm/items/${String(missingItemId)}`,
        respond: () => jsonResponse({ message: '합성 없음' }, { status: 404 }),
      },
      ...routesFor({ keys: [] }).map((route) =>
        route.match(listRequest)
          ? {
              ...route,
              respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 5000 } }),
            }
          : route,
      ),
    ];

    renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch(routes),
      },
    );

    await selectWorkOrder(user);
    await loadShortage(user);

    await waitFor(() => {
      expect(screen.getByText('SAMPLE-ITEM-01 · 합성 품목 가')).toBeInTheDocument();
    });
    expect(screen.getByText('SAMPLE-ITEM-02 · 합성 품목 나')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(messages.common.reference.unknown)).toBeInTheDocument();
    });
  });
});

it('대상을 바꾸면 앞 작업지시에서 직접 고른 도착 위치를 비운다', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <SessionProvider>
      <FormUnderTest />
    </SessionProvider>,
    {
      session: null,
      fetch: createStubFetch(routesFor({ keys: [] })),
    },
  );
  await selectWorkOrder(user);
  await pickWorkOrder(user, SECOND_WORK_ORDER_LABEL);
  await waitFor(() =>
    expect(screen.getByLabelText(t.formFields.destinationLocation)).not.toHaveTextContent(
      'SAMPLE-LOC-01',
    ),
  );
});

describe('BOM 소요량 불러오기 — 끝난 W/O 빼기 · 0줄 알림', () => {
  it('W/O 선택지는 끝난 W/O(완료 · 마감 · 취소)를 빼고 묻는다', async () => {
    const urls: string[] = [];
    const routes = routesFor({ keys: [] });
    renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch([
          {
            match: (request) => {
              const url = new URL(request.url);
              if (url.pathname === '/production/work-orders') urls.push(url.search);
              return false;
            },
            respond: () => jsonResponse({}),
          },
          ...routes,
        ]),
      },
    );

    const user = userEvent.setup();
    await user.click(screen.getByLabelText(t.formFields.workOrder));
    await screen.findByRole('option', { name: new RegExp(`^${WORK_ORDER_LABEL}`) });
    const statusCode = new URLSearchParams(urls[0]).get('statusCode') ?? '';
    expect(statusCode.split(',')).toEqual([
      'PLANNED',
      'CONFIRMED',
      'RELEASED',
      'IN_PROGRESS',
      'SUSPENDED',
    ]);
  });

  it('불러온 BOM 자재가 0줄이면 빈 표가 그렇다고 말한다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SessionProvider>
        <FormUnderTest />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch([
          {
            match: (request) =>
              new URL(request.url).pathname === '/logistics/material-issue-requests/shortage',
            respond: () => jsonResponse({ items: [] }),
          },
          ...routesWithoutShortage(),
        ]),
      },
    );

    await pickWorkOrder(user, WORK_ORDER_LABEL);
    expect(screen.getByText(t.empty.noLinesTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.loadShortage }));

    expect(await screen.findByText(t.empty.noBomLinesTitle)).toBeInTheDocument();
  });
});
