import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { useWorkerSession } from '../../patterns/worker-session';
import { RepairRoundtripScreen } from './screen';

const store = vi.hoisted(() => new Map<string, string>());
const tone = vi.hoisted(() => ({ played: 0 }));

vi.mock('../../patterns/error-tone', () => ({
  playErrorTone: () => {
    tone.played += 1;
  },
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

const SCANNED = 'PLOT-2026-0805-0031-D';

const page = { page: 0, size: 20, totalElements: 0, totalPages: 1 };

const lot = {
  lotId: 4,
  lotNo: SCANNED,
  itemId: 31,
  lotTypeCode: 'PRODUCT',
  plantId: 1,
  initialQty: 200,
  uomId: 9,
  sourceTypeCode: 'PRODUCTION',
  sourceId: 1,
  statusCode: 'DEFECTIVE',
};

const defect = {
  defectRecordId: 501,
  workOrderId: 88,
  lotId: 4,
  defectCodeId: 12,
  defectQty: 40,
  uomId: 9,
  occurrenceProcessId: 3,
  detectionProcessId: 4,
  detectedAt: '2026-08-12T10:22:00+09:00',
};

const defectCodes = [
  { defectCodeId: 12, defectCode: 'EXT-002', defectName: '외관 스크래치', isActive: true },
  { defectCodeId: 13, defectCode: 'DIM-004', defectName: '치수 초과', isActive: true },
];

const execution = {
  repairExecutionId: 1001,
  defectRecordId: 501,
  startedAt: '2026-09-01T08:14:00+09:00',
  repairQty: 20,
  uomId: 9,
};

interface Options {
  defects?: unknown[];
  codesGate?: Promise<void>;
  codesStatus?: number;
  open?: unknown[];
  openAll?: unknown[];
  defectsStatus?: number;
}

const routes = (options: Options = {}): StubRoute[] => [
  {
    match: (request) => new URL(request.url).pathname === '/trace/lots',
    respond: () => jsonResponse({ items: [lot], page }),
  },
  {
    match: (request) => new URL(request.url).pathname === '/mdm/items/31',
    respond: () => jsonResponse({ item: { itemCode: 'ABC-123', itemName: '하우징' } }),
  },
  {
    match: (request) => new URL(request.url).pathname === '/mdm/uoms',
    respond: () => jsonResponse({ items: [{ uomId: 9, uomCode: 'EA' }], page }),
  },
  {
    match: (request) => new URL(request.url).pathname === '/quality/defect-codes',
    respond: async () => {
      await options.codesGate;

      return options.codesStatus === undefined
        ? jsonResponse({ items: defectCodes, page })
        : jsonResponse({ message: '실패' }, { status: options.codesStatus });
    },
  },
  {
    match: (request) => new URL(request.url).pathname === '/quality/defect-records',
    respond: () =>
      options.defectsStatus === undefined
        ? jsonResponse({ items: options.defects ?? [defect], page })
        : jsonResponse({ message: '실패' }, { status: options.defectsStatus }),
  },
  {
    match: (request) =>
      new URL(request.url).pathname === '/production/repair-executions' && request.method === 'GET',
    respond: (request) => {
      const lotId = new URL(request.url).searchParams.get('lotId');

      return jsonResponse({
        items: lotId === null ? (options.openAll ?? options.open ?? []) : (options.open ?? []),
        page,
      });
    },
  },
];

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) {
      signIn({ workerNo: '900028', workerName: '김철수' });
    }
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const mount = (extra: StubRoute[] = [], options: Options = {}) =>
  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <RepairRoundtripScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: createStubFetch([...extra, ...routes(options)]) },
  );

const scan = (code: string) => {
  const field = screen.getByLabelText(/불량 LOT 스캔/) as HTMLInputElement;
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, code);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

const setOnline = (value: boolean) => {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true });
};

beforeEach(() => {
  store.clear();
  setOnline(true);
  tone.played = 0;
});

afterEach(() => {
  setOnline(true);
});

const OTHER_LOT_NO = 'PLOT-2026-0805-0099-D';

