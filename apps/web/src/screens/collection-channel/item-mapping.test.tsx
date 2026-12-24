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
  planListResponse,
  plantListResponse,
  specListResponse,
  uomListResponse,
  versionListResponse,
} from './fixtures';
import { CollectionChannelScreen } from './screen';
import type { CollectionChannel } from './types';

const t = messages.collectionChannel;

const isPath = (request: Request, path: string): boolean => new URL(request.url).pathname === path;

const queryOf = (request: Request): URLSearchParams => new URL(request.url).searchParams;

interface Options {
  writes?: Request[];
  reads?: Request[];
  channels?: CollectionChannel[];
  failPath?: string;
  emptySpecs?: boolean;
  failUoms?: boolean;
}

const channels: CollectionChannel[] = [
  makeChannel(7001, 'CYCLE_TIME', { signalName: '사이클 타임', unitCode: 'SEC' }),
  makeChannel(7002, 'LINKED', { unitCode: 'SEC', inspectionItemId: 5001 }),
];

const routes = (options: Options): StubRoute[] => {
  const track = (request: Request): void => {
    options.reads?.push(request);
  };
  const fail = (path: string): boolean => options.failPath === path;

  return [
    {
      match: (request) => isPath(request, '/maintenance/collection-channels/observations'),
      respond: () => jsonResponse(observationListResponse()),
    },
    {
      match: (request) =>
        request.method !== 'GET' && isPath(request, '/maintenance/collection-channels'),
      respond: (request) => {
        options.writes?.push(request);

        return jsonResponse(makeChannel(7100, 'NEW'), { status: 201 });
      },
    },
    {
      match: (request) =>
        request.method === 'PUT' && isPath(request, '/maintenance/collection-channels/7002'),
      respond: (request) => {
        options.writes?.push(request);

        return jsonResponse(makeChannel(7002, 'LINKED'));
      },
    },
    {
      match: (request) => isPath(request, '/maintenance/collection-channels/7002'),
      respond: () => jsonResponse(makeChannel(7002, 'LINKED'), { headers: { ETag: 'W/"5"' } }),
    },
    {
      match: (request) => isPath(request, '/maintenance/collection-channels'),
      respond: () => jsonResponse(channelListResponse(options.channels ?? channels)),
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
      respond: () =>
        options.failUoms === true
          ? jsonResponse({ errors: [] }, { status: 500 })
          : jsonResponse(uomListResponse()),
    },
    {
      match: (request) => isPath(request, '/quality/inspection-plans'),
      respond: (request) => {
        track(request);

        return fail('/quality/inspection-plans')
          ? jsonResponse({ errors: [] }, { status: 500 })
          : jsonResponse(planListResponse());
      },
    },
    {
      match: (request) => isPath(request, '/quality/inspection-plan-versions/4101/items'),
      respond: (request) => {
        track(request);

        return jsonResponse(specListResponse(options.emptySpecs === true ? [] : undefined));
      },
    },
    {
      match: (request) => isPath(request, '/quality/inspection-plan-versions'),
      respond: (request) => {
        track(request);

        return jsonResponse(versionListResponse());
      },
    },
  ];
};

const renderScreen = (options: Options = {}) =>
  renderWithProviders(
    <SessionProvider>
      <CollectionChannelScreen />
    </SessionProvider>,
    { session: null, fetch: createStubFetch(routes(options)) },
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

const choose = async (label: string, optionName: string | RegExp): Promise<void> => {
  const user = userEvent.setup();

  await user.click(dialog().getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: optionName }));
};

const openCreate = async (): Promise<void> => {
  const user = userEvent.setup();

  await pickFirstEquipment();
  await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));
  await screen.findByRole('dialog');
};

const bodyOf = async (request: Request): Promise<Record<string, unknown>> =>
  (await request.clone().json()) as Record<string, unknown>;

const onlyWrite = (writes: readonly Request[]): Request => {
  const [first] = writes;

  if (first === undefined) throw new Error('나간 쓰기가 없습니다.');

  return first;
};

describe('W-05-07 ③ — 세 칸을 차례로 좁힌다', () => {
  it('창을 열면 검사기준을 조회한다', async () => {
    const reads: Request[] = [];

    renderScreen({ reads });
    await openCreate();

    await waitFor(() => expect(reads.length).toBeGreaterThan(0));
    expect(new URL(reads[0]?.url ?? '').pathname).toBe('/quality/inspection-plans');
  });

  it('기준을 고르면 그 기준의 버전만 조회한다', async () => {
    const reads: Request[] = [];

    renderScreen({ reads });
    await openCreate();
    await choose(t.itemPicker.planLabel, /IP-101/);

    await waitFor(() =>
      expect(reads.some((request) => isPath(request, '/quality/inspection-plan-versions'))).toBe(
        true,
      ),
    );

    const versionRead = reads.find((request) =>
      isPath(request, '/quality/inspection-plan-versions'),
    );

    expect(queryOf(versionRead as Request).get('inspectionPlanId')).toBe('4001');
  });
});

describe('W-05-07 ③ — 잇고 끊는다', () => {
  it('고른 항목이 등록 요청에 실린다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openCreate();
    await user.type(dialog().getByRole('textbox', { name: /채널명/ }), 'NEW_CHANNEL');
    await choose(t.itemPicker.planLabel, /IP-101/);
    await choose(t.itemPicker.versionLabel, /Rev 2/);
    await choose(t.itemPicker.itemLabel, /사이클 타임/);
    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((await bodyOf(onlyWrite(writes))).inspectionItemId).toBe(5001);
  });

  it('잇지 않고도 등록할 수 있고 그때는 아예 싣지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openCreate();
    await user.type(dialog().getByRole('textbox', { name: /채널명/ }), 'NEW_CHANNEL');
    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect('inspectionItemId' in (await bodyOf(onlyWrite(writes)))).toBe(false);
  });

  it('연결 해제를 누르면 끊긴 상태로 저장된다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: /^LINKED( \(미사용\))?$/ }));
    await screen.findByRole('dialog');

    await user.click(dialog().getByRole('button', { name: t.itemPicker.unmapAction }));
    expect(dialog().queryByText(t.itemPicker.mappedUnknown)).not.toBeInTheDocument();

    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((await bodyOf(onlyWrite(writes))).inspectionItemId).toBeNull();
  });
});
