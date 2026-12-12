import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import {
  POLICY_ETAG,
  businessUnitsResponse,
  effectiveResponse,
  enabledListResponse,
  isPolicyDetailPath,
  itemsResponse,
  makeMold,
  makeRatio,
  moldListResponse,
  plantsResponse,
  policyCodeOf,
  policyIdOf,
  processesResponse,
  ratioItems,
  ratioListResponse,
} from './fixtures';
import { ShotConversionScreen } from './screen';
import type { OperationPolicyEffective } from './types';

const t = messages.shotConversion;
const tp = t.preview;

const isPath = (request: Request, path: string): boolean => new URL(request.url).pathname === path;

interface Options {
  reads?: Request[];
  effective?: OperationPolicyEffective;
  effectiveStatus?: number;
  cavity?: number;
}

const routes = (options: Options): StubRoute[] => [
  {
    match: (request) => request.method === 'GET' && isPolicyDetailPath(request),
    respond: (request) =>
      jsonResponse(makeRatio(policyIdOf(request), 0.25), { headers: { ETag: POLICY_ETAG } }),
  },
  {
    match: (request) => isPath(request, '/app/operation-policies/effective'),
    respond: (request) => {
      options.reads?.push(request);

      return options.effectiveStatus === undefined
        ? jsonResponse(options.effective ?? effectiveResponse())
        : jsonResponse({ errors: [] }, { status: options.effectiveStatus });
    },
  },
  {
    match: (request) => isPath(request, '/mdm/molds'),
    respond: () =>
      jsonResponse(moldListResponse([makeMold(7001, 'MLD-0207', options.cavity ?? 4)])),
  },
  {
    match: (request) =>
      isPath(request, '/app/operation-policies') &&
      policyCodeOf(request) === 'SHOT_CONVERSION_ENABLED',
    respond: () => jsonResponse(enabledListResponse()),
  },
  {
    match: (request) => isPath(request, '/app/operation-policies'),
    respond: () => jsonResponse(ratioListResponse(ratioItems)),
  },
  {
    match: (request) => isPath(request, '/mdm/items'),
    respond: () => jsonResponse(itemsResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/processes'),
    respond: () => jsonResponse(processesResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/plants'),
    respond: () => jsonResponse(plantsResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/business-units'),
    respond: () => jsonResponse(businessUnitsResponse()),
  },
];

const renderScreen = (options: Options = {}) =>
  renderWithProviders(
    <SessionProvider>
      <ShotConversionScreen />
    </SessionProvider>,
    { session: null, fetch: createStubFetch(routes(options)) },
  );

const pane = (): HTMLElement => screen.getByRole('dialog', { name: t.board.previewAction });

const only = (requests: readonly Request[], index = 0): Request => {
  const found = requests[index];

  if (found === undefined) throw new Error(`나간 요청이 ${String(index + 1)}건에 못 미칩니다.`);

  return found;
};

type User = ReturnType<typeof userEvent.setup>;

const openPreview = async (user: User): Promise<void> => {
  const filterBox = screen.getByRole('region', { name: t.board.filterLabel });

  await user.click(await within(filterBox).findByRole('button', { name: t.board.previewAction }));
  await screen.findByRole('dialog', { name: t.board.previewAction });
};

const pickItem = async (user: User): Promise<void> => {
  await user.click(within(pane()).getByRole('combobox', { name: tp.itemLabel }));
  await user.click(await screen.findByRole('option', { name: 'ITM-201 · 가상 하우징' }));
};

const pickTool = async (user: User): Promise<void> => {
  await user.click(within(pane()).getByRole('combobox', { name: tp.toolLabel }));
  await user.click(await screen.findByRole('option', { name: /MLD-0207/ }));
};

const ready = async (user: User): Promise<void> => {
  await openPreview(user);
  await pickItem(user);
  await within(pane()).findByText('0.25');
};

describe('W-05-01 ⑤ — 판정을 서버에 묻는다', () => {
  it('비율 코드로 묻는다', async () => {
    const user = userEvent.setup();
    const reads: Request[] = [];

    renderScreen({ reads });
    await ready(user);

    expect(new URL(only(reads).url).searchParams.get('policyCode')).toBe('SHOT_CONVERSION_RATIO');
  });

  it('아무것도 고르지 않으면 묻지 않고 고르라고 말한다', async () => {
    const user = userEvent.setup();
    const reads: Request[] = [];

    renderScreen({ reads });
    await openPreview(user);

    expect(within(pane()).getByText(t.board.previewNeedsInput)).toBeInTheDocument();
    expect(within(pane()).queryByText(tp.unresolvedTitle)).not.toBeInTheDocument();
    expect(reads).toHaveLength(0);
  });

  it('창을 열기 전에는 묻지 않는다', async () => {
    const reads: Request[] = [];

    renderScreen({ reads });
    await screen.findByRole('region', { name: t.board.listLabel });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(reads).toHaveLength(0);
  });

  it('툴을 고르면 그 툴의 공장과 공장의 사업장으로 묻는다', async () => {
    const user = userEvent.setup();
    const reads: Request[] = [];

    renderScreen({ reads });
    await openPreview(user);
    await pickTool(user);

    await waitFor(() => {
      const last = new URL(only(reads, reads.length - 1).url).searchParams;
      expect(last.get('plantId')).toBe('11');
      expect(last.get('businessUnitId')).toBe('1');
    });
  });

  it('고른 축을 그대로 싣는다', async () => {
    const user = userEvent.setup();
    const reads: Request[] = [];

    renderScreen({ reads });
    await openPreview(user);
    await pickItem(user);

    await waitFor(() => expect(reads.length).toBeGreaterThan(0));
    expect(new URL(only(reads, reads.length - 1).url).searchParams.get('itemId')).toBe('21');
  });

  it('어느 축으로 맞았는지 함께 보인다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await ready(user);

    expect(within(pane()).getByText(tp.matchedBy('품목'))).toBeInTheDocument();
  });
});

describe('W-05-01 ⑤ — 적용 정책이 없으면', () => {
  it('환산 불가라고 말하고 계산하지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen({ effective: effectiveResponse({ resolved: false, valueNumeric: null }) });
    await openPreview(user);
    await pickItem(user);

    expect(await within(pane()).findByText(tp.unresolvedTitle)).toBeInTheDocument();

    await user.type(within(pane()).getByRole('textbox', { name: tp.quantityLabel }), '500');

    expect(within(pane()).queryByText(tp.shotLabel)).not.toBeInTheDocument();
  });

  it('값이 실려 와도 맞지 않았다면 쓰지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen({ effective: effectiveResponse({ resolved: false, valueNumeric: 1 }) });
    await openPreview(user);
    await pickItem(user);

    expect(await within(pane()).findByText(tp.unresolvedTitle)).toBeInTheDocument();
  });
});

