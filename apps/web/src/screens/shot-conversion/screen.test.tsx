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

const queryOf = (request: Request): URLSearchParams => new URL(request.url).searchParams;

interface Options {
  reads?: Request[];
  policies?: OperationPolicy[];
  total?: number;
  listStatus?: number;
  failLookup?: string;
  truncateLookup?: string;
}

const lookupBody = (path: string, options: Options) => {
  const bodies: Record<
    string,
    () => { items: unknown[]; page: { page: number; size: number; total: number } }
  > = {
    '/mdm/items': itemsResponse,
    '/mdm/processes': processesResponse,
    '/mdm/plants': plantsResponse,
    '/mdm/business-units': businessUnitsResponse,
  };
  const body = bodies[path]?.() ?? { items: [], page: { page: 1, size: 100, total: 0 } };

  return options.truncateLookup === path
    ? { ...body, page: { ...body.page, total: body.page.total + 9 } }
    : body;
};

const routes = (options: Options): StubRoute[] => [
  {
    match: (request) => request.method === 'GET' && isPolicyDetailPath(request),
    respond: (request) =>
      jsonResponse(makeRatio(policyIdOf(request), 0.25), { headers: { ETag: POLICY_ETAG } }),
  },
  {
    match: (request) =>
      isPath(request, '/app/operation-policies') &&
      policyCodeOf(request) === 'SHOT_CONVERSION_ENABLED',
    respond: () => jsonResponse(enabledListResponse()),
  },
  {
    match: (request) => isPath(request, '/app/operation-policies'),
    respond: (request) => {
      options.reads?.push(request);

      return options.listStatus === undefined
        ? jsonResponse(ratioListResponse(options.policies ?? ratioItems, options.total))
        : jsonResponse({ errors: [] }, { status: options.listStatus });
    },
  },
  {
    match: (request) => isPath(request, '/app/operation-policies/effective'),
    respond: () => jsonResponse(effectiveResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/molds'),
    respond: () => jsonResponse(moldListResponse()),
  },
  ...['/mdm/items', '/mdm/processes', '/mdm/plants', '/mdm/business-units'].map((path) => ({
    match: (request: Request) => isPath(request, path),
    respond: () =>
      options.failLookup === path
        ? jsonResponse({ errors: [] }, { status: 500 })
        : jsonResponse(lookupBody(path, options)),
  })),
];

const renderScreen = (options: Options = {}) =>
  renderWithProviders(
    <SessionProvider>
      <ShotConversionScreen />
    </SessionProvider>,
    { session: null, fetch: createStubFetch(routes(options)) },
  );

const pane = (): HTMLElement => screen.getByRole('region', { name: t.board.listLabel });
const filterBox = (): HTMLElement => screen.getByRole('region', { name: t.board.filterLabel });

describe('W-05-01 ① — 조회 줄', () => {
  it('범위를 고르면 그 단계의 정책만 남고 서버에 싣지 않는다', async () => {
    const user = userEvent.setup();
    const reads: Request[] = [];

    renderScreen({ reads });
    await within(pane()).findByText(t.scope.all);

    await user.click(within(filterBox()).getByRole('combobox', { name: t.board.scopeLabel }));
    await user.click(await screen.findByRole('option', { name: t.scope.plantId }));
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => expect(within(pane()).queryByText('ITM-201 · 가상 하우징')).toBeNull());
    expect(within(pane()).getByText('가상 1공장')).toBeInTheDocument();
    expect(reads.every((request) => !queryOf(request).has('scope'))).toBe(true);
  });
});
