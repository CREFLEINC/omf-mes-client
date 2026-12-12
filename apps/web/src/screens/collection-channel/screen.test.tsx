import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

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
  observationListResponse,
  plantListResponse,
  scopeItemsResponse,
  scopeProcessesResponse,
  uomListResponse,
} from './fixtures';
import { CHANNEL_PAGE_SIZE } from './queries';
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

const renderScreen = (options: StubOptions = {}) =>
  renderWithProviders(
    <SessionProvider>
      <CollectionChannelScreen />
    </SessionProvider>,
    { session: null, fetch: createStubFetch(stub(options)) },
  );

const equipmentPane = (): HTMLElement =>
  screen.getByRole('region', { name: t.equipment.paneTitle });
const channelPane = (): HTMLElement => screen.getByRole('region', { name: t.channels.paneTitle });
const filterBox = (): HTMLElement =>
  screen.getByRole('region', { name: messages.common.paneList.filter });

const pickFirstEquipment = async (): Promise<void> => {
  const user = userEvent.setup();
  const first = equipmentItems[0];

  if (first === undefined) throw new Error('설비 표본이 비어 있습니다.');

  await user.click(
    await screen.findByRole('button', {
      name: t.equipment.selectLabel(first.equipmentCode, first.equipmentName),
    }),
  );
};

const pickEquipmentAt = async (index: number): Promise<void> => {
  const user = userEvent.setup();
  const target = equipmentItems[index];

  if (target === undefined) throw new Error('설비 표본이 모자랍니다.');

  await user.click(
    await screen.findByRole('button', {
      name: t.equipment.selectLabel(target.equipmentCode, target.equipmentName),
    }),
  );
};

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

  it('설비 목록이 그려진다', async () => {
    renderScreen();

    expect(await screen.findByText('EQ-101')).toBeInTheDocument();
    expect(within(equipmentPane()).getByText('가상 성형기 2호')).toBeInTheDocument();
    expect(
      within(equipmentPane()).getByRole('heading', { name: t.equipment.paneTitle }),
    ).toBeInTheDocument();
    expect(
      within(equipmentPane()).getByRole('table', { name: t.equipment.paneTitle }),
    ).toBeInTheDocument();
  });

  it('미사용 설비는 이름 옆에 「미사용」 라벨이 붙는다', async () => {
    renderScreen();

    const name = await within(equipmentPane()).findByText('가상 검사기 1호');
    expect(
      within(name.closest('.usage-name') as HTMLElement).getByText('미사용'),
    ).toBeInTheDocument();
  });

  it('설비를 고르기 전에는 채널 조회가 나가지 않는다', async () => {
    const channelRequests: Request[] = [];

    renderScreen({ channelRequests });

    expect(await screen.findByText('EQ-101')).toBeInTheDocument();
    expect(channelRequests).toHaveLength(0);
  });

  it('설비를 고르기 전에는 빈 표가 아니라 무엇을 해야 하는지 말한다', async () => {
    renderScreen();

    expect(await screen.findByText(t.channels.noEquipmentTitle)).toBeInTheDocument();
  });
});

