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
  observationListResponse,
  plantListResponse,
  scopeItemsResponse,
  scopeProcessesResponse,
} from './fixtures';
import { CollectionChannelScreen } from './screen';
import type { CollectionChannel } from './types';

const t = messages.collectionChannel;

const isPath = (request: Request, path: string): boolean => new URL(request.url).pathname === path;

const detailPath = (id: number): string => `/maintenance/collection-channels/${String(id)}`;

const uomListResponse = () => ({
  items: [
    { uomId: 1, uomCode: 'SEC', uomName: '초', decimalScale: 2, isActive: true },
    { uomId: 2, uomCode: 'CEL', uomName: '섭씨', decimalScale: 1, isActive: true },
  ],
  page: { page: 1, size: 100, total: 2 },
});

interface WriteStubOptions {
  writes: Request[];
  channels?: CollectionChannel[];
  writeStatus?: number;
  writeBody?: unknown;
  etag?: string;
  detail?: CollectionChannel;
}

const stub = (options: WriteStubOptions): StubRoute[] => [
  {
    match: (request) => isPath(request, '/mdm/items'),
    respond: () => jsonResponse(scopeItemsResponse()),
  },
  {
    match: (request) => new URL(request.url).pathname.startsWith('/mdm/items/'),
    respond: (request) => {
      const itemId = Number(new URL(request.url).pathname.split('/').at(-1));
      const item = scopeItemsResponse().items.find((row) => row.itemId === itemId);

      return item === undefined
        ? jsonResponse({ errors: [] }, { status: 404 })
        : jsonResponse({ item });
    },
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
    match: (request) =>
      request.method !== 'GET' && isPath(request, '/maintenance/collection-channels'),
    respond: (request) => {
      options.writes.push(request);

      return options.writeStatus === undefined
        ? jsonResponse(makeChannel(7100, 'NEW'), { status: 201 })
        : jsonResponse(options.writeBody ?? { errors: [] }, { status: options.writeStatus });
    },
  },
  {
    match: (request) => request.method === 'PUT' && isPath(request, detailPath(7003)),
    respond: (request) => {
      options.writes.push(request);

      return options.writeStatus === undefined
        ? jsonResponse(makeChannel(7003, 'BARREL_TEMP'))
        : jsonResponse(options.writeBody ?? { errors: [] }, { status: options.writeStatus });
    },
  },
  {
    match: (request) => request.method === 'GET' && isPath(request, detailPath(7003)),
    respond: () =>
      jsonResponse(
        options.detail ??
          makeChannel(7003, 'BARREL_TEMP', { signalName: '배럴 온도', unitCode: 'CEL' }),
        { headers: { ETag: options.etag ?? 'W/"7"' } },
      ),
  },
  {
    match: (request) => isPath(request, '/maintenance/collection-channels'),
    respond: () => jsonResponse(channelListResponse(options.channels ?? channelItems)),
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

const renderScreen = (options: WriteStubOptions) =>
  renderWithProviders(
    <SessionProvider>
      <CollectionChannelScreen />
    </SessionProvider>,
    { session: null, fetch: createStubFetch(stub(options)) },
  );

const channelPane = (): HTMLElement => screen.getByRole('region', { name: t.channels.paneTitle });
const formDialog = (): HTMLElement => screen.getByRole('dialog');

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

const onlyWrite = (writes: readonly Request[]): Request => {
  const [first] = writes;

  if (first === undefined) throw new Error('나간 쓰기가 없습니다.');

  return first;
};

const bodyOf = async (request: Request): Promise<Record<string, unknown>> =>
  (await request.clone().json()) as Record<string, unknown>;

describe('W-05-07 ② — 채널을 더한다', () => {
  it('설비를 고르기 전에는 채널 추가가 서지 않는다', async () => {
    renderScreen({ writes: [] });

    expect(await screen.findByText(t.channels.noEquipmentTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.addChannel })).not.toBeInTheDocument();
  });

  it('채널 추가를 누르면 등록 창이 열린다', async () => {
    const user = userEvent.setup();

    renderScreen({ writes: [] });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    expect(await screen.findByRole('dialog', { name: t.form.createTitle })).toBeInTheDocument();
  });

  it('등록 창이 어느 설비에 더하는지 말하고 옮길 수 없다고 밝힌다', async () => {
    const user = userEvent.setup();

    renderScreen({ writes: [] });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(await screen.findByRole('dialog'));

    expect(
      dialog.getByText(t.form.equipmentFixed('EQ-101', '가상 성형기 1호')),
    ).toBeInTheDocument();
    expect(
      dialog.getByRole('button', { name: t.actionReasons.equipmentFixed }),
    ).toBeInTheDocument();
  });

  it('채널명이 비어 있으면 저장이 꺼져 있고, 채우면 켜진다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());
    const save = dialog.getByRole('button', { name: messages.common.save });
    const channelKey = dialog.getByRole('textbox', { name: /채널명/ });

    expect(save).toBeDisabled();

    await user.type(channelKey, '   ');
    expect(save).toBeDisabled();

    await user.clear(channelKey);
    await user.type(channelKey, 'NEW_CHANNEL');
    expect(save).toBeEnabled();

    await user.clear(channelKey);
    expect(save).toBeDisabled();
    expect(writes).toHaveLength(0);
  });

  it('고른 설비에 매인 등록 요청이 나간다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'NEW_CHANNEL');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));

    const request = onlyWrite(writes);

    expect(request.method).toBe('POST');
    expect(await bodyOf(request)).toEqual({
      equipmentId: 3001,
      channelKey: 'NEW_CHANNEL',
      itemId: null,
      processId: null,
    });
  });

  it('등록에 멱등 키가 실린다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'NEW_CHANNEL');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(onlyWrite(writes).headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('등록에는 잠금 토큰을 싣지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'NEW_CHANNEL');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(onlyWrite(writes).headers.get('If-Match')).toBeNull();
  });

  it('저장에 성공하면 창이 닫힌다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'NEW_CHANNEL');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('W-05-07 ② — 채널을 고친다', () => {
  const openEdit = async (): Promise<void> => {
    const user = userEvent.setup();

    await pickFirstEquipment();
    await user.click(
      within(channelPane()).getByRole('button', { name: /^BARREL_TEMP( \(미사용\))?$/ }),
    );
  };

  it('채널명을 누르면 수정 창이 그 값으로 열린다', async () => {
    renderScreen({ writes: [] });
    await openEdit();

    const dialog = within(await screen.findByRole('dialog', { name: t.form.editTitle }));

    expect(dialog.getByRole('textbox', { name: /신호 이름/ })).toHaveValue('배럴 온도');
  });

  it('수정 창의 채널명은 입력칸이 아니라 값 표기다', async () => {
    renderScreen({ writes: [] });
    await openEdit();

    const dialog = within(await screen.findByRole('dialog'));

    expect(dialog.queryByRole('textbox', { name: /채널명/ })).not.toBeInTheDocument();
    expect(
      dialog.getByRole('button', { name: t.actionReasons.channelKeyFixed }),
    ).toBeInTheDocument();
  });

  it('수정에 상세가 준 잠금 토큰이 실린다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes, etag: 'W/"42"' });
    await openEdit();

    const dialog = within(await screen.findByRole('dialog'));

    await user.clear(dialog.getByRole('textbox', { name: /신호 이름/ }));
    await user.type(dialog.getByRole('textbox', { name: /신호 이름/ }), '배럴 온도 3구역');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));

    const request = onlyWrite(writes);

    expect(request.method).toBe('PUT');
    expect(request.headers.get('If-Match')).toBe('W/"42"');
  });

  it('이름만 고쳐도 이어 둔 검사 항목과 사용 여부가 그대로 실려 나간다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    const linked = makeChannel(7003, 'BARREL_TEMP', {
      signalName: '배럴 온도',
      unitCode: 'CEL',
      inspectionItemId: 5009,
      isActive: false,
    });

    renderScreen({
      writes,
      channels: [channelItems[0] as CollectionChannel, linked],
      detail: linked,
    });
    await openEdit();

    const dialog = within(await screen.findByRole('dialog'));

    await user.type(dialog.getByRole('textbox', { name: /신호 이름/ }), ' 3구역');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(await bodyOf(onlyWrite(writes))).toEqual({
      signalName: '배럴 온도 3구역',
      unitCode: 'CEL',
      inspectionItemId: 5009,
      itemId: null,
      processId: null,
      isActive: false,
    });
  });

  it('신호 이름을 비우면 빈 값으로 보내 지운다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openEdit();

    const dialog = within(await screen.findByRole('dialog'));

    await user.clear(dialog.getByRole('textbox', { name: /신호 이름/ }));
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((await bodyOf(onlyWrite(writes))).signalName).toBe('');
  });
});

