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
  makeChannel,
  observationItems,
  observationListResponse,
  plantListResponse,
  scopeItemsResponse,
  scopeProcessesResponse,
  uomListResponse,
} from './fixtures';
import { CollectionChannelScreen } from './screen';
import type { CollectionChannelObservation } from './types';

const t = messages.collectionChannel;
const ti = t.importLog;

const isPath = (request: Request, path: string): boolean => new URL(request.url).pathname === path;

const queryOf = (request: Request): URLSearchParams => new URL(request.url).searchParams;

interface Options {
  writes?: Request[];
  reads?: Request[];
  observations?: CollectionChannelObservation[];
  observationsError?: boolean;
}

const routes = (options: Options): StubRoute[] => [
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
    respond: (request) => {
      options.reads?.push(request);

      return options.observationsError === true
        ? jsonResponse({ errors: [] }, { status: 500 })
        : jsonResponse(observationListResponse(options.observations ?? observationItems));
    },
  },
  {
    match: (request) =>
      request.method === 'POST' && isPath(request, '/maintenance/collection-channels'),
    respond: (request) => {
      options.writes?.push(request);

      return jsonResponse(makeChannel(7100, 'NEW'), { status: 201 });
    },
  },
  {
    match: (request) => isPath(request, '/maintenance/collection-channels'),
    respond: () => jsonResponse(channelListResponse(channelItems)),
  },
  {
    match: (request) => isPath(request, '/mdm/equipments'),
    respond: () => jsonResponse(equipmentListResponse()),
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

const renderScreen = (options: Options = {}, custom?: StubRoute[]) =>
  renderWithProviders(
    <SessionProvider>
      <CollectionChannelScreen />
    </SessionProvider>,
    { session: null, fetch: createStubFetch(custom ?? routes(options)) },
  );

const channelPane = (): HTMLElement => screen.getByRole('region', { name: t.channels.paneTitle });
const dialog = () => within(screen.getByRole('dialog'));

const pickFirstEquipment = async (): Promise<void> => {
  const user = userEvent.setup();
  const first = equipmentItems[0];

  if (first === undefined) throw new Error('설비 표본이 비어 있습니다.');

  await user.click(
    await screen.findByRole('button', {
      name: t.equipment.selectLabel(first.equipmentCode, first.equipmentName),
    }),
  );
  await within(channelPane()).findByText('CYCLE_TIME');
};

const openImport = async (): Promise<void> => {
  const user = userEvent.setup();

  await pickFirstEquipment();
  await waitFor(() =>
    expect(
      within(channelPane()).getByRole('button', { name: t.actions.importFromLog }),
    ).toBeEnabled(),
  );
  await user.click(within(channelPane()).getByRole('button', { name: t.actions.importFromLog }));
  await screen.findByRole('dialog');
};

const bodyOf = async (request: Request): Promise<Record<string, unknown>> =>
  (await request.clone().json()) as Record<string, unknown>;

describe('W-05-07 ④ — 고르는 창', () => {
  it('아직 잇지 않은 것만 보는 조건으로 열린다', async () => {
    const reads: Request[] = [];

    renderScreen({ reads });
    await openImport();

    await waitFor(() =>
      expect(reads.some((request) => queryOf(request).get('unmappedOnly') === 'true')).toBe(true),
    );
  });
});

describe('W-05-07 ④ — 채널로 만든다', () => {
  it('고른 신호마다 한 건씩 나간다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openImport();

    await user.click(dialog().getByRole('checkbox', { name: 'SCREW_RPM' }));
    await user.click(dialog().getByRole('checkbox', { name: 'MOLD_TEMP' }));
    await user.click(dialog().getByRole('button', { name: ti.confirm }));

    await waitFor(() => expect(writes).toHaveLength(2));
    expect(await bodyOf(writes[0] as Request)).toEqual({
      equipmentId: 3001,
      channelKey: 'SCREW_RPM',
      itemId: null,
      processId: null,
    });
    expect(await bodyOf(writes[1] as Request)).toEqual({
      equipmentId: 3001,
      channelKey: 'MOLD_TEMP',
      itemId: null,
      processId: null,
    });
  });

  it('건마다 다른 멱등 키가 실린다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openImport();

    await user.click(dialog().getByRole('checkbox', { name: 'SCREW_RPM' }));
    await user.click(dialog().getByRole('checkbox', { name: 'MOLD_TEMP' }));
    await user.click(dialog().getByRole('button', { name: ti.confirm }));

    await waitFor(() => expect(writes).toHaveLength(2));

    const keys = writes.map((request) => request.headers.get('Idempotency-Key'));

    expect(keys[0]).not.toBeNull();
    expect(keys[0]).not.toBe(keys[1]);
  });
});

describe('W-05-07 ④ — 일부만 됐을 때', () => {
  const failingNth = (
    nth: number,
    writes: Request[],
    failure: { code: string; message: string } = {
      code: 'DUPLICATE',
      message: '같은 이름의 채널이 이미 있습니다.',
    },
  ): StubRoute[] => [
    {
      match: (request) =>
        request.method === 'POST' && isPath(request, '/maintenance/collection-channels'),
      respond: (request) => {
        writes.push(request);

        return writes.length === nth
          ? jsonResponse(
              {
                errors: [{ scope: 'screen', ...failure }],
              },
              { status: 400 },
            )
          : jsonResponse(makeChannel(7100, 'NEW'), { status: 201 });
      },
    },
    ...routes({}),
  ];

  const pickTwoAndImport = async (): Promise<void> => {
    const user = userEvent.setup();

    await openImport();
    await user.click(dialog().getByRole('checkbox', { name: 'SCREW_RPM' }));
    await user.click(dialog().getByRole('checkbox', { name: 'MOLD_TEMP' }));
    await user.click(dialog().getByRole('button', { name: ti.confirm }));
  };

  it('앞에서 실패해도 뒤엣것을 계속 보낸다', async () => {
    const writes: Request[] = [];

    renderScreen({}, failingNth(1, writes));
    await pickTwoAndImport();

    await waitFor(() => expect(writes).toHaveLength(2));
    expect(await screen.findByText(ti.createdCount(1))).toBeInTheDocument();
  });

  it('다시 시도할 때 성공한 것을 또 보내지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({}, failingNth(2, writes));
    await pickTwoAndImport();
    await screen.findByText(ti.createdCount(1));

    expect(dialog().getByText(ti.selectedCount(1))).toBeInTheDocument();

    await user.click(dialog().getByRole('button', { name: ti.confirm }));

    await waitFor(() => expect(writes).toHaveLength(3));
    expect(await bodyOf(writes[2] as Request)).toEqual({
      equipmentId: 3001,
      channelKey: 'MOLD_TEMP',
      itemId: null,
      processId: null,
    });
  });
});
