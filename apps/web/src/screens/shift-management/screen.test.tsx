import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { SHIFT_LIST_KEY } from '../../patterns/shift-list';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { ShiftManagementScreen } from './screen';

const t = messages.shiftManagement;
const td = t.dialog;

const PLANT = {
  plantId: 8401,
  businessUnitId: 8301,
  legalEntityId: 8201,
  plantCode: 'G1',
  plantName: '합성 1공장',
  timezoneCode: 'Asia/Ho_Chi_Minh',
  isActive: true,
};

const shift = (
  id: number,
  code: string,
  name: string,
  start: string,
  end: string,
  processTypeCode: string | null = null,
) => ({
  shiftId: id,
  plantId: 8401,
  shiftCode: code,
  shiftName: name,
  startTime: start,
  endTime: end,
  crossesMidnight: end <= start,
  processTypeCode,
  isActive: true,
});

const PROCESS_TYPES = [
  { code: 'MOLDING', codeName: '사출', nameVi: null, isActive: true, displayOrder: 10 },
  { code: 'ASSEMBLY', codeName: '조립', nameVi: null, isActive: true, displayOrder: 20 },
];

const SHIFTS = [
  shift(2, 'N', '합성 야간', '20:00:00', '08:00:00'),
  shift(1, 'D', '합성 주간', '08:00:00', '20:00:00'),
];

interface Write {
  method: string;
  path: string;
  body: unknown;
  headers: Headers;
}

const setup = (
  options: {
    referenceCount?: number;
    shifts?: ReturnType<typeof shift>[];
    scopes?: { businessUnitId: number; plantId?: number }[];
    respondWrite?: (path: string) => Response | undefined;
  } = {},
) => {
  const writes: Write[] = [];
  const listQueries: URL[] = [];
  const detailGets: string[] = [];
  const pathOf = (request: Request) => new URL(request.url).pathname;
  const isGet = (request: Request, path: string) =>
    request.method === 'GET' && pathOf(request) === path;
  const page = (items: unknown[]) => ({ items, page: { page: 1, size: 200, total: items.length } });
  const referenceCount = options.referenceCount ?? 0;

  const routes: StubRoute[] = [
    { match: (r) => isGet(r, '/mdm/plants'), respond: () => jsonResponse(page([PLANT])) },
    {
      match: (r) =>
        isGet(r, '/mdm/code-values') &&
        new URL(r.url).searchParams.get('codeGroupCode') === 'PROCESS_TYPE',
      respond: () => jsonResponse(page(PROCESS_TYPES)),
    },
    {
      match: (r) => isGet(r, '/mdm/shifts'),
      respond: (r) => {
        listQueries.push(new URL(r.url));
        return jsonResponse(page(options.shifts ?? SHIFTS));
      },
    },
    {
      match: (r) => r.method === 'GET' && /^\/mdm\/shifts\/\d+$/.test(pathOf(r)),
      respond: (r) => {
        detailGets.push(pathOf(r));
        return jsonResponse(
          {
            shift: (options.shifts ?? SHIFTS).find(
              (each) => String(each.shiftId) === pathOf(r).split('/').at(-1),
            ),
            editability: {
              codeEditable: referenceCount === 0,
              reason: referenceCount === 0 ? 'EDITABLE' : 'REFERENCED',
              referenceCount,
            },
          },
          { headers: { ETag: '5' } },
        );
      },
    },
    {
      match: (r) => r.method !== 'GET' && pathOf(r).startsWith('/mdm/shifts'),
      respond: async (r) => {
        const text = await r.clone().text();
        const body: unknown = text === '' ? null : JSON.parse(text);
        writes.push({ method: r.method, path: pathOf(r), body, headers: r.headers });
        const override = options.respondWrite?.(pathOf(r));
        if (override !== undefined) return override;
        const saved = { ...SHIFTS[1], ...(body as object) };
        return jsonResponse(saved, {
          status: r.method === 'POST' && pathOf(r) === '/mdm/shifts' ? 201 : 200,
          headers: { ETag: '6' },
        });
      },
    },
  ];

  const { queryClient } = renderWithProviders(
    <SessionProvider>
      <ShiftManagementScreen />
    </SessionProvider>,
    {
      fetch: createStubFetch(routes),
      route: '/master-data/shifts',
      dataRouter: true,
      session: {
        ...SYNTHETIC_SESSION,
        scopes: options.scopes ?? [{ businessUnitId: 8301, plantId: 8401 }],
        permissions: ['W-06-26'],
      },
    },
  );

  return { user: userEvent.setup(), writes, listQueries, detailGets, queryClient };
};

const table = async () => within(await screen.findByRole('table', { name: t.tableLabel }));

type User = ReturnType<typeof userEvent.setup>;

const tf = messages.screenPatterns.timeField;