describe('W-05-07 ② — 저장이 실패하면', () => {
  it('유일 위반은 채널명 칸에 붙는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({
      writes,
      writeStatus: 400,
      writeBody: {
        errors: [
          {
            scope: 'field',
            field: 'channelKey',
            code: 'DUPLICATE',
            message: '이 설비에 같은 이름의 채널이 이미 있습니다.',
          },
        ],
      },
    });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'CYCLE_TIME');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    expect(await dialog.findByText(t.validation.duplicateScope('CYCLE_TIME'))).toBeInTheDocument();
    expect(dialog.getByRole('textbox', { name: /채널명/ })).toBeInvalid();
  });

  it('창이 열린 채로 남는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes, writeStatus: 500 });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'NEW_CHANNEL');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('등록 실패에는 다시 불러오기를 내지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({
      writes,
      writeStatus: 409,
      writeBody: { conflictCause: 'user', message: '다른 사용자가 먼저 고쳤습니다.' },
    });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'NEW_CHANNEL');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(
      dialog.queryByRole('button', { name: messages.conflict.reloadAction }),
    ).not.toBeInTheDocument();
  });

  it('수정에서 충돌하면 다시 불러올 자리를 준다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({
      writes,
      writeStatus: 409,
      writeBody: { conflictCause: 'user', message: '다른 사용자가 먼저 고쳤습니다.' },
    });
    await pickFirstEquipment();
    await user.click(
      within(channelPane()).getByRole('button', { name: /^BARREL_TEMP( \(미사용\))?$/ }),
    );

    const dialog = within(await screen.findByRole('dialog'));

    await user.type(dialog.getByRole('textbox', { name: /신호 이름/ }), ' 3구역');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    expect(
      await dialog.findByRole('button', { name: messages.conflict.reloadAction }),
    ).toBeInTheDocument();
  });

  it('서버가 붙인 오류도 그 칸을 고치면 사라진다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({
      writes,
      writeStatus: 400,
      writeBody: {
        errors: [
          {
            scope: 'field',
            field: 'channelKey',
            code: 'DUPLICATE',
            message: '이 설비에 같은 이름의 채널이 이미 있습니다.',
          },
        ],
      },
    });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());
    const box = dialog.getByRole('textbox', { name: /채널명/ });

    await user.type(box, 'CYCLE_TIME');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));
    expect(await dialog.findByText(t.validation.duplicateScope('CYCLE_TIME'))).toBeInTheDocument();

    await user.type(box, '_2');

    expect(box).not.toBeInvalid();
    expect(dialog.queryByText(t.validation.duplicateScope('CYCLE_TIME'))).not.toBeInTheDocument();
  });

  it('칸을 고치면 그 칸의 오류가 사라진다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());

    await user.click(dialog.getByRole('button', { name: messages.common.save }));
    expect(dialog.getByRole('textbox', { name: /채널명/ })).toBeInvalid();

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'N');

    expect(dialog.getByRole('textbox', { name: /채널명/ })).not.toBeInvalid();
  });
});