describe('W-05-07 — 설비를 고르면', () => {
  it('그 설비의 채널이 그려진다', async () => {
    renderScreen();
    await pickFirstEquipment();

    expect(await within(channelPane()).findByText('CYCLE_TIME')).toBeInTheDocument();
    expect(within(channelPane()).getByText('배럴 온도')).toBeInTheDocument();
  });

  it('고른 설비의 줄에 표식이 남는다', async () => {
    renderScreen();
    await pickFirstEquipment();

    const chosen = await screen.findByRole('button', {
      name: t.equipment.selectLabel('EQ-101', '가상 성형기 1호'),
    });

    expect(chosen).toHaveAttribute('aria-current', 'true');
    expect(
      screen.getByRole('button', { name: t.equipment.selectLabel('EQ-102', '가상 성형기 2호') }),
    ).not.toHaveAttribute('aria-current');
  });

  it('고른 설비를 다시 누르면 선택이 풀린다(사용자 지시 2026-11-24)', async () => {
    renderScreen();
    await pickFirstEquipment();

    const chosen = await screen.findByRole('button', {
      name: t.equipment.selectLabel('EQ-101', '가상 성형기 1호'),
    });
    await waitFor(() => expect(chosen).toHaveAttribute('aria-current', 'true'));
    await userEvent.setup().click(chosen);

    await waitFor(() => expect(chosen).not.toHaveAttribute('aria-current'));
  });

  it('고른 설비를 페인 머리에 남긴다', async () => {
    renderScreen();
    await pickFirstEquipment();

    expect(
      await screen.findByRole('heading', { name: t.channels.paneOf('EQ-101', '가상 성형기 1호') }),
    ).toBeInTheDocument();
    expect(
      within(channelPane()).getByRole('heading', { name: t.channels.paneTitle }),
    ).toBeInTheDocument();
    expect(
      within(channelPane()).getByRole('table', {
        name: t.channels.paneOf('EQ-101', '가상 성형기 1호'),
      }),
    ).toBeInTheDocument();
  });

  it('조회 조건에 고른 설비가 실린다', async () => {
    const channelRequests: Request[] = [];

    renderScreen({ channelRequests });
    await pickFirstEquipment();

    await waitFor(() => expect(channelRequests).toHaveLength(1));
    expect(queryOf(only(channelRequests)).get('equipmentId')).toBe('3001');
  });

  it('조회에 쪽 크기를 싣는다', async () => {
    const channelRequests: Request[] = [];

    renderScreen({ channelRequests });
    await pickFirstEquipment();

    await waitFor(() => expect(channelRequests).toHaveLength(1));
    expect(queryOf(only(channelRequests)).get('size')).toBe(String(CHANNEL_PAGE_SIZE));
  });

  it('전체 건수가 오지 않고 쪽이 꽉 차면 더 있을 수 있다고 말한다', async () => {
    const full = Array.from({ length: CHANNEL_PAGE_SIZE }, (_unused, index) =>
      makeChannel(8000 + index, `CH_${String(index)}`, { inspectionItemId: 5001 }),
    );

    renderScreen({ channels: full });
    await pickFirstEquipment();

    expect(await screen.findByText(t.channels.mayHaveMore(CHANNEL_PAGE_SIZE))).toBeInTheDocument();
  });

  it('미사용을 빼고 볼 때는 사용 중만 달라고 보낸다', async () => {
    const channelRequests: Request[] = [];

    renderScreen({ channelRequests });
    await pickFirstEquipment();

    await waitFor(() => expect(channelRequests).toHaveLength(1));
    expect(queryOf(only(channelRequests)).get('isActive')).toBe('true');
  });

  it('미사용 포함을 켜면 사용 여부 조건 자체를 뺀다', async () => {
    const user = userEvent.setup();
    const channelRequests: Request[] = [];

    renderScreen({ channelRequests });
    await pickFirstEquipment();
    await waitFor(() => expect(channelRequests).toHaveLength(1));

    await user.click(
      within(channelPane()).getByRole('checkbox', { name: messages.common.includeInactive }),
    );

    await waitFor(() => expect(channelRequests).toHaveLength(2));
    expect(queryOf(only(channelRequests, 1)).has('isActive')).toBe(false);
  });
});

