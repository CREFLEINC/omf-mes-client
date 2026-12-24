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
  channelItems,
  channelListResponse,
  equipmentItems,
  equipmentListResponse,
  observationListResponse,
  plantListResponse,
  scopeItemsResponse,
  scopeProcessesResponse,
  uomListResponse,
} from './fixtures';
import { CollectionChannelScreen } from './screen';
import type { CollectionChannel, Equipment } from './types';

const t = messages.collectionChannel;

const isPath = (request: Request, path: string): boolean => new URL(request.url).pathname === path;

const queryOf = (request: Request): URLSearchParams => new URL(request.url).searchParams;

interface StubOptions {
  equipments?: Equipment[];
  equipmentTotal?: number;
  channels?: CollectionChannel[];
  channelTotal?: number;
  channelStatus?: number;
  equipmentStatus?: number;
  channelRequests?: Request[];
}

const stub = (options: StubOptions = {}): StubRoute[] => [
  {
    match: (request) => isPath(request, '/mdm/items'),
    respond: () => jsonResponse(scopeItemsResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/processes'),
    respond: () => jsonResponse(scopeProcessesResponse()),
  },
  {
    match: (request) => isPath(request, '/maintenance/collection-channels/observations'),
    respond: () => jsonResponse(observationListResponse()),
  },
  {
    match: (request) => isPath(request, '/maintenance/collection-channels'),
    respond: (request) => {
      options.channelRequests?.push(request);

      if (options.channelStatus !== undefined) {
        return jsonResponse({ errors: [] }, { status: options.channelStatus });
      }

      return jsonResponse(
        channelListResponse(options.channels ?? channelItems, options.channelTotal),
      );
    },
  },
  {
    match: (request) => isPath(request, '/mdm/equipments'),
    respond: () =>
      options.equipmentStatus !== undefined
        ? jsonResponse({ errors: [] }, { status: options.equipmentStatus })
        : jsonResponse(
            equipmentListResponse(options.equipments ?? equipmentItems, options.equipmentTotal),
          ),
  },
  {
    match: (request) => isPath(request, '/mdm/plants'),
    respond: () => jsonResponse(plantListResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/uoms'),
    respond: () => jsonResponse(uomListResponse()),
  },
];
const filterBox = (): HTMLElement =>
  screen.getByRole('region', { name: messages.common.paneList.filter });

const only = (requests: readonly Request[], index = 0): Request => {
  const found = requests[index];

  if (found === undefined) throw new Error(`나간 요청이 ${String(index + 1)}건에 못 미칩니다.`);

  return found;
};

describe('W-05-07 수집 채널 매핑 — 첫 조회', () => {
  it('조건을 걸지 않은 첫 조회에는 검색어가 실리지 않는다', async () => {
    const requests: Request[] = [];
    const spied: StubRoute[] = [
      {
        match: (request) => isPath(request, '/mdm/equipments'),
        respond: (request) => {
          requests.push(request);

          return jsonResponse(equipmentListResponse());
        },
      },
      ...stub(),
    ];

    renderWithProviders(
      <SessionProvider>
        <CollectionChannelScreen />
      </SessionProvider>,
      { session: null, fetch: createStubFetch(spied) },
    );
    await screen.findByText('EQ-101');

    expect(queryOf(only(requests)).has('q')).toBe(false);
    expect(queryOf(only(requests)).has('plantId')).toBe(false);
  });
});

describe('W-05-07 — 조회 조건과 빈 상태', () => {
  it('검색어를 넣고 조회하면 조건이 실린다', async () => {
    const user = userEvent.setup();
    const requests: Request[] = [];
    const routes = stub();
    const spied: StubRoute[] = [
      {
        match: (request) => isPath(request, '/mdm/equipments'),
        respond: (request) => {
          requests.push(request);

          return jsonResponse(equipmentListResponse());
        },
      },
      ...routes,
    ];

    renderWithProviders(
      <SessionProvider>
        <CollectionChannelScreen />
      </SessionProvider>,
      { session: null, fetch: createStubFetch(spied) },
    );
    await screen.findByText('EQ-101');

    await user.type(
      within(filterBox()).getByRole('searchbox', { name: t.equipment.searchLabel }),
      '성형',
    );
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => expect(requests.length).toBeGreaterThan(1));
    expect(queryOf(only(requests, requests.length - 1)).get('q')).toBe('성형');
  });

  it('고른 공장이 조회 조건에 실린다', async () => {
    const user = userEvent.setup();
    const requests: Request[] = [];
    const spied: StubRoute[] = [
      {
        match: (request) => isPath(request, '/mdm/equipments'),
        respond: (request) => {
          requests.push(request);

          return jsonResponse(equipmentListResponse());
        },
      },
      ...stub(),
    ];

    renderWithProviders(
      <SessionProvider>
        <CollectionChannelScreen />
      </SessionProvider>,
      { session: null, fetch: createStubFetch(spied) },
    );
    await screen.findByText('EQ-101');

    const pane = within(filterBox());

    await user.click(pane.getByRole('combobox', { name: t.fields.plant }));
    await user.click(await screen.findByRole('option', { name: '가상 1공장' }));
    await user.click(pane.getByRole('button', { name: messages.common.search }));

    await waitFor(() => expect(requests.length).toBeGreaterThan(1));
    expect(queryOf(only(requests, requests.length - 1)).get('plantId')).toBe('11');
  });
});