describe('W-05-07 ② — 창 안의 선택 목록', () => {
  it('단위 목록을 불러오지 못하면 창이 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    const routes = stub({ writes: [] }).map((route) => route);
    const withFailingUoms: StubRoute[] = [
      {
        match: (request) => isPath(request, '/mdm/uoms'),
        respond: () => jsonResponse({ errors: [] }, { status: 500 }),
      },
      ...routes,
    ];

    renderWithProviders(
      <SessionProvider>
        <CollectionChannelScreen />
      </SessionProvider>,
      { session: null, fetch: createStubFetch(withFailingUoms) },
    );
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    expect(await within(formDialog()).findByText(t.optionsLoadFailed)).toBeInTheDocument();
  });

  it('한 목록이 실패해도 다른 칸은 그 말을 하지 않는다', async () => {
    const user = userEvent.setup();
    const withFailingProcesses: StubRoute[] = [
      {
        match: (request) => isPath(request, '/mdm/processes'),
        respond: () => jsonResponse({ errors: [] }, { status: 500 }),
      },
      ...stub({ writes: [] }),
    ];

    renderWithProviders(
      <SessionProvider>
        <CollectionChannelScreen />
      </SessionProvider>,
      { session: null, fetch: createStubFetch(withFailingProcesses) },
    );
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());

    expect(await dialog.findByText(t.optionsLoadFailed)).toBeInTheDocument();
    expect(dialog.getAllByText(t.optionsLoadFailed)).toHaveLength(1);
  });
});