describe('수리 왕복 스캔 화면', () => {
  it('연결이 없으면 진입을 막고 스캔 자리를 열지 않는다', async () => {
    setOnline(false);
    mount();

    expect(await screen.findByText('연결이 있어야 할 수 있습니다')).toBeTruthy();
    expect(screen.queryByLabelText(/불량 LOT 스캔/)).toBeNull();
  });

  it('불량이 없으면 불량 LOT이 아니라고 말하고 조회한 창의 길이를 함께 말한다', async () => {
    mount([], { defects: [] });

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);

    expect(await screen.findByText(/불량 판정된 LOT이 아닙니다 — 읽은 값 /)).toBeTruthy();
    expect(screen.getByText('최근 180일 안에서 찾았습니다')).toBeTruthy();
  });

  it('불량 조회가 실패한 것을 불량 없음으로 말하지 않는다', async () => {
    mount([], { defectsStatus: 500 });

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);

    expect(await screen.findByText(messages.httpError.loadServer)).toBeTruthy();
    expect(screen.queryByText(/불량 판정된 LOT이 아닙니다 — 읽은 값 /)).toBeNull();
  });

  it('불량을 찾으면 LOT과 품목과 불량 수량을 보인다', async () => {
    mount();

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);

    expect(await screen.findByText('불량 40 EA')).toBeTruthy();
    expect(screen.getByText('ABC-123')).toBeTruthy();
  });

  it('이미 열린 수리 건이 있으면 투입을 막고 그 사실을 말한다', async () => {
    mount([], { open: [execution] });

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);

    expect(await screen.findByText('이미 수리 투입되었습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '투입 등록' }).hasAttribute('disabled')).toBe(true);
  });

  it('수리 수량이 불량 수량을 넘으면 투입을 막는다', async () => {
    const user = userEvent.setup();
    mount();

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');

    await user.type(screen.getByLabelText(/수리 수량/), '41');

    expect(await screen.findByText('수리 수량은 불량 수량 40을(를) 넘을 수 없습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '투입 등록' }).hasAttribute('disabled')).toBe(true);
  });

  it('다시 읽어 고른 불량이 풀리면 숫자판과 아래 여백이 함께 걷힌다', async () => {
    const user = userEvent.setup();
    mount();

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');

    await user.click(screen.getByLabelText(/수리 수량/));

    expect(await screen.findByRole('button', { name: '7' })).toBeTruthy();
    expect(document.querySelector('.docked-pad-open')).not.toBeNull();

    scan(SCANNED);

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: '7' })).toBeNull();
    });
    expect(document.querySelector('.docked-pad-open')).toBeNull();
  });

  it('투입은 사번과 멱등키를 실어 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([
      {
        match: (request) =>
          new URL(request.url).pathname === '/production/repair-executions' &&
          request.method === 'POST',
        respond: (request) => {
          seen.push(request.clone());
          return jsonResponse({ ...execution, repairQty: 20 }, { status: 201 });
        },
      },
    ]);

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');

    await user.type(screen.getByLabelText(/수리 수량/), '20');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(seen[0]?.headers.get('X-Worker-No')).toBe('900028');
    expect(seen[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(await screen.findByText('수리 투입을 기록했습니다')).toBeTruthy();
  });

  it('투입을 다시 시도해도 같은 멱등키로 간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    let reachable = false;
    mount([
      {
        match: (request) =>
          new URL(request.url).pathname === '/production/repair-executions' &&
          request.method === 'POST',
        respond: (request) => {
          seen.push(request.clone());

          if (!reachable) {
            throw new TypeError('Failed to fetch');
          }

          return jsonResponse({ ...execution, repairQty: 20 }, { status: 201 });
        },
      },
    ]);

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');

    await user.type(screen.getByLabelText(/수리 수량/), '20');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    reachable = true;
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(2);
    });
    expect(seen[1]?.headers.get('Idempotency-Key')).toBe(seen[0]?.headers.get('Idempotency-Key'));
    expect(await screen.findByText('수리 투입을 기록했습니다')).toBeTruthy();
  });

  it('투입에 성공한 뒤 다시 적으면 새 멱등키로 간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([
      {
        match: (request) =>
          new URL(request.url).pathname === '/production/repair-executions' &&
          request.method === 'POST',
        respond: (request) => {
          seen.push(request.clone());
          return jsonResponse({ ...execution, repairQty: 20 }, { status: 201 });
        },
      },
    ]);

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');
    await user.type(screen.getByLabelText(/수리 수량/), '20');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    await screen.findByText('수리 투입을 기록했습니다');
    scan(SCANNED);
    await screen.findByText('불량 40 EA');
    await user.type(screen.getByLabelText(/수리 수량/), '20');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(2);
    });
    expect(seen[1]?.headers.get('Idempotency-Key')).not.toBe(
      seen[0]?.headers.get('Idempotency-Key'),
    );
  });

  it('다른 불량 건을 고르면 새 멱등키로 간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const other = { ...defect, defectRecordId: 502, defectQty: 30 };
    mount(
      [
        {
          match: (request) =>
            new URL(request.url).pathname === '/production/repair-executions' &&
            request.method === 'POST',
          respond: (request) => {
            seen.push(request.clone());
            throw new TypeError('Failed to fetch');
          },
        },
      ],
      { defects: [defect, other] },
    );

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);

    const picks = await screen.findAllByRole('button', { name: /불량 \d+ EA/ });

    await user.click(picks[0] as HTMLElement);
    await user.type(await screen.findByLabelText(/수리 수량/), '20');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    await user.click(screen.getAllByRole('button', { name: /불량 \d+ EA/ })[1] as HTMLElement);
    await user.type(await screen.findByLabelText(/수리 수량/), '20');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(2);
    });
    expect(seen[1]?.headers.get('Idempotency-Key')).not.toBe(
      seen[0]?.headers.get('Idempotency-Key'),
    );
  });

  it('수량을 고쳤다 되돌리면 앞 시도와 같은 멱등키로 간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    let reachable = false;
    mount([
      {
        match: (request) =>
          new URL(request.url).pathname === '/production/repair-executions' &&
          request.method === 'POST',
        respond: (request) => {
          seen.push(request.clone());

          if (!reachable) {
            throw new TypeError('Failed to fetch');
          }

          return jsonResponse({ ...execution, repairQty: 20 }, { status: 201 });
        },
      },
    ]);

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');

    const field = screen.getByLabelText(/수리 수량/);

    await user.type(field, '20');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    await user.type(field, '{backspace}');
    await user.type(field, '0');

    reachable = true;
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(2);
    });
    expect(seen[1]?.headers.get('Idempotency-Key')).toBe(seen[0]?.headers.get('Idempotency-Key'));
  });

  it('같은 수량을 다르게 적어도 같은 멱등키로 간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    let reachable = false;
    mount([
      {
        match: (request) =>
          new URL(request.url).pathname === '/production/repair-executions' &&
          request.method === 'POST',
        respond: (request) => {
          seen.push(request.clone());

          if (!reachable) {
            throw new TypeError('Failed to fetch');
          }

          return jsonResponse({ ...execution, repairQty: 20 }, { status: 201 });
        },
      },
    ]);

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');

    const field = screen.getByLabelText(/수리 수량/);

    await user.type(field, '20');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    await user.type(field, '.0');

    reachable = true;
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(2);
    });
    expect(await seen[1]?.clone().json()).toMatchObject({ repairQty: 20 });
    expect(seen[1]?.headers.get('Idempotency-Key')).toBe(seen[0]?.headers.get('Idempotency-Key'));
  });

  it('수량을 바꾸면 새 멱등키로 간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([
      {
        match: (request) =>
          new URL(request.url).pathname === '/production/repair-executions' &&
          request.method === 'POST',
        respond: (request) => {
          seen.push(request.clone());
          throw new TypeError('Failed to fetch');
        },
      },
    ]);

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');

    const field = screen.getByLabelText(/수리 수량/);

    await user.type(field, '20');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    await user.clear(field);
    await user.type(field, '30');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(2);
    });
    expect(seen[1]?.headers.get('Idempotency-Key')).not.toBe(
      seen[0]?.headers.get('Idempotency-Key'),
    );
  });

  it('결과를 바꾸면 새 멱등키로 간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount(
      [
        {
          match: (request) =>
            new URL(request.url).pathname === '/production/repair-executions/1001:return',
          respond: (request) => {
            seen.push(request.clone());
            throw new TypeError('Failed to fetch');
          },
        },
      ],
      { open: [execution], openAll: [execution] },
    );

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await user.click(await screen.findByRole('tab', { name: '수리 반출' }));
    await user.click(await screen.findByRole('button', { name: '수리 성공' }));
    await user.click(screen.getByRole('button', { name: '반출 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '수리 실패' }));
    await user.click(screen.getByRole('button', { name: '반출 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(2);
    });
    expect(seen[1]?.headers.get('Idempotency-Key')).not.toBe(
      seen[0]?.headers.get('Idempotency-Key'),
    );
  });

  it('다른 수리 건을 고르면 새 멱등키로 간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const other = {
      ...execution,
      repairExecutionId: 1002,
      defectRecordId: 502,
      repairQty: 35,
    };
    mount(
      [
        {
          match: (request) => /\/production\/repair-executions\/\d+:return$/.test(request.url),
          respond: (request) => {
            seen.push(request.clone());
            throw new TypeError('Failed to fetch');
          },
        },
      ],
      { open: [execution, other], openAll: [execution, other] },
    );

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await user.click(await screen.findByRole('tab', { name: '수리 반출' }));

    const picks = await screen.findAllByRole('button', { name: /EA/ });

    await user.click(picks[0] as HTMLElement);
    await user.click(await screen.findByRole('button', { name: '수리 성공' }));
    await user.click(screen.getByRole('button', { name: '반출 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    await user.click(screen.getAllByRole('button', { name: /EA/ })[1] as HTMLElement);
    await user.click(screen.getByRole('button', { name: '반출 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(2);
    });
    expect(new URL(seen[1]?.url ?? '').pathname).not.toBe(new URL(seen[0]?.url ?? '').pathname);
    expect(seen[1]?.headers.get('Idempotency-Key')).not.toBe(
      seen[0]?.headers.get('Idempotency-Key'),
    );
  });

  it('결과를 바꿨다 되돌리면 앞 시도와 같은 멱등키로 간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount(
      [
        {
          match: (request) =>
            new URL(request.url).pathname === '/production/repair-executions/1001:return',
          respond: (request) => {
            seen.push(request.clone());
            throw new TypeError('Failed to fetch');
          },
        },
      ],
      { open: [execution], openAll: [execution] },
    );

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await user.click(await screen.findByRole('tab', { name: '수리 반출' }));
    await user.click(await screen.findByRole('button', { name: '수리 성공' }));
    await user.click(screen.getByRole('button', { name: '반출 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '수리 실패' }));
    await user.click(screen.getByRole('button', { name: '수리 성공' }));
    await user.click(screen.getByRole('button', { name: '반출 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(2);
    });
    expect(seen[1]?.headers.get('Idempotency-Key')).toBe(seen[0]?.headers.get('Idempotency-Key'));
  });

  it('반출을 다시 시도해도 같은 멱등키로 간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    let reachable = false;
    mount(
      [
        {
          match: (request) =>
            new URL(request.url).pathname === '/production/repair-executions/1001:return',
          respond: (request) => {
            seen.push(request.clone());

            if (!reachable) {
              throw new TypeError('Failed to fetch');
            }

            return jsonResponse(execution);
          },
        },
      ],
      { open: [execution], openAll: [execution] },
    );

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await user.click(await screen.findByRole('tab', { name: '수리 반출' }));
    await user.click(await screen.findByRole('button', { name: '수리 성공' }));
    await user.click(screen.getByRole('button', { name: '반출 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    reachable = true;
    await user.click(screen.getByRole('button', { name: '반출 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(2);
    });
    expect(seen[1]?.headers.get('Idempotency-Key')).toBe(seen[0]?.headers.get('Idempotency-Key'));
  });

  it('투입이 실패한 뒤 반출해도 투입의 멱등키를 쓰지 않는다', async () => {
    const user = userEvent.setup();
    const dispatched: Request[] = [];
    const returned: Request[] = [];
    mount(
      [
        {
          match: (request) =>
            new URL(request.url).pathname === '/production/repair-executions' &&
            request.method === 'POST',
          respond: (request) => {
            dispatched.push(request.clone());
            throw new TypeError('Failed to fetch');
          },
        },
        {
          match: (request) =>
            new URL(request.url).pathname === '/production/repair-executions/1001:return',
          respond: (request) => {
            returned.push(request.clone());
            return jsonResponse(execution);
          },
        },
      ],
      { open: [{ ...execution, defectRecordId: 599 }], openAll: [execution] },
    );

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');
    await user.type(screen.getByLabelText(/수리 수량/), '20');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    await waitFor(() => {
      expect(dispatched).toHaveLength(1);
    });

    await user.click(await screen.findByRole('tab', { name: '수리 반출' }));
    await user.click(await screen.findByRole('button', { name: '수리 성공' }));
    await user.click(screen.getByRole('button', { name: '반출 등록' }));

    await waitFor(() => {
      expect(returned).toHaveLength(1);
    });
    expect(returned[0]?.headers.get('Idempotency-Key')).not.toBe(
      dispatched[0]?.headers.get('Idempotency-Key'),
    );
  });

  it('서버가 충돌로 되돌리면 이미 투입된 것으로 말한다', async () => {
    const user = userEvent.setup();
    mount([
      {
        match: (request) =>
          new URL(request.url).pathname === '/production/repair-executions' &&
          request.method === 'POST',
        respond: () => jsonResponse({ message: '이미 열린 수리 건' }, { status: 409 }),
      },
    ]);

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');

    await user.type(screen.getByLabelText(/수리 수량/), '20');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    expect(await screen.findByText('이미 수리 투입되었습니다')).toBeTruthy();
    expect(screen.queryByText('수리 투입을 기록하지 못했습니다. 다시 시도하세요.')).toBeNull();
  });

  it('반출 탭에서 열린 건이 없으면 투입 기록이 없다고 말한다', async () => {
    const user = userEvent.setup();
    mount();

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');

    await user.click(screen.getByRole('tab', { name: '수리 반출' }));

    expect(await screen.findByText('수리 투입 기록이 없습니다')).toBeTruthy();
  });

  it('반출은 고른 결과를 실어 왕복을 닫는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount(
      [
        {
          match: (request) =>
            new URL(request.url).pathname === '/production/repair-executions/1001:return',
          respond: (request) => {
            seen.push(request.clone());
            return jsonResponse({ ...execution, returnedAt: '2026-09-01T11:40:00+09:00' });
          },
        },
      ],
      { open: [execution] },
    );

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await user.click(screen.getByRole('tab', { name: '수리 반출' }));
    await screen.findByRole('button', { name: '수리 실패' });

    await user.click(screen.getByRole('button', { name: '수리 실패' }));
    await user.click(screen.getByRole('button', { name: '반출 등록' }));

    expect(await screen.findByText('수리 반출을 기록했습니다')).toBeTruthy();
    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(((await seen[0]!.json()) as { repairResultCode: string }).repairResultCode).toBe(
      'FAILED',
    );
  });

  it('스캔하지 않았으면 남의 열린 건으로 반출할 수 없다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount(
      [
        {
          match: (request) =>
            new URL(request.url).pathname === '/production/repair-executions/1001:return',
          respond: (request) => {
            seen.push(request.clone());
            return jsonResponse(execution);
          },
        },
      ],
      { open: [], openAll: [execution] },
    );

    await user.click(await screen.findByRole('tab', { name: '수리 반출' }));

    expect(await screen.findByText('수리 중 1건')).toBeTruthy();

    expect(await screen.findByText('불량 LOT 을 먼저 스캔하세요')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '수리 실패' })).toBeNull();
    expect(screen.queryByRole('button', { name: '반출 등록' })).toBeNull();
    expect(seen).toHaveLength(0);
  });

  it('결과를 고르기 전에는 반출할 수 없다', async () => {
    const user = userEvent.setup();
    mount([], { open: [execution] });

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await user.click(screen.getByRole('tab', { name: '수리 반출' }));

    const submit = await screen.findByRole('button', { name: '반출 등록' });

    expect(submit.hasAttribute('disabled')).toBe(true);
  });

  it('재투입을 이 화면이 하지 않는 것을 말한다', async () => {
    const user = userEvent.setup();
    mount([], { open: [execution] });

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await user.click(screen.getByRole('tab', { name: '수리 반출' }));

    expect(
      await screen.findByText('수리한 물건을 다시 투입하는 것은 이 화면에서 하지 않습니다'),
    ).toBeTruthy();
  });

  it('수리 중인 건을 표로 보인다', async () => {
    mount([], { open: [execution] });

    expect(await screen.findByText('수리 중 1건')).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('표에 대리키를 번호로 세우지 않는다', async () => {
    mount([], { open: [execution] });

    await screen.findByText('수리 중 1건');

    expect(screen.queryByRole('columnheader', { name: '수리 번호' })).toBeNull();
    expect(screen.queryByText(String(execution.repairExecutionId))).toBeNull();
  });

  it('하다가 끊기면 스캔한 것을 그대로 두고 저장만 막는다', async () => {
    const user = userEvent.setup();
    mount();

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');
    await user.type(screen.getByLabelText(/수리 수량/), '20');

    setOnline(false);
    window.dispatchEvent(new Event('offline'));

    expect(
      await screen.findByText(
        '연결이 끊겼습니다. 스캔한 것은 그대로 두었으니 연결되면 이어서 하세요.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('불량 40 EA')).toBeTruthy();
    expect(screen.getByRole('button', { name: '투입 등록' })).toBeDisabled();
  });

  it('고르는 불량을 카드로 세워 코드와 수량을 가른다', async () => {
    const other = { ...defect, defectRecordId: 502, defectCodeId: 13, defectQty: 40 };
    mount([], { defects: [defect, other] });

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);

    const pick = await screen.findByRole('button', { name: /EXT-002 외관 스크래치/ });

    expect(pick.querySelector('strong')?.textContent).toBe('EXT-002 외관 스크래치');
    expect(pick.querySelector('p')?.textContent).toContain('불량');
  });

  it('불량 코드와 이름을 확인 카드와 고르는 자리에 함께 보인다', async () => {
    const other = { ...defect, defectRecordId: 502, defectCodeId: 13, defectQty: 40 };
    mount([], { defects: [defect, other] });

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);

    expect(await screen.findByRole('button', { name: /EXT-002 외관 스크래치/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /DIM-004 치수 초과/ })).toBeTruthy();
  });

  it('스캔 칸을 손으로 쳐서 넣을 수 있다', async () => {
    const user = userEvent.setup();
    mount();

    await user.click(await screen.findByRole('button', { name: '직접 입력' }));
    await user.type(screen.getByLabelText(/불량 LOT 스캔/), SCANNED);
    await user.click(screen.getByRole('button', { name: '입력한 값으로 찾기' }));

    expect(await screen.findByText('불량 40 EA')).toBeTruthy();
  });

  it('불량 LOT 이 아닌 것을 소리로도 알린다', async () => {
    mount([], { defects: [] });

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);

    await screen.findByText(/불량 판정된 LOT이 아닙니다 — 읽은 값 /);
    expect(tone.played).toBeGreaterThan(0);
  });

  it('기록한 뒤에도 수리 중 목록이 화면에 남는다', async () => {
    const user = userEvent.setup();
    mount(
      [
        {
          match: (request) =>
            new URL(request.url).pathname === '/production/repair-executions' &&
            request.method === 'POST',
          respond: () => jsonResponse({ ...execution, repairQty: 20 }, { status: 201 }),
        },
      ],
      { openAll: [execution] },
    );

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');
    await user.type(screen.getByLabelText(/수리 수량/), '20');
    await user.click(screen.getByRole('button', { name: '투입 등록' }));

    expect(await screen.findByText('수리 투입을 기록했습니다')).toBeTruthy();
    expect(screen.getByText('수리 중 1건')).toBeTruthy();
    expect(screen.getByLabelText(/불량 LOT 스캔/)).toBeTruthy();
  });

  it('불량 코드 이름표를 받기 전에는 확인할 수 없다고 말하지 않는다', async () => {
    let open = () => {};
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    mount([], { codesGate: gate });

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);

    await screen.findByText('불량 40 EA');
    expect(screen.queryByText('불량 코드를 확인할 수 없습니다')).toBeNull();

    open();

    expect(await screen.findByText('EXT-002 외관 스크래치')).toBeTruthy();
  });

  it('불량 코드를 확인하지 못하면 그 사실을 말한다', async () => {
    mount([], { codesStatus: 500 });

    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);

    expect(await screen.findByText('불량 코드를 확인할 수 없습니다')).toBeTruthy();
  });
  it('이미 읽은 뒤 다른 값을 읽으면 되묻는다', async () => {
    mount();
    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');

    scan(OTHER_LOT_NO);

    expect(await screen.findByRole('button', { name: '그대로 두기' })).toBeTruthy();
    expect(screen.queryAllByText(`${OTHER_LOT_NO} LOT을 찾지 못했습니다`)).toHaveLength(0);
  });

  it('되물은 창에서 새 값을 받으면 그때 대상이 바뀐다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/불량 LOT 스캔/);
    scan(SCANNED);
    await screen.findByText('불량 40 EA');
    scan(OTHER_LOT_NO);

    await user.click(await screen.findByRole('button', { name: '새로 읽은 값으로' }));

    expect(await screen.findAllByText(`${OTHER_LOT_NO} LOT을 찾지 못했습니다`)).not.toHaveLength(0);
  });
});
