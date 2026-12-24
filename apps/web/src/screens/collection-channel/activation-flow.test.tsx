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
  channelListResponse,
  equipmentItems,
  equipmentListResponse,
  makeChannel,
  observationListResponse,
  plantListResponse,
  scopeItemsResponse,
  scopeProcessesResponse,
  uomListResponse,
} from './fixtures';
import { CollectionChannelScreen } from './screen';
import type { CollectionChannel } from './types';

const t = messages.collectionChannel;
const ta = t.activation;

const isPath = (request: Request, path: string): boolean => new URL(request.url).pathname === path;

const rows: CollectionChannel[] = [
  makeChannel(7001, 'CYCLE_TIME', {
    signalName: '사이클 타임',
    unitCode: 'SEC',
    inspectionItemId: 5001,
  }),
  makeChannel(7002, 'PAUSED', { signalName: '멈춘 채널', isActive: false }),
];

interface Options {
  writes?: Request[];
  detail?: CollectionChannel;
  writeStatus?: number;
  writeBody?: unknown;
  detailPending?: boolean;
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
    match: (request) =>
      request.method === 'PUT' && isPath(request, '/maintenance/collection-channels/7001'),
    respond: (request) => {
      options.writes?.push(request);

      return options.writeStatus === undefined
        ? jsonResponse(makeChannel(7001, 'CYCLE_TIME', { isActive: false }))
        : jsonResponse(options.writeBody ?? { errors: [] }, { status: options.writeStatus });
    },
  },
  {
    match: (request) =>
      request.method === 'PUT' && isPath(request, '/maintenance/collection-channels/7002'),
    respond: (request) => {
      options.writes?.push(request);

      return jsonResponse(makeChannel(7002, 'PAUSED', { isActive: true }));
    },
  },
  {
    match: (request) => isPath(request, '/maintenance/collection-channels/7001'),
    respond: () =>
      jsonResponse(options.detail ?? (rows[0] as CollectionChannel), {
        headers: { ETag: 'W/"11"' },
      }),
  },
  {
    match: (request) => isPath(request, '/maintenance/collection-channels/7002'),
    respond: () => jsonResponse(rows[1] as CollectionChannel, { headers: { ETag: 'W/"12"' } }),
  },
  {
    match: (request) => isPath(request, '/maintenance/collection-channels/observations'),
    respond: () => jsonResponse(observationListResponse()),
  },
  {
    match: (request) => isPath(request, '/maintenance/collection-channels'),
    respond: () => jsonResponse(channelListResponse(rows)),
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

const pickEquipment = async (includeInactive = false): Promise<void> => {
  const user = userEvent.setup();
  const first = equipmentItems[0];

  if (first === undefined) throw new Error('설비 표본이 비어 있습니다.');

  await user.click(
    await screen.findByRole('button', {
      name: t.equipment.selectLabel(first.equipmentCode, first.equipmentName),
    }),
  );
  await within(channelPane()).findByText('CYCLE_TIME');

  if (includeInactive) {
    await user.click(
      within(channelPane()).getByRole('checkbox', { name: messages.common.includeInactive }),
    );
  }
};

const bodyOf = async (request: Request): Promise<Record<string, unknown>> =>
  (await request.clone().json()) as Record<string, unknown>;

const onlyWrite = (writes: readonly Request[]): Request => {
  const [first] = writes;

  if (first === undefined) throw new Error('나간 쓰기가 없습니다.');

  return first;
};

describe('W-05-07 ⑤ — 확인 창', () => {
  const openDeactivate = async (): Promise<void> => {
    const user = userEvent.setup();

    await pickEquipment();
    await user.click(
      within(channelPane()).getByRole('button', { name: ta.deactivateLabel('CYCLE_TIME') }),
    );
    await screen.findByRole('dialog');
  };

  it('취소하면 아무것도 나가지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openDeactivate();
    await user.click(dialog().getByRole('button', { name: messages.common.cancel }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });
});

describe('W-05-07 ⑤ — 끄고 켠다', () => {
  it('지금 값을 통째로 되보내며 사용 여부만 바꾼다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await pickEquipment();
    await user.click(
      within(channelPane()).getByRole('button', { name: ta.deactivateLabel('CYCLE_TIME') }),
    );
    await screen.findByRole('dialog');
    await user.click(dialog().getByRole('button', { name: ta.deactivateAction }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(await bodyOf(onlyWrite(writes))).toEqual({
      signalName: '사이클 타임',
      unitCode: 'SEC',
      inspectionItemId: 5001,
      itemId: null,
      processId: null,
      isActive: false,
    });
  });

  it('켜는 쪽은 참을 싣는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await pickEquipment(true);
    await user.click(
      await within(channelPane()).findByRole('button', { name: ta.resumeLabel('PAUSED') }),
    );
    await screen.findByRole('dialog');
    await user.click(dialog().getByRole('button', { name: ta.resumeAction }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((await bodyOf(onlyWrite(writes))).isActive).toBe(true);
  });

  it('잠금 토큰이 실린다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await pickEquipment();
    await user.click(
      within(channelPane()).getByRole('button', { name: ta.deactivateLabel('CYCLE_TIME') }),
    );
    await screen.findByRole('dialog');
    await user.click(dialog().getByRole('button', { name: ta.deactivateAction }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(onlyWrite(writes).headers.get('If-Match')).toBe('W/"11"');
    expect(onlyWrite(writes).headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('실패하면 창이 남고 이유가 선다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({
      writes,
      writeStatus: 409,
      writeBody: { conflictCause: 'user', message: '다른 사용자가 먼저 고쳤습니다.' },
    });
    await pickEquipment();
    await user.click(
      within(channelPane()).getByRole('button', { name: ta.deactivateLabel('CYCLE_TIME') }),
    );
    await screen.findByRole('dialog');
    await user.click(dialog().getByRole('button', { name: ta.deactivateAction }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(
      await dialog().findByRole('button', { name: messages.conflict.reloadAction }),
    ).toBeInTheDocument();
  });
});