describe('W-05-07 ② — 창 안의 조건 축', () => {
  const openCreate = async (writes: Request[] = []): Promise<ReturnType<typeof within>> => {
    const user = userEvent.setup();

    renderScreen({ writes });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    return within(formDialog());
  };

  it('품목과 공정을 고를 자리가 있다', async () => {
    const dialog = await openCreate();

    expect(dialog.getByRole('combobox', { name: t.scope.itemLabel })).toBeInTheDocument();
    expect(dialog.getByRole('combobox', { name: t.scope.processLabel })).toBeInTheDocument();
  });

  it('두 칸 모두 「전체」를 고를 수 있고 그것이 처음 값이다', async () => {
    const user = userEvent.setup();
    const dialog = await openCreate();

    const item = dialog.getByRole('combobox', { name: t.scope.itemLabel });
    const process = dialog.getByRole('combobox', { name: t.scope.processLabel });

    expect(item).toHaveTextContent(t.scope.anyOption);
    expect(process).toHaveTextContent(t.scope.anyOption);

    await user.click(item);

    expect(screen.getByRole('option', { name: t.scope.anyOption })).toBeInTheDocument();
  });

  it('고른 조건이 등록 요청에 실린다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    const dialog = await openCreate(writes);

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'NEW_CHANNEL');

    await user.click(dialog.getByRole('combobox', { name: t.scope.itemLabel }));
    await user.click(await screen.findByRole('option', { name: /ITM-201/ }));
    await user.click(dialog.getByRole('combobox', { name: t.scope.processLabel }));
    await user.click(await screen.findByRole('option', { name: /PRC-301/ }));

    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(await bodyOf(onlyWrite(writes))).toEqual({
      equipmentId: 3001,
      channelKey: 'NEW_CHANNEL',
      itemId: 21,
      processId: 31,
    });
  });

  it('중복은 유일 범위를 담아 말한다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({
      writes,
      writeStatus: 400,
      writeBody: {
        errors: [
          {
            scope: 'field',
            field: 'channelKey',
            code: 'DUPLICATE',
            message: '이 설비에 같은 이름의 채널이 이미 있습니다.',
          },
        ],
      },
    });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'CYCLE_TIME');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    expect(await dialog.findByText(t.validation.duplicateScope('CYCLE_TIME'))).toBeInTheDocument();
    expect(
      dialog.queryByText('이 설비에 같은 이름의 채널이 이미 있습니다.'),
    ).not.toBeInTheDocument();
  });

  it('「전체」로 되돌리면 조건 없이 나간다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    const dialog = await openCreate(writes);

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'NEW_CHANNEL');

    await user.click(dialog.getByRole('combobox', { name: t.scope.itemLabel }));
    await user.click(await screen.findByRole('option', { name: /ITM-201/ }));
    await user.click(dialog.getByRole('combobox', { name: t.scope.itemLabel }));
    await user.click(await screen.findByRole('option', { name: t.scope.anyOption }));

    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((await bodyOf(onlyWrite(writes))).itemId).toBeNull();
  });

  it('이미 걸린 조건이 창에 그대로 선다', async () => {
    const user = userEvent.setup();
    const scoped = makeChannel(7103, 'SCOPED_TEMP', {
      signalName: '배럴 온도',
      unitCode: 'CEL',
      itemId: 21,
      itemCode: 'ITM-201',
    });

    renderScreen({ writes: [], channels: [...channelItems, scoped], detail: scoped });
    await pickFirstEquipment();
    await user.click(
      within(channelPane()).getByRole('button', { name: /^SCOPED_TEMP( \(미사용\))?$/ }),
    );

    const dialog = within(await screen.findByRole('dialog'));

    await waitFor(() =>
      expect(dialog.getByRole('combobox', { name: t.scope.itemLabel })).toHaveTextContent(
        /ITM-201/,
      ),
    );
    expect(dialog.getByRole('combobox', { name: t.scope.processLabel })).toHaveTextContent(
      t.scope.anyOption,
    );
  });

  it('중복이 아닌 오류는 서버 말 그대로 낸다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({
      writes,
      writeStatus: 400,
      writeBody: {
        errors: [
          {
            scope: 'field',
            field: 'channelKey',
            code: 'INVALID_FORMAT',
            message: '채널명에 쓸 수 없는 문자가 있습니다.',
          },
        ],
      },
    });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'CYCLE TIME');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    expect(await dialog.findByText('채널명에 쓸 수 없는 문자가 있습니다.')).toBeInTheDocument();
  });
});

describe('W-05-07 ② — 창을 닫으면', () => {
  it('앞서 실패한 저장의 배너가 다음 창에 남지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({
      writes,
      writeStatus: 400,
      writeBody: {
        errors: [{ scope: 'screen', code: 'INVALID', message: '저장할 수 없는 값입니다.' }],
      },
    });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    const dialog = within(formDialog());

    await user.type(dialog.getByRole('textbox', { name: /채널명/ }), 'NEW_CHANNEL');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));
    expect(await screen.findByText('저장할 수 없는 값입니다.')).toBeInTheDocument();

    await user.click(within(formDialog()).getByRole('button', { name: messages.common.cancel }));
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    expect(screen.queryByText('저장할 수 없는 값입니다.')).not.toBeInTheDocument();
  });

  it('앞서 친 값이 다음 창에 남지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen({ writes: [] });
    await pickFirstEquipment();
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    await user.type(within(formDialog()).getByRole('textbox', { name: /채널명/ }), 'TYPED');
    await user.click(within(formDialog()).getByRole('button', { name: messages.common.cancel }));
    await user.click(within(channelPane()).getByRole('button', { name: t.actions.addChannel }));

    expect(within(formDialog()).getByRole('textbox', { name: /채널명/ })).toHaveValue('');
  });
});
