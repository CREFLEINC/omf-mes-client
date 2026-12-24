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
  makeEnabled,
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
import type { OperationPolicy } from './types';

const t = messages.shotConversion;

const isPath = (request: Request, path: string): boolean => new URL(request.url).pathname === path;

interface Options {
  writes?: Request[];
  enabled?: OperationPolicy[];
  ratios?: OperationPolicy[];
  enabledStatus?: number;
  writeStatus?: number;
}

const routes = (options: Options): StubRoute[] => [
  {
    match: (request) => request.method === 'GET' && isPolicyDetailPath(request),
    respond: (request) =>
      jsonResponse(makeRatio(policyIdOf(request), 0.25), { headers: { ETag: POLICY_ETAG } }),
  },
  {
    match: (request) =>
      request.method !== 'GET' &&
      new URL(request.url).pathname.startsWith('/app/operation-policies'),
    respond: (request) => {
      options.writes?.push(request);

      return options.writeStatus === undefined
        ? jsonResponse(makeEnabled(8001, true), { status: 201 })
        : jsonResponse({ errors: [] }, { status: options.writeStatus });
    },
  },
  {
    match: (request) =>
      isPath(request, '/app/operation-policies') &&
      policyCodeOf(request) === 'SHOT_CONVERSION_ENABLED',
    respond: () =>
      options.enabledStatus === undefined
        ? jsonResponse(enabledListResponse(options.enabled ?? []))
        : jsonResponse({ errors: [] }, { status: options.enabledStatus }),
  },
  {
    match: (request) => isPath(request, '/app/operation-policies'),
    respond: () => jsonResponse(ratioListResponse(options.ratios ?? ratioItems)),
  },
  {
    match: (request) => isPath(request, '/app/operation-policies/effective'),
    respond: () => jsonResponse(effectiveResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/molds'),
    respond: () => jsonResponse(moldListResponse()),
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

const pane = (): HTMLElement => screen.getByRole('region', { name: t.board.listLabel });
const toggle = (): HTMLElement =>
  within(pane()).getByRole('switch', { name: t.board.enabledLabel });
const unset = (): Promise<HTMLElement> => within(pane()).findByText(t.board.enabledUnset);

const bodyOf = async (request: Request): Promise<Record<string, unknown>> =>
  (await request.clone().json()) as Record<string, unknown>;

const onlyWrite = (writes: readonly Request[]): Request => {
  const [first] = writes;

  if (first === undefined) throw new Error('나간 쓰기가 없습니다.');

  return first;
};

describe('W-05-01 ④ — 사용 여부 조회', () => {
  it('기준일을 싣지 않는다', async () => {
    const reads: Request[] = [];
    const spied: StubRoute[] = [
      {
        match: (request) =>
          isPath(request, '/app/operation-policies') &&
          policyCodeOf(request) === 'SHOT_CONVERSION_ENABLED',
        respond: (request) => {
          reads.push(request);

          return jsonResponse(enabledListResponse());
        },
      },
      ...routes({}),
    ];

    renderWithProviders(
      <SessionProvider>
        <ShotConversionScreen />
      </SessionProvider>,
      { session: null, fetch: createStubFetch(spied) },
    );
    await unset();

    const first = reads[0];

    if (first === undefined) throw new Error('사용 여부 조회가 나가지 않았습니다.');
    expect(new URL(first.url).searchParams.has('effectiveOn')).toBe(false);
  });
});

describe('W-05-01 ④ — 켜고 끈다', () => {
  it('정한 적이 없으면 전체 범위 정책을 새로 만든다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes, enabled: [] });
    await unset();

    await user.click(toggle());

    await waitFor(() => expect(writes).toHaveLength(1));

    const request = onlyWrite(writes);
    const body = await bodyOf(request);

    expect(request.method).toBe('POST');
    expect(body.policyCode).toBe('SHOT_CONVERSION_ENABLED');
    expect(body.valueBoolean).toBe(true);
    expect(body.itemId).toBeNull();
    expect(body.processId).toBeNull();
    expect(body.plantId).toBeNull();
    expect(body.businessUnitId).toBeNull();
  });

  it('정한 적이 있으면 그 정책을 고친다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes, enabled: [makeEnabled(8001, true, { effectiveFrom: '2026-02-01' })] });
    await waitFor(() => expect(toggle()).toBeChecked());

    await user.click(toggle());

    await waitFor(() => expect(writes).toHaveLength(1));

    const request = onlyWrite(writes);

    expect(request.method).toBe('PUT');
    expect(new URL(request.url).pathname).toBe('/app/operation-policies/8001');
    expect(await bodyOf(request)).toEqual({
      valueBoolean: false,
      valueText: null,
      valueNumeric: null,
      effectiveFrom: '2026-02-01',
      effectiveTo: null,
    });
  });

  it('쓰지 않는 값 칸을 비우도록 실어 보낸다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes, enabled: [makeEnabled(8001, false)] });
    await waitFor(() => expect(toggle()).not.toBeChecked());

    await user.click(toggle());

    await waitFor(() => expect(writes).toHaveLength(1));

    const body = await bodyOf(onlyWrite(writes));

    expect(body.valueNumeric).toBeNull();
    expect(body.valueText).toBeNull();
  });

  it('멱등 키가 실리고 잠금 토큰은 실리지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes, enabled: [] });
    await unset();

    await user.click(toggle());

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(onlyWrite(writes).headers.get('Idempotency-Key')).not.toBeNull();
    expect(onlyWrite(writes).headers.get('If-Match')).toBeNull();
  });
});

describe('W-05-01 ④ — 낙관적 잠금', () => {
  it('정한 적이 있으면 잠금 토큰을 싣는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes, enabled: [makeEnabled(8001, true)] });
    await waitFor(() => expect(toggle()).toBeEnabled());

    await user.click(toggle());

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(onlyWrite(writes).headers.get('If-Match')).toBe(POLICY_ETAG);
  });

  it('정한 적이 없으면 잠금 토큰을 싣지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes, enabled: [] });
    await unset();

    await user.click(toggle());

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(onlyWrite(writes).headers.get('If-Match')).toBeNull();
  });
});
