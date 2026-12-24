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

  it('고른 축을 그대로 싣는다', async () => {
    const user = userEvent.setup();
    const reads: Request[] = [];

    renderScreen({ reads });
    await openPreview(user);
    await pickItem(user);

    await waitFor(() => expect(reads.length).toBeGreaterThan(0));
    expect(new URL(only(reads, reads.length - 1).url).searchParams.get('itemId')).toBe('21');
  });
});
