import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor } from '@testing-library/react';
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