describe('W-05-07 — 받아도 버려지는 채널', () => {
  it('미매핑 건수와 값이 버려진다는 사실을 함께 말한다', async () => {
    renderScreen();
    await pickFirstEquipment();

    expect(await screen.findByText(t.channels.unmappedSummary(2))).toBeInTheDocument();
  });

  it('전부 이어 두었으면 경고를 세우지 않는다', async () => {
    renderScreen({ channels: [makeChannel(7001, 'CYCLE_TIME', { inspectionItemId: 5001 })] });
    await pickFirstEquipment();

    expect(await within(channelPane()).findByText('CYCLE_TIME')).toBeInTheDocument();
    expect(screen.queryByText(t.channels.unmappedSummaryTitle)).not.toBeInTheDocument();
  });

  it('이어 두지 않은 채널의 줄에만 표식이 붙는다', async () => {
    renderScreen();
    await pickFirstEquipment();

    await within(channelPane()).findByText('CYCLE_TIME');

    const rowOf = (channelKey: string): HTMLElement => {
      const cell = within(channelPane()).getByText(channelKey);
      const row = cell.closest('tr');

      if (row === null) throw new Error(`${channelKey} 줄을 찾지 못했습니다.`);

      return row;
    };

    expect(within(rowOf('CYCLE_TIME')).getByText(t.mapping.mapped)).toBeInTheDocument();
    expect(within(rowOf('CYCLE_TIME')).queryByText(t.mapping.unmapped)).not.toBeInTheDocument();
    expect(within(rowOf('BARREL_TEMP')).getByText(t.mapping.unmapped)).toBeInTheDocument();
    expect(within(rowOf('BARREL_TEMP')).queryByText(t.mapping.mapped)).not.toBeInTheDocument();
  });

  it('신호 이름·단위가 오지 않으면 기록 없음이라 적는다', async () => {
    renderScreen();
    await pickFirstEquipment();

    const cell = await within(channelPane()).findByText('PRESS_FORCE');
    const row = cell.closest('tr');

    if (row === null) throw new Error('PRESS_FORCE 줄을 찾지 못했습니다.');
    expect(within(row).getAllByText(t.fields.notRecorded)).toHaveLength(2);
  });

  it('연결된 항목의 이름을 모른다는 사실을 밝힌다', async () => {
    renderScreen();
    await pickFirstEquipment();

    expect(await within(channelPane()).findByText(t.mapping.nameUnavailable)).toBeInTheDocument();
  });

  it('표에 연결된 채널이 한 줄도 없으면 그 안내를 세우지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await pickFirstEquipment();
    await within(channelPane()).findByText('CYCLE_TIME');

    await user.click(
      within(channelPane()).getByRole('checkbox', { name: t.channels.unmappedOnly }),
    );

    expect(within(channelPane()).queryByText(t.mapping.nameUnavailable)).not.toBeInTheDocument();
  });

  it('미매핑만 보기를 켜면 이어 둔 채널이 표에서 빠진다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await pickFirstEquipment();
    await within(channelPane()).findByText('CYCLE_TIME');

    await user.click(
      within(channelPane()).getByRole('checkbox', { name: t.channels.unmappedOnly }),
    );

    expect(within(channelPane()).queryByText('CYCLE_TIME')).not.toBeInTheDocument();
    expect(within(channelPane()).getByText('BARREL_TEMP')).toBeInTheDocument();
  });

  it('목록이 잘린 채로 미매핑만 보기를 켜면 반쪽이라고 말한다', async () => {
    const user = userEvent.setup();

    renderScreen({ channelTotal: 40 });
    await pickFirstEquipment();
    await within(channelPane()).findByText('CYCLE_TIME');

    expect(screen.queryByText(t.channels.unmappedOnLoadedOnly)).not.toBeInTheDocument();

    await user.click(
      within(channelPane()).getByRole('checkbox', { name: t.channels.unmappedOnly }),
    );

    expect(screen.getByText(t.channels.unmappedOnLoadedOnly)).toBeInTheDocument();
  });

  it('목록이 잘리면 몇 건 중 몇 건인지 말한다', async () => {
    renderScreen({ channelTotal: 40 });
    await pickFirstEquipment();

    expect(await screen.findByText(t.channels.listTruncated(4, 40))).toBeInTheDocument();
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

  it('설비가 하나도 없으면 등록을 권한다', async () => {
    renderScreen({ equipments: [] });

    expect(await screen.findByText(t.equipment.emptyTitle)).toBeInTheDocument();
  });

  it('설비 목록이 잘리면 조건을 좁히라고 말한다', async () => {
    renderScreen({ equipmentTotal: 300 });

    expect(await screen.findByText(t.equipment.truncated(3, 300))).toBeInTheDocument();
  });

  it('설비 목록이 온전하면 잘림 안내를 세우지 않는다', async () => {
    renderScreen();

    expect(await screen.findByText('EQ-101')).toBeInTheDocument();
    expect(screen.queryByText(t.equipment.truncated(3, 3))).not.toBeInTheDocument();
  });

  it('채널이 하나도 없으면 등록을 권한다', async () => {
    renderScreen({ channels: [] });
    await pickFirstEquipment();

    expect(await within(channelPane()).findByText(t.channels.emptyTitle)).toBeInTheDocument();
  });

  it('조건 때문에 비었으면 조건을 줄이라고 말한다', async () => {
    const user = userEvent.setup();

    renderScreen({ channels: [makeChannel(7001, 'CYCLE_TIME', { inspectionItemId: 5001 })] });
    await pickFirstEquipment();
    await within(channelPane()).findByText('CYCLE_TIME');

    await user.click(
      within(channelPane()).getByRole('checkbox', { name: t.channels.unmappedOnly }),
    );

    expect(within(channelPane()).getByText(t.channels.noMatchTitle)).toBeInTheDocument();
  });
});

