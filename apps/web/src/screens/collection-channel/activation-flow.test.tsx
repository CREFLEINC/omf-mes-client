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

describe('W-05-07 ⑤ — 줄마다 방향이 다르다', () => {
  it('켜져 있는 줄에는 끄는 단추가 선다', async () => {
    renderScreen();
    await pickEquipment();

    expect(
      within(channelPane()).getByRole('button', { name: ta.deactivateLabel('CYCLE_TIME') }),
    ).toBeInTheDocument();
  });

  it('꺼져 있는 줄에는 켜는 단추가 선다', async () => {
    renderScreen();
    await pickEquipment(true);

    expect(
      await within(channelPane()).findByRole('button', { name: ta.resumeLabel('PAUSED') }),
    ).toBeInTheDocument();
  });

  it('단추의 접근 이름에 대상이 담긴다', async () => {
    renderScreen();
    await pickEquipment();

    const button = within(channelPane()).getByRole('button', {
      name: ta.deactivateLabel('CYCLE_TIME'),
    });

    expect(button).toHaveTextContent(ta.deactivateAction);
  });
});

describe('W-05-07 ⑤ — 확인 창', () => {
  const openDeactivate = async (): Promise<void> => {
    const user = userEvent.setup();

    await pickEquipment();
    await user.click(
      within(channelPane()).getByRole('button', { name: ta.deactivateLabel('CYCLE_TIME') }),
    );
    await screen.findByRole('dialog');
  };

  it('끄기 전에 확인을 묻고 대상을 말한다', async () => {
    renderScreen();
    await openDeactivate();

    expect(screen.getByRole('dialog', { name: ta.deactivateTitle })).toBeInTheDocument();
    expect(dialog().getByText(ta.deactivateCaption)).toBeInTheDocument();
    expect(dialog().getByText('CYCLE_TIME')).toBeInTheDocument();
    expect(dialog().getByText(ta.deactivateQuestion)).toBeInTheDocument();
  });

  it('되돌릴 수 있다고 밝힌다', async () => {
    renderScreen();
    await openDeactivate();

    expect(dialog().getByText(ta.deactivateReversible)).toBeInTheDocument();
  });

  it('값이 버려진다고도 담긴다고도 말하지 않는다', async () => {
    renderScreen();
    await openDeactivate();

    const text = screen.getByRole('dialog').textContent ?? '';

    expect(text).not.toContain('버려집니다');
    expect(text).toContain(ta.deactivateImpact);
  });

  it('켜는 창은 다른 말을 한다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await pickEquipment(true);
    await user.click(
      await within(channelPane()).findByRole('button', { name: ta.resumeLabel('PAUSED') }),
    );

    expect(await screen.findByRole('dialog', { name: ta.resumeTitle })).toBeInTheDocument();
    expect(dialog().getByText(ta.resumeImpact)).toBeInTheDocument();
    expect(dialog().queryByText(ta.deactivateImpact)).not.toBeInTheDocument();
  });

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

  it('성공하면 창이 닫힌다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await pickEquipment();
    await user.click(
      within(channelPane()).getByRole('button', { name: ta.deactivateLabel('CYCLE_TIME') }),
    );
    await screen.findByRole('dialog');
    await user.click(dialog().getByRole('button', { name: ta.deactivateAction }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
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

describe('W-05-07 ⑤ — 대상의 지금 값을 못 받았으면', () => {
  it('실행이 잠기고 잠긴 이유가 함께 선다', async () => {
    const user = userEvent.setup();
    const pendingDetail: StubRoute[] = [
      {
        match: (request) => isPath(request, '/maintenance/collection-channels/7001'),
        respond: () => jsonResponse({ errors: [] }, { status: 500 }),
      },
      ...routes({}),
    ];

    renderScreen({}, pendingDetail);
    await pickEquipment();
    await user.click(
      within(channelPane()).getByRole('button', { name: ta.deactivateLabel('CYCLE_TIME') }),
    );
    await screen.findByRole('dialog');

    expect(dialog().getByRole('button', { name: ta.deactivateAction })).toBeDisabled();
  });
});

describe('W-05-07 ⑤ — 끈 뒤 목록', () => {
  it('바뀐 상태를 다시 받아 그린다', async () => {
    const user = userEvent.setup();
    let deactivated = false;
    const custom: StubRoute[] = [
      {
        match: (request) =>
          request.method === 'PUT' && isPath(request, '/maintenance/collection-channels/7001'),
        respond: () => {
          deactivated = true;

          return jsonResponse(makeChannel(7001, 'CYCLE_TIME', { isActive: false }));
        },
      },
      {
        match: (request) => isPath(request, '/maintenance/collection-channels/7001'),
        respond: () => jsonResponse(rows[0] as CollectionChannel, { headers: { ETag: 'W/"11"' } }),
      },
      {
        match: (request) => isPath(request, '/maintenance/collection-channels/observations'),
        respond: () => jsonResponse(observationListResponse()),
      },
      {
        match: (request) => isPath(request, '/maintenance/collection-channels'),
        respond: () =>
          jsonResponse(channelListResponse(deactivated ? [] : rows)),
      },
      ...routes({}),
    ];

    renderScreen({}, custom);
    await pickEquipment();
    await user.click(
      within(channelPane()).getByRole('button', { name: ta.deactivateLabel('CYCLE_TIME') }),
    );
    await screen.findByRole('dialog');
    await user.click(dialog().getByRole('button', { name: ta.deactivateAction }));

    await waitFor(() =>
      expect(within(channelPane()).queryByText('CYCLE_TIME')).not.toBeInTheDocument(),
    );
  });

  it('앞서 실패한 저장의 배너가 다음 창에 남지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen({
      writeStatus: 400,
      writeBody: {
        errors: [{ scope: 'screen', code: 'INVALID', message: '지금은 바꿀 수 없습니다.' }],
      },
    });
    await pickEquipment();
    await user.click(
      within(channelPane()).getByRole('button', { name: ta.deactivateLabel('CYCLE_TIME') }),
    );
    await screen.findByRole('dialog');
    await user.click(dialog().getByRole('button', { name: ta.deactivateAction }));
    expect(await screen.findByText('지금은 바꿀 수 없습니다.')).toBeInTheDocument();

    await user.click(dialog().getByRole('button', { name: messages.common.cancel }));
    await user.click(
      within(channelPane()).getByRole('button', { name: ta.deactivateLabel('CYCLE_TIME') }),
    );
    await screen.findByRole('dialog');

    expect(screen.queryByText('지금은 바꿀 수 없습니다.')).not.toBeInTheDocument();
  });
});