const pickTime = async (user: User, which: 'start' | 'end', value: string) => {
  const [hour, minute] = value.split(':');
  await user.click(
    screen.getByRole('button', { name: tf.open(which === 'start' ? td.start : td.end) }),
  );
  const hours = screen.getByRole('listbox', {
    name: which === 'start' ? td.startHour : td.endHour,
  });
  await user.click(within(hours).getByRole('option', { name: hour }));
  const minutes = screen.getByRole('listbox', {
    name: which === 'start' ? td.startMinute : td.endMinute,
  });
  await user.click(within(minutes).getByRole('option', { name: minute }));
};

describe('ShiftManagementScreen — 교대 관리 W-06-26 (#318)', () => {
  it('공장의 교대를 시작 시간 차례로 보이고, 자정을 넘는 교대의 종료 시간은 「다음 날 HH:MM」로 적는다', async () => {
    const { listQueries } = setup();
    const rows = (await table()).getAllByRole('row').slice(1);
    const [day, night] = rows;
    if (day === undefined || night === undefined) throw new Error('교대 두 줄이 없다');

    expect(rows.map((row) => within(row).getAllByRole('cell')[0]?.textContent)).toEqual(['D', 'N']);
    expect(within(day).getByText('08:00')).toBeInTheDocument();
    expect(within(day).getByText('20:00')).toBeInTheDocument();
    expect(within(night).getByText(t.values.nextDayEnd('08:00'))).toBeInTheDocument();
    expect(screen.getByText(messages.common.paneList.count(2))).toBeInTheDocument();
    expect(listQueries[0]?.searchParams.get('plantId')).toBe('8401');
    expect(listQueries[0]?.searchParams.get('includeInactive')).toBe('true');
  });

  it('추가 — 코드를 미리 채우고, 필수 칸이 다 차야 [저장]이 켜지며, 공장과 HH:MM:SS 시간을 보낸다', async () => {
    const { user, writes } = setup();
    await user.click(await screen.findByRole('button', { name: '교대' }));
    const dialog = within(await screen.findByRole('dialog', { name: td.addTitle }));

    expect(dialog.queryByRole('button', { name: /닫기/ })).toBeNull();
    const code = dialog.getByLabelText(td.code, { exact: false });
    expect(code).toHaveValue('S01');
    expect(dialog.getByRole('button', { name: td.save })).toBeDisabled();
    expect(dialog.getByRole('textbox', { name: td.start })).not.toHaveAttribute('aria-invalid');
    expect(
      dialog.getByRole('textbox', { name: td.start }).closest('.time-picker-trigger'),
    ).toHaveAttribute('data-empty');

    await user.clear(code);
    expect(dialog.getByRole('button', { name: td.save })).toBeDisabled();
    await user.type(code, 'N2');
    await user.type(dialog.getByLabelText(td.name, { exact: false }), '야간 2');
    await pickTime(user, 'start', '22:00');
    await pickTime(user, 'end', '06:00');
    expect(dialog.queryByText(/다음 날/)).toBeNull();
    expect(dialog.getByRole('button', { name: td.save })).toBeEnabled();
    await user.click(dialog.getByRole('button', { name: td.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({
      method: 'POST',
      path: '/mdm/shifts',
      body: {
        plantId: 8401,
        shiftCode: 'N2',
        shiftName: '야간 2',
        startTime: '22:00:00',
        endTime: '06:00:00',
        processTypeCode: null,
      },
    });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: td.addTitle })).toBeNull());
  });

  it('공정 유형 — 목록에 유형 이름, 비운 교대는 「공통」으로 보이고 등록 때 고른 유형을 보낸다', async () => {
    const { user, writes } = setup({
      shifts: [
        shift(1, 'S01', '사출 주간', '06:00:00', '18:00:00', 'MOLDING'),
        shift(3, 'S03', '조립 주간', '08:00:00', '20:00:00', 'ASSEMBLY'),
        shift(5, 'S05', '검사 주간', '07:00:00', '19:00:00'),
      ],
    });
    const rows = (await table()).getAllByRole('row').slice(1);
    await waitFor(() => expect(within(rows[0]!).getByText('사출')).toBeInTheDocument());
    expect(within(rows[1]!).getByText(t.values.commonShift)).toBeInTheDocument();
    expect(within(rows[2]!).getByText('조립')).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: '교대' }));
    const dialog = within(await screen.findByRole('dialog', { name: td.addTitle }));
    await user.type(dialog.getByLabelText(td.name, { exact: false }), '조립 야간');
    await pickTime(user, 'start', '20:00');
    await pickTime(user, 'end', '08:00');
    await user.click(dialog.getByRole('combobox', { name: td.processType }));
    await user.click(await screen.findByRole('option', { name: '조립' }));
    await user.click(dialog.getByRole('button', { name: td.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.body).toMatchObject({ shiftName: '조립 야간', processTypeCode: 'ASSEMBLY' });
  });

  it('공정 유형 — 수정 창은 저장된 유형을 보이고 「공통」으로 바꾸면 null 을 보낸다', async () => {
    const { user, writes } = setup({
      shifts: [shift(3, 'S03', '조립 주간', '08:00:00', '20:00:00', 'ASSEMBLY')],
    });
    await user.click((await table()).getByRole('button', { name: t.editRow('조립 주간') }));
    const dialog = within(await screen.findByRole('dialog', { name: td.editTitle }));
    const type = dialog.getByRole('combobox', { name: td.processType });
    await waitFor(() => expect(type).toHaveTextContent('조립'));

    await user.click(type);
    await user.click(await screen.findByRole('option', { name: td.processTypeCommon }));
    await user.click(dialog.getByRole('button', { name: td.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.body).toMatchObject({ shiftCode: 'S03', processTypeCode: null });
  });

  it('수정 — 상세의 ETag 로 잠그고 고친 시각을 보낸다', async () => {
    const { user, writes } = setup();
    await user.click((await table()).getByRole('button', { name: t.editRow('합성 주간') }));
    const dialog = within(await screen.findByRole('dialog', { name: td.editTitle }));
    await waitFor(() =>
      expect(dialog.getByLabelText(td.name, { exact: false })).toHaveValue('합성 주간'),
    );

    await pickTime(user, 'end', '19:30');
    await user.click(dialog.getByRole('button', { name: td.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({
      method: 'PUT',
      path: '/mdm/shifts/1',
      body: { shiftCode: 'D', shiftName: '합성 주간', startTime: '08:00:00', endTime: '19:30:00' },
    });
    expect(writes[0]?.headers.get('If-Match')).toBe('5');
  });

  it('휴식 — 칸을 다 채워야 [저장]이 켜지고 휴식을 통째로 HH:MM:SS 로 보낸다(서버 #1215)', async () => {
    const { user, writes } = setup();
    expect((await table()).getAllByText(t.values.noBreak).length).toBeGreaterThan(0);
    await user.click((await table()).getByRole('button', { name: t.editRow('합성 주간') }));
    const dialog = within(await screen.findByRole('dialog', { name: td.editTitle }));
    await waitFor(() =>
      expect(dialog.getByLabelText(td.name, { exact: false })).toHaveValue('합성 주간'),
    );
    expect(dialog.getByText(td.breakEmpty)).toBeVisible();
    await user.click(dialog.getByRole('button', { name: td.breakAdd }));
    expect(dialog.getByRole('button', { name: td.save })).toBeDisabled();
    await user.type(dialog.getByRole('textbox', { name: td.breakName(1) }), '점심');
    for (const [edge, value] of [
      ['start', '12:00'],
      ['end', '13:00'],
    ] as const) {
      const [hour, minute] = value.split(':');
      await user.click(
        screen.getByRole('button', {
          name: tf.open(edge === 'start' ? td.breakStart(1) : td.breakEnd(1)),
        }),
      );
      await user.click(
        within(
          screen.getByRole('listbox', {
            name: edge === 'start' ? td.breakStartHour(1) : td.breakEndHour(1),
          }),
        ).getByRole('option', { name: hour }),
      );
      await user.click(
        within(
          screen.getByRole('listbox', {
            name: edge === 'start' ? td.breakStartMinute(1) : td.breakEndMinute(1),
          }),
        ).getByRole('option', { name: minute }),
      );
    }
    await user.click(dialog.getByRole('button', { name: td.save }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect((writes[0]?.body as { breaks: unknown }).breaks).toEqual([
      { breakName: '점심', startTime: '12:00:00', endTime: '13:00:00' },
    ]);
  });

  it('작업·실적에 쓰인 교대는 코드 칸을 잠그고 코드를 보내지 않는다', async () => {
    const { user, writes } = setup({ referenceCount: 3 });
    await user.click((await table()).getByRole('button', { name: t.editRow('합성 야간') }));
    const dialog = within(await screen.findByRole('dialog', { name: td.editTitle }));

    await waitFor(() => expect(dialog.getByLabelText(td.code, { exact: false })).toBeDisabled());
    expect(dialog.getByLabelText(td.code, { exact: false })).toHaveAccessibleDescription(
      td.codeLocked(3),
    );
    expect(dialog.getByText(td.codeLocked(3))).toHaveClass('visually-hidden');
    expect(
      dialog
        .getAllByTitle(td.codeLocked(3))
        .some((el) => el.classList.contains('locked-field-icon')),
    ).toBe(true);
    await user.click(dialog.getByRole('button', { name: td.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.body).not.toHaveProperty('shiftCode');
  });

  it('사용 중지 — 목록 관리 칸에서 확인 뒤 :deactivate 를 ETag 와 함께 보낸다', async () => {
    const { user, writes } = setup();
    await user.click((await table()).getByRole('button', { name: t.deactivateRow('합성 야간') }));

    const confirm = within(await screen.findByRole('dialog', { name: t.deactivateDialog.title }));
    expect(confirm.getByText(t.deactivateDialog.body('합성 야간'))).toBeInTheDocument();
    await waitFor(() =>
      expect(confirm.getByRole('button', { name: t.deactivateDialog.confirm })).toBeEnabled(),
    );
    await user.click(confirm.getByRole('button', { name: t.deactivateDialog.confirm }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ method: 'POST', path: '/mdm/shifts/2:deactivate' });
    expect(writes[0]?.headers.get('If-Match')).toBe('5');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: t.deactivateDialog.title })).toBeNull(),
    );
  });

  it('사용 중지하면 다른 화면이 받아 둔 교대 목록을 낡은 것으로 돌려 다음에 다시 받게 한다', async () => {
    const { user, writes, queryClient } = setup();
    const listOfOtherScreen = [...SHIFT_LIST_KEY, { includeInactive: true }];
    queryClient.setQueryData(listOfOtherScreen, {
      items: [],
      page: { page: 1, size: 200, total: 0 },
      truncated: false,
    });

    await user.click((await table()).getByRole('button', { name: t.deactivateRow('합성 야간') }));
    const confirm = within(await screen.findByRole('dialog', { name: t.deactivateDialog.title }));
    await waitFor(() =>
      expect(confirm.getByRole('button', { name: t.deactivateDialog.confirm })).toBeEnabled(),
    );
    await user.click(confirm.getByRole('button', { name: t.deactivateDialog.confirm }));

    await waitFor(() => expect(writes).toHaveLength(1));
    await waitFor(() =>
      expect(queryClient.getQueryState(listOfOtherScreen)?.isInvalidated).toBe(true),
    );
  });

  it('같은 공장에 이미 있는 코드(사용 중지 포함)는 저장 전에 칸에서 알리고 [저장]을 끈다', async () => {
    const { user, writes } = setup({
      shifts: [
        ...SHIFTS,
        { ...shift(3, 'X', '합성 예전', '06:00:00', '14:00:00'), isActive: false },
      ],
    });
    await user.click(await screen.findByRole('button', { name: '교대' }));
    const dialog = within(await screen.findByRole('dialog', { name: td.addTitle }));
    await user.clear(dialog.getByLabelText(td.code, { exact: false }));
    await user.type(dialog.getByLabelText(td.code, { exact: false }), 'X');
    await user.type(dialog.getByLabelText(td.name, { exact: false }), '오후');
    await pickTime(user, 'start', '14:00');
    await pickTime(user, 'end', '22:00');
    expect(dialog.getByText(td.codeTaken)).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: td.save })).toBeDisabled();
    expect(writes).toHaveLength(0);
  });

  it('미사용 교대는 [재사용]만 있고 확인 뒤 :activate 를 ETag 와 함께 보낸다', async () => {
    const { user, writes } = setup({
      shifts: [
        shift(1, 'D', '합성 주간', '08:00:00', '20:00:00'),
        { ...shift(2, 'N', '합성 야간', '20:00:00', '08:00:00'), isActive: false },
      ],
    });
    const rows = await table();
    expect(rows.queryByRole('button', { name: t.editRow('합성 야간') })).toBeNull();
    await user.click(rows.getByRole('button', { name: t.activateRow('합성 야간') }));
    const confirm = within(await screen.findByRole('dialog', { name: t.activateDialog.title }));
    expect(confirm.getByText(t.activateDialog.body('합성 야간'))).toBeInTheDocument();
    await waitFor(() =>
      expect(confirm.getByRole('button', { name: t.activateDialog.confirm })).toBeEnabled(),
    );
    await user.click(confirm.getByRole('button', { name: t.activateDialog.confirm }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ method: 'POST', path: '/mdm/shifts/2:activate' });
    expect(writes[0]?.headers.get('If-Match')).toBe('5');
  });
});

describe('ShiftManagementScreen — 공장이 지정되지 않은 계정', () => {
  it('「전체」로 공장 조건 없이 모든 교대를 보이고 공장 열을 둔다', async () => {
    const { listQueries } = setup({ scopes: [{ businessUnitId: 8301 }] });
    const grid = await table();
    expect(grid.getByRole('columnheader', { name: t.columns.plant })).toBeInTheDocument();
    expect(grid.getAllByText(PLANT.plantName)).toHaveLength(2);
    expect(listQueries[0]?.searchParams.has('plantId')).toBe(false);
  });
});