describe('W-05-07 — 조회가 실패하면', () => {
  it('설비 조회 실패는 배너로 세우고 다시 시도할 자리를 준다', async () => {
    renderScreen({ equipmentStatus: 500 });

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(
      within(equipmentPane()).getByRole('button', { name: messages.common.retry }),
    ).toBeInTheDocument();
  });

  it('채널 조회가 실패하면 미매핑 요약을 세우지 않는다', async () => {
    renderScreen({ channelStatus: 500 });
    await pickFirstEquipment();

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.channels.unmappedSummaryTitle)).not.toBeInTheDocument();
  });
});

describe('W-05-07 — 조회 조건의 두 축', () => {
  it('적용하지 않은 입력도 초기화가 거둔다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await screen.findByText('EQ-101');

    const box = within(filterBox()).getByRole('searchbox', { name: t.equipment.searchLabel });

    await user.type(box, '성형');
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.reset }));

    expect(box).toHaveValue('');
  });

  it('조회한 조건은 칸이 말하고 칩을 세우지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await screen.findByText('EQ-101');

    const pane = within(filterBox());

    await user.type(pane.getByRole('searchbox', { name: t.equipment.searchLabel }), '성형');
    await user.click(pane.getByRole('combobox', { name: t.fields.plant }));
    await user.click(await screen.findByRole('option', { name: '가상 1공장' }));
    await user.click(pane.getByRole('button', { name: messages.common.search }));

    expect(pane.getByRole('combobox', { name: t.fields.plant })).toHaveTextContent('가상 1공장');
    expect(pane.queryByRole('button', { name: /조건 제거$/ })).toBeNull();
  });

  it('초기화는 처음 값과 달라진 것이 있을 때만 보인다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await screen.findByText('EQ-101');

    const pane = within(filterBox());
    expect(pane.queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.type(pane.getByRole('searchbox', { name: t.equipment.searchLabel }), '성');

    expect(pane.getByRole('button', { name: messages.common.reset })).toBeVisible();
  });
});