describe('W-05-01 ⑤ — 타발수를 센다', () => {
  it('수량을 넣으면 셈을 그대로 보인다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await ready(user);

    await user.type(within(pane()).getByRole('textbox', { name: tp.quantityLabel }), '500');

    expect(within(pane()).getByText(tp.shotCount(125))).toBeInTheDocument();
    expect(within(pane()).getByText(/500 × 0.25 = 125/)).toBeInTheDocument();
  });

  it('수량을 넣기 전에는 넣으라고 말한다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await ready(user);

    expect(within(pane()).getByText(tp.needsQuantity)).toBeInTheDocument();
  });

  it('수량이 수가 아니면 그렇게 말한다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await ready(user);

    await user.type(within(pane()).getByRole('textbox', { name: tp.quantityLabel }), '오백');

    expect(within(pane()).getByText(tp.quantityNumber)).toBeInTheDocument();
  });
});

describe('W-05-01 ⑤ — 캐비티 수', () => {
  it('툴을 고르면 캐비티 수를 보인다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await openPreview(user);
    await pickTool(user);

    expect(await within(pane()).findByText('4')).toBeInTheDocument();
    expect(within(pane()).getByRole('button', { name: tp.cavitySource })).toBeInTheDocument();
  });

  it('툴을 고르기 전에는 고르라고만 말한다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await ready(user);

    expect(within(pane()).getByText(tp.cavityNeedsTool)).toBeInTheDocument();
  });

  it('캐비티 수와 비율이 어긋나면 기대값을 담아 알린다', async () => {
    const user = userEvent.setup();

    renderScreen({ cavity: 2 });
    await openPreview(user);
    await pickTool(user);

    expect(await within(pane()).findByText(tp.cavityMismatch(2, '0.5'))).toBeInTheDocument();
  });

  it('맞으면 알리지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen({ cavity: 4 });
    await openPreview(user);
    await pickTool(user);

    expect(await within(pane()).findByText('4')).toBeInTheDocument();
    expect(within(pane()).queryByText(tp.cavityMismatch(4, '0.25'))).not.toBeInTheDocument();
  });
});

describe('W-05-01 ⑤ — 판정을 받지 못하면', () => {
  it('그 사실을 말하고 계산하지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen({ effectiveStatus: 500 });
    await openPreview(user);
    await pickItem(user);

    expect(await within(pane()).findByText(tp.loadFailed)).toBeInTheDocument();
    expect(within(pane()).queryByText(tp.unresolvedTitle)).not.toBeInTheDocument();
  });
});