describe('W-05-07 — 고른 설비를 붙드는 자리', () => {
  it('첫 행이 아닌 설비를 골라도 그 설비의 채널이 열린다', async () => {
    renderScreen();
    await pickEquipmentAt(1);

    expect(
      await screen.findByRole('heading', { name: t.channels.paneOf('EQ-102', '가상 성형기 2호') }),
    ).toBeInTheDocument();
  });

  it('고른 설비가 조회 결과에서 빠지면 오른쪽도 고르라는 말로 돌아간다', async () => {
    const user = userEvent.setup();
    let narrowed = false;
    const routes: StubRoute[] = [
      {
        match: (request) => isPath(request, '/maintenance/collection-channels'),
        respond: () => jsonResponse(channelListResponse()),
      },
      {
        match: (request) => isPath(request, '/mdm/equipments'),
        respond: () =>
          jsonResponse(
            equipmentListResponse(narrowed ? [] : equipmentItems, narrowed ? 0 : undefined),
          ),
      },
      {
        match: (request) => isPath(request, '/mdm/plants'),
        respond: () => jsonResponse(plantListResponse()),
      },
    ];

    renderWithProviders(
      <SessionProvider>
        <CollectionChannelScreen />
      </SessionProvider>,
      { session: null, fetch: createStubFetch(routes) },
    );
    await pickEquipmentAt(0);
    await within(channelPane()).findByText('CYCLE_TIME');

    narrowed = true;
    await user.type(
      within(filterBox()).getByRole('searchbox', { name: t.equipment.searchLabel }),
      '없는설비',
    );
    await user.click(within(filterBox()).getByRole('button', { name: messages.common.search }));

    expect(await screen.findByText(t.channels.noEquipmentTitle)).toBeInTheDocument();
  });
});

describe('W-05-07 — 공장 선택 목록', () => {
  const withPlants = (respond: () => Response): StubRoute[] => [
    {
      match: (request) => isPath(request, '/maintenance/collection-channels'),
      respond: () => jsonResponse(channelListResponse()),
    },
    {
      match: (request) => isPath(request, '/mdm/equipments'),
      respond: () => jsonResponse(equipmentListResponse()),
    },
    { match: (request) => isPath(request, '/mdm/plants'), respond },
  ];

  it('불러오지 못하면 그 사실을 말한다', async () => {
    renderWithProviders(
      <SessionProvider>
        <CollectionChannelScreen />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch(withPlants(() => jsonResponse({ errors: [] }, { status: 500 }))),
      },
    );

    expect(await screen.findByText(t.optionsLoadFailed)).toBeInTheDocument();
  });

  it('잘렸을 뿐이면 잘렸다고만 말한다', async () => {
    renderWithProviders(
      <SessionProvider>
        <CollectionChannelScreen />
      </SessionProvider>,
      {
        session: null,
        fetch: createStubFetch(
          withPlants(() =>
            jsonResponse({
              items: [{ plantId: 11, plantCode: 'P1', plantName: '가상 1공장', isActive: true }],
              page: { page: 1, size: 100, total: 9 },
            }),
          ),
        ),
      },
    );

    expect(await screen.findByText(t.optionsTruncated)).toBeInTheDocument();
    expect(screen.queryByText(t.optionsLoadFailed)).not.toBeInTheDocument();
  });
});

describe('W-05-07 — 목록 접기(#350)', () => {
  afterEach(() => {
    window.localStorage.removeItem('omf-mes:collection-channel:split:collapsed');
  });

  it('접으면 「목록 N건」 탭이 서고, 펼쳐도 고른 설비 · 검색어 · 채널 조건이 그대로다', async () => {
    const user = userEvent.setup();
    renderScreen();
    await pickFirstEquipment();
    await within(channelPane()).findByText('CYCLE_TIME');
    const search = within(filterBox()).getByRole('searchbox', { name: t.equipment.searchLabel });
    await user.type(search, '성형');
    await user.click(
      within(channelPane()).getByRole('checkbox', { name: messages.common.includeInactive }),
    );
    const split = document.querySelector('.list-detail-split')!;

    await user.click(
      screen.getAllByRole('button', { name: messages.common.inspectionHub.listCollapse })[0]!,
    );
    expect(split).toHaveAttribute('data-left-collapsed', 'true');
    const tab = split.querySelector<HTMLElement>('.po-board-list-tab');
    expect(tab).toHaveTextContent('목록3건');

    await user.click(tab!);
    expect(split).not.toHaveAttribute('data-left-collapsed');
    expect(
      screen.getByRole('button', { name: t.equipment.selectLabel('EQ-101', '가상 성형기 1호') }),
    ).toHaveAttribute('aria-current', 'true');
    expect(search).toHaveValue('성형');
    expect(
      within(channelPane()).getByRole('checkbox', { name: messages.common.includeInactive }),
    ).toBeChecked();
  });
});
