import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import {
  calendarDefault,
  calendarDetail,
  calendarItems,
  calendarsResponse,
  applicationsResponse,
  equipmentsResponse,
  linesResponse,
  makeApplication,
  makeCalendar,
  pageOf,
  plantsResponse,
  referencedCode,
} from './fixtures';
import { WorkCalendarScreen } from './screen';

const t = messages.workCalendar;

const TEST_MONTH = { year: 2026, month: 8 } as const;

const isPath = (request: Request, pathname: string): boolean =>
  new URL(request.url).pathname === pathname;

interface RenderOptions {
  respondCalendars?: (request: Request) => Response;
  respondDetail?: (request: Request) => Response;
  respondWrite?: (request: Request) => Response;
  respondDays?: (request: Request) => Response;
  respondApplications?: (request: Request) => Response;
  respondPlants?: () => Response;
  respondLines?: () => Response;
  respondEquipments?: () => Response;
  respondEffective?: (request: Request) => Response;
}

const onlyWrite = (writes: readonly Request[]): Request => {
  const [first] = writes;

  if (first === undefined) throw new Error('나간 쓰기가 없습니다.');

  return first;
};

const idOf = (request: Request): number => Number(new URL(request.url).pathname.split('/').at(-1));

const renderScreen = (options: RenderOptions = {}) => {
  const sent: URL[] = [];
  const writes: Request[] = [];
  /** 일자 조회가 실어 간 조건 — 기간을 반드시 지정하는지 본다 */
  const dayRequests: URL[] = [];
  const applicationRequests: URL[] = [];
  const effectiveRequests: URL[] = [];

  const defaultDetail = (request: Request): Response => {
    const found = calendarItems.find((item) => item.workCalendarId === idOf(request));

    return found === undefined
      ? jsonResponse({ message: '없는 캘린더' }, { status: 404 })
      : jsonResponse(calendarDetail(found), { headers: { ETag: '9' } });
  };

  const applicationWrites: Request[] = [];

  const fetch = createStubFetch([
    {
      match: (request) =>
        isPath(request, '/mdm/work-calendar-applications') && request.method !== 'GET',
      respond: (request) => {
        applicationWrites.push(request.clone());

        return (options.respondApplications ?? (() => jsonResponse({}, { status: 204 })))(request);
      },
    },
    {
      match: (request) => isPath(request, '/mdm/work-calendar-applications'),
      respond: (request) => {
        applicationRequests.push(new URL(request.url));

        return (
          options.respondApplications ?? (() => jsonResponse({ items: [], page: pageOf([]) }))
        )(request);
      },
    },
    {
      match: (request) => isPath(request, '/mdm/work-calendar-applications/effective'),
      respond: (request) => {
        effectiveRequests.push(new URL(request.url));

        return (
          options.respondEffective ??
          (() =>
            jsonResponse({
              equipmentId: 3001,
              equipmentName: '프레스 1호기',
              steps: [],
            }))
        )(request);
      },
    },
    {
      match: (request) => isPath(request, '/mdm/equipments'),
      respond: () => (options.respondEquipments ?? (() => jsonResponse(equipmentsResponse())))(),
    },
    {
      match: (request) => isPath(request, '/mdm/plants'),
      respond: () => (options.respondPlants ?? (() => jsonResponse(plantsResponse())))(),
    },
    {
      match: (request) => isPath(request, '/mdm/production-lines'),
      respond: () => (options.respondLines ?? (() => jsonResponse(linesResponse())))(),
    },
    {
      match: (request) => isPath(request, '/mdm/work-calendars') && request.method !== 'GET',
      respond: (request) => {
        writes.push(request.clone());

        return (options.respondWrite ?? (() => jsonResponse(calendarDefault, { status: 201 })))(
          request,
        );
      },
    },
    {
      match: (request) => isPath(request, '/mdm/work-calendars'),
      respond: (request) => {
        sent.push(new URL(request.url));

        return (options.respondCalendars ?? (() => jsonResponse(calendarsResponse())))(request);
      },
    },
    {
      match: (request) =>
        new URL(request.url).pathname.startsWith('/mdm/work-calendars/') &&
        request.method !== 'GET',
      respond: (request) => {
        writes.push(request.clone());

        return (options.respondWrite ?? (() => jsonResponse(calendarDefault)))(request);
      },
    },
    {
      match: (request) =>
        new URL(request.url).pathname.endsWith('/days') && request.method !== 'GET',
      respond: (request) => {
        writes.push(request.clone());

        return (options.respondWrite ?? (() => jsonResponse({ appliedCount: 1 })))(request);
      },
    },
    {
      match: (request) => new URL(request.url).pathname.endsWith('/days'),
      respond: (request) => {
        dayRequests.push(new URL(request.url));

        return (options.respondDays ?? (() => jsonResponse({ items: [] })))(request);
      },
    },
    {
      match: (request) => new URL(request.url).pathname.startsWith('/mdm/work-calendars/'),
      respond: (request) => (options.respondDetail ?? defaultDetail)(request),
    },
  ]);

  const user = userEvent.setup();
  const view = renderWithProviders(
    <SessionProvider>
      <WorkCalendarScreen initialMonth={TEST_MONTH} />
    </SessionProvider>,
    { session: null, fetch },
  );

  return {
    ...view,
    user,
    sent,
    writes,
    dayRequests,
    applicationRequests,
    applicationWrites,
    effectiveRequests,
  };
};

const listPane = () => screen.getByRole('region', { name: t.listTitle });
const gridPane = () => screen.getByRole('region', { name: t.grid.title });
const formDialog = () => screen.getByRole('dialog');

const selectCalendar = async (
  user: ReturnType<typeof userEvent.setup>,
  code: string,
): Promise<void> => {
  await user.click(await screen.findByRole('button', { name: code }));
};

const openEditOf = async (
  user: ReturnType<typeof userEvent.setup>,
  code: string,
): Promise<void> => {
  await selectCalendar(user, code);
  await user.click(await screen.findByRole('button', { name: t.actions.editCalendar }));
  await screen.findByRole('dialog', { name: t.form.editTitle });
};

describe('W-05-09 작업 캘린더 — 목록', () => {
  it('캘린더를 조회해 목록에 보인다', async () => {
    renderScreen();

    expect(await screen.findByRole('button', { name: 'CAL-A' })).toBeInTheDocument();
    expect(screen.getByText('CAL-A 캘린더')).toBeInTheDocument();
    expect(within(listPane()).getByRole('heading', { name: t.listTitle })).toBeInTheDocument();
    expect(within(listPane()).getByRole('table', { name: t.listTitle })).toBeInTheDocument();
  });

  it('사용 여부를 말로 보인다', async () => {
    renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });

    const inCells = (text: string) =>
      screen
        .getAllByText(text, { exact: true })
        .filter((element) => element.closest('td') !== null);
    expect(inCells(messages.common.usage.active)).not.toHaveLength(0);
    expect(inCells(messages.common.usage.inactive)).not.toHaveLength(0);
  });

  it('처음에는 사용 중인 것만 조회한다', async () => {
    const { sent } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });

    expect(sent.at(-1)?.searchParams.get('includeInactive')).toBe('false');
  });

  it('미사용 포함을 켜면 조건이 함께 나간다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });
    await user.click(
      within(listPane()).getByRole('checkbox', { name: messages.common.includeInactive }),
    );

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
    });
  });

  it('검색어를 서버 조건으로 싣는다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });
    await user.type(within(listPane()).getByLabelText(t.filters.searchLabel), '2026{Enter}');

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('2026');
    });
  });

  it('미사용 포함을 켠 뒤 검색어로 조회해도 유지된다', async () => {
    const { user, sent } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });
    await user.click(
      within(listPane()).getByRole('checkbox', { name: messages.common.includeInactive }),
    );

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
    });

    await user.type(within(listPane()).getByLabelText(t.filters.searchLabel), '2026');
    await user.click(within(listPane()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(sent.at(-1)?.searchParams.get('q')).toBe('2026');
    });
    expect(sent.at(-1)?.searchParams.get('includeInactive')).toBe('true');
  });

  it('적용하지 않은 입력도 초기화가 거둔다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });

    const box = within(listPane()).getByLabelText(t.filters.searchLabel);
    await user.type(box, '2026');
    expect(box).toHaveValue('2026');

    await user.click(within(listPane()).getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(box).toHaveValue('');
    });
  });

  it('조건 칩을 세우지 않고, 초기화는 처음 값과 달라졌을 때만 보인다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });
    expect(within(listPane()).queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.type(within(listPane()).getByLabelText(t.filters.searchLabel), '2026{Enter}');

    expect(within(listPane()).getByRole('button', { name: messages.common.reset })).toBeVisible();
    expect(within(listPane()).queryByRole('button', { name: /조건 제거$/ })).toBeNull();
  });

  it('아무것도 없으면 등록을 권한다', async () => {
    renderScreen({ respondCalendars: () => jsonResponse(calendarsResponse([])) });

    expect(await screen.findByText(t.empty.noneTitle)).toBeInTheDocument();
  });

  it('조건이 걸려 있으면 조건을 줄이라고 말한다', async () => {
    const { user } = renderScreen({
      respondCalendars: (request) =>
        jsonResponse(
          calendarsResponse(
            new URL(request.url).searchParams.get('includeInactive') === 'true'
              ? []
              : calendarItems,
          ),
        ),
    });

    await screen.findByRole('button', { name: 'CAL-A' });
    await user.click(
      within(listPane()).getByRole('checkbox', { name: messages.common.includeInactive }),
    );

    expect(await screen.findByText(t.empty.noMatchTitle)).toBeInTheDocument();
  });

  it('조회가 실패하면 다시 시도할 자리를 준다', async () => {
    renderScreen({
      respondCalendars: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    expect(await screen.findByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });

  it('「다시 시도」가 조회를 다시 낸다', async () => {
    const { user, sent } = renderScreen({
      respondCalendars: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await user.click(await screen.findByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(sent.length).toBeGreaterThan(1);
    });
  });

  it('권한이 없으면 다시 시도를 권하지 않는다', async () => {
    renderScreen({
      respondCalendars: () => jsonResponse({ message: '권한 없음' }, { status: 403 }),
    });

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('서버가 목록을 자르면 그 사실을 밝힌다', async () => {
    renderScreen({
      respondCalendars: () =>
        jsonResponse({ items: calendarItems, page: pageOf(calendarItems, 99) }),
    });

    expect(await screen.findByText(t.listTruncated(calendarItems.length, 99))).toBeInTheDocument();
  });
});

describe('W-05-09 작업 캘린더 — 등록·수정', () => {
  it('코드를 누르면 수정 창이 열린다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'CAL-A');

    expect(within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ })).toHaveValue('CAL-A');
  });

  it('캘린더 등록을 누르면 코드가 자동으로 채워진 창이 열린다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });
    await user.click(screen.getByRole('button', { name: '캘린더' }));
    await screen.findByRole('dialog', { name: t.form.createTitle });

    await waitFor(() => {
      expect(within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ })).toHaveValue(
        'CAL-2026',
      );
    });
    expect(
      within(formDialog()).getByText(messages.screenPatterns.autoValue.chip),
    ).toBeInTheDocument();
    expect(within(formDialog()).getByRole('textbox', { name: /캘린더 이름/ })).toHaveValue('');
  });

  it('같은 코드가 이미 있으면 다음 번호를 붙이고, 사용 중지 것까지 센다', async () => {
    const { user, sent } = renderScreen({
      respondCalendars: (request) =>
        new URL(request.url).searchParams.get('q') === 'CAL-2026'
          ? jsonResponse(
              calendarsResponse([
                makeCalendar(7001, 'CAL-2026'),
                makeCalendar(7002, 'CAL-2026-02', { isActive: false }),
              ]),
            )
          : jsonResponse(calendarsResponse()),
    });

    await screen.findByRole('button', { name: 'CAL-A' });
    await user.click(screen.getByRole('button', { name: '캘린더' }));

    await waitFor(() => {
      expect(within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ })).toHaveValue(
        'CAL-2026-03',
      );
    });
    const scan = sent.find((url) => url.searchParams.get('q') === 'CAL-2026');
    expect(scan?.searchParams.get('includeInactive')).toBe('true');
  });

  it('사용자가 고친 코드는 그대로 보내고 「자동」을 뗀다', async () => {
    const { user, writes } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });
    await user.click(screen.getByRole('button', { name: '캘린더' }));
    const code = within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ });
    await waitFor(() => {
      expect(code).toHaveValue('CAL-2026');
    });
    await user.type(code, '-A');
    await user.type(
      within(formDialog()).getByRole('textbox', { name: /캘린더 이름/ }),
      '새 캘린더',
    );

    expect(code).toHaveValue('CAL-2026-A');
    expect(
      within(formDialog()).queryByText(messages.screenPatterns.autoValue.chip),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.save }));
    await waitFor(() => {
      expect(writes.length).toBe(1);
    });
    expect(await onlyWrite(writes).json()).toEqual({
      calendarCode: 'CAL-2026-A',
      calendarName: '새 캘린더',
    });
  });

  it('비운 코드는 다시 채우지 않는다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });
    await user.click(screen.getByRole('button', { name: '캘린더' }));
    const code = within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ });
    await waitFor(() => {
      expect(code).toHaveValue('CAL-2026');
    });
    await user.clear(code);
    await user.type(
      within(formDialog()).getByRole('textbox', { name: /캘린더 이름/ }),
      '새 캘린더',
    );

    expect(code).toHaveValue('');
  });

  it('수정 창의 코드는 자동으로 바꾸지 않는다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'CAL-A');

    expect(within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ })).toHaveValue('CAL-A');
    expect(
      within(formDialog()).queryByText(messages.screenPatterns.autoValue.chip),
    ).not.toBeInTheDocument();
  });

  it('따르는 대상 수를 보인다', async () => {
    const { user } = renderScreen({
      respondDetail: () =>
        jsonResponse(calendarDetail(calendarDefault, { applicationCount: 3 }), {
          headers: { ETag: '9' },
        }),
    });

    await openEditOf(user, 'CAL-A');

    expect(within(formDialog()).getByLabelText(t.fields.applicationCount)).toHaveTextContent(
      t.form.applicationCount(3),
    );
  });

  it('따르는 대상이 없으면 없다고 말한다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'CAL-A');

    expect(within(formDialog()).getByLabelText(t.fields.applicationCount)).toHaveTextContent(
      t.form.applicationNone,
    );
    expect(t.form.applicationNone).not.toBe(t.form.applicationUnknown);
  });

  it('등록 창에는 따르는 대상 칸을 그리지 않는다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });
    await user.click(screen.getByRole('button', { name: '캘린더' }));
    await screen.findByRole('dialog', { name: t.form.createTitle });

    expect(
      within(formDialog()).queryByLabelText(t.fields.applicationCount),
    ).not.toBeInTheDocument();
  });

  it('따르는 대상이 있으면 코드를 잠그고 사유를 보인다', async () => {
    const { user } = renderScreen({
      respondDetail: () =>
        jsonResponse(calendarDetail(calendarDefault, { editability: referencedCode }), {
          headers: { ETag: '9' },
        }),
    });

    await openEditOf(user, 'CAL-A');

    expect(within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ })).toBeDisabled();
    expect(screen.queryByText('변경 불가')).toBeNull();
    expect(
      within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ }),
    ).toHaveAccessibleDescription(messages.editability.referenced(3));
  });

  it('등록은 멱등 키만 싣고 잠금 토큰은 싣지 않는다', async () => {
    const { user, writes } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });
    await user.click(screen.getByRole('button', { name: '캘린더' }));
    await screen.findByRole('dialog', { name: t.form.createTitle });
    const code = within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ });
    await waitFor(() => {
      expect(code).toHaveValue('CAL-2026');
    });
    await user.clear(code);
    await user.type(code, 'CAL-Z');
    await user.type(
      within(formDialog()).getByRole('textbox', { name: /캘린더 이름/ }),
      '새 캘린더',
    );
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const request = onlyWrite(writes);

    expect(request.method).toBe('POST');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
    expect(request.headers.get('If-Match')).toBeNull();
    expect(await request.json()).toEqual({ calendarCode: 'CAL-Z', calendarName: '새 캘린더' });
  });

  it('수정은 상세가 준 잠금 토큰을 그대로 싣는다', async () => {
    const { user, writes } = renderScreen();

    await openEditOf(user, 'CAL-A');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const request = onlyWrite(writes);

    expect(request.method).toBe('PUT');
    expect(request.headers.get('If-Match')).toBe('9');
  });

  it('이름을 고쳐 저장하면 달력 머리글과 다시 연 수정 창이 새 이름을 보인다(#388)', async () => {
    const { user } = renderScreen({
      respondWrite: () => jsonResponse({ ...calendarDefault, calendarName: '새 이름' }),
    });

    await openEditOf(user, 'CAL-A');
    const name = within(formDialog()).getByRole('textbox', { name: /캘린더 이름/ });
    await user.clear(name);
    await user.type(name, '새 이름');
    await user.click(screen.getByRole('button', { name: messages.common.save }));
    await screen.findByText(messages.common.saved);

    expect(within(gridPane()).getByText('새 이름')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.actions.editCalendar }));
    await screen.findByRole('dialog', { name: t.form.editTitle });
    expect(within(formDialog()).getByRole('textbox', { name: /캘린더 이름/ })).toHaveValue(
      '새 이름',
    );
  });

  it('코드가 잠겨 있으면 본문에 코드를 싣지 않는다', async () => {
    const { user, writes } = renderScreen({
      respondDetail: () =>
        jsonResponse(calendarDetail(calendarDefault, { editability: referencedCode }), {
          headers: { ETag: '9' },
        }),
    });

    await openEditOf(user, 'CAL-A');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    expect(await onlyWrite(writes).json()).not.toHaveProperty('calendarCode');
  });

  it('검증에 걸리면 저장이 나가지 않는다', async () => {
    const { user, writes } = renderScreen();

    await openEditOf(user, 'CAL-A');
    await user.clear(within(formDialog()).getByRole('textbox', { name: /캘린더 이름/ }));
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    expect(await screen.findByText(t.validation.required)).toBeInTheDocument();
    expect(writes.length).toBe(0);
  });

  it('서버가 준 필드 오류를 그 칸 옆에 낸다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'calendarCode',
                code: 'DUP',
                message: '이미 쓰는 코드입니다.',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await openEditOf(user, 'CAL-A');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    expect(await screen.findByText('이미 쓰는 코드입니다.')).toBeInTheDocument();
    expect(within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ })).toBeInvalid();
  });

  it('화면이 모르는 필드의 오류는 배너로 올린다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          {
            errors: [
              { scope: 'field', field: 'mystery', code: 'X', message: '알 수 없는 칸입니다.' },
            ],
          },
          { status: 400 },
        ),
    });

    await openEditOf(user, 'CAL-A');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    expect(await screen.findByText('알 수 없는 칸입니다.')).toBeInTheDocument();
    expect(within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ })).not.toBeInvalid();
  });

  it('서버가 준 오류도 그 칸을 고치면 사라진다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'calendarCode',
                code: 'DUP',
                message: '이미 쓰는 코드입니다.',
              },
            ],
          },
          { status: 400 },
        ),
    });

    await openEditOf(user, 'CAL-A');
    await user.click(screen.getByRole('button', { name: messages.common.save }));
    await screen.findByText('이미 쓰는 코드입니다.');

    await user.type(within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ }), '-2');

    expect(screen.queryByText('이미 쓰는 코드입니다.')).not.toBeInTheDocument();
  });

  it('저장에 성공하면 창이 닫히고 목록을 다시 읽는다', async () => {
    const { user, sent } = renderScreen();

    await openEditOf(user, 'CAL-A');
    const before = sent.length;
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(sent.length).toBeGreaterThan(before);
    });
  });

  it('다른 캘린더를 열면 그 캘린더의 상세를 읽는다', async () => {
    const { user } = renderScreen({
      respondCalendars: () =>
        jsonResponse(calendarsResponse([calendarDefault, makeCalendar(5003, 'CAL-C')])),
    });

    await openEditOf(user, 'CAL-C');

    expect(within(formDialog()).getByRole('textbox', { name: /캘린더 코드/ })).toHaveValue('CAL-C');
  });
});

const confirmDialog = () => screen.getAllByRole('dialog').at(-1) as HTMLElement;

const openRetire = async (
  user: ReturnType<typeof userEvent.setup>,
  code: string,
): Promise<void> => {
  await openEditOf(user, code);
  await user.click(within(formDialog()).getByRole('button', { name: t.retire.confirm }));
  await screen.findByRole('dialog', { name: t.retire.title });
};

describe('W-05-09 작업 캘린더 — 사용 중지', () => {
  it('수정 창에 사용 중지가 선다', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'CAL-A');

    expect(within(formDialog()).getByRole('button', { name: t.retire.confirm })).toBeEnabled();
  });

  it('등록 창에는 사용 중지가 서지 않는다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });
    await user.click(screen.getByRole('button', { name: '캘린더' }));
    await screen.findByRole('dialog', { name: t.form.createTitle });

    expect(
      within(formDialog()).queryByRole('button', { name: t.retire.confirm }),
    ).not.toBeInTheDocument();
  });

  it('이미 중지된 캘린더는 잠근다(사유 문장 없음)', async () => {
    const { user } = renderScreen();

    await openEditOf(user, 'CAL-B');

    expect(within(formDialog()).getByRole('button', { name: t.retire.confirm })).toBeDisabled();
    expect(screen.queryByText(t.retire.alreadyInactive)).not.toBeInTheDocument();
  });

  it('확인 창이 따르는 대상 수와 그 파급을 함께 말한다', async () => {
    const { user } = renderScreen({
      respondDetail: () =>
        jsonResponse(calendarDetail(calendarDefault, { applicationCount: 3 }), {
          headers: { ETag: '9' },
        }),
    });

    await openRetire(user, 'CAL-A');

    expect(within(confirmDialog()).getByText(t.retire.applicationCount(3))).toBeInTheDocument();
  });

  it('따르는 대상이 없으면 없다고 말한다', async () => {
    const { user } = renderScreen();

    await openRetire(user, 'CAL-A');

    expect(within(confirmDialog()).getByText(t.retire.applicationNone)).toBeInTheDocument();
  });

  /* ⚠ 계약에 다시 켜는 경로가 없다 — 그 사실을 반드시 말한다. */
  it('되돌릴 수 있는지를 말한다', async () => {
    const { user } = renderScreen();

    await openRetire(user, 'CAL-A');

    expect(within(confirmDialog()).getByText(t.retire.notReversibleHere)).toBeInTheDocument();
    expect(within(confirmDialog()).getByText(t.retire.impact)).toBeInTheDocument();
  });

  it('잠금 토큰과 멱등 키를 싣고 나간다', async () => {
    const { user, writes } = renderScreen();

    await openRetire(user, 'CAL-A');
    await user.click(within(confirmDialog()).getByRole('button', { name: t.retire.confirm }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const request = onlyWrite(writes);

    expect(new URL(request.url).pathname).toBe('/mdm/work-calendars/5001:deactivate');
    expect(request.headers.get('If-Match')).toBe('9');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('중지 뒤에는 수정 창도 닫는다', async () => {
    const { user } = renderScreen();

    await openRetire(user, 'CAL-A');
    await user.click(within(confirmDialog()).getByRole('button', { name: t.retire.confirm }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('중지 뒤에 목록을 다시 읽는다', async () => {
    const { user, sent } = renderScreen();

    await openRetire(user, 'CAL-A');
    const before = sent.length;
    await user.click(within(confirmDialog()).getByRole('button', { name: t.retire.confirm }));

    await waitFor(() => {
      expect(sent.length).toBeGreaterThan(before);
    });
  });

  it('실패하면 확인 창을 닫지 않고 이유를 보인다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'LOCKED', message: '지금은 처리할 수 없습니다.' }] },
          { status: 400 },
        ),
    });

    await openRetire(user, 'CAL-A');
    await user.click(within(confirmDialog()).getByRole('button', { name: t.retire.confirm }));

    expect(await screen.findByText('지금은 처리할 수 없습니다.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: t.retire.title })).toBeInTheDocument();
  });
});

const dayItem = (calendarDate: string, overrides: Record<string, unknown> = {}) => ({
  calendarDate,
  dayTypeCode: 'WORKING',
  ...overrides,
});

const cellOf = (date: string) => screen.getByText(String(Number(date.slice(8, 10)))).closest('td');

describe('W-05-09 작업 캘린더 — 달력 그리드', () => {
  it('캘린더를 고르기 전에는 고르라고 말한다', async () => {
    renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });

    expect(within(gridPane()).getByText(t.grid.pickCalendar)).toBeInTheDocument();
    expect(within(gridPane()).queryByRole('table')).not.toBeInTheDocument();
  });

  it('고른 캘린더를 한 번 더 누르면 선택이 풀리고 고르라는 안내로 돌아간다', async () => {
    const { user } = renderScreen();

    await selectCalendar(user, 'CAL-A');
    expect(screen.getByRole('button', { name: 'CAL-A' })).toHaveAttribute('aria-current', 'true');

    await user.click(screen.getByRole('button', { name: 'CAL-A' }));
    expect(screen.getByRole('button', { name: 'CAL-A' })).not.toHaveAttribute('aria-current');
    expect(within(gridPane()).getByText(t.grid.pickCalendar)).toBeInTheDocument();
  });

  it('고르기 전에는 일자를 조회하지 않는다', async () => {
    const { dayRequests } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });

    expect(dayRequests).toHaveLength(0);
  });

  /* ⛔ 계약이 기간을 반드시 요구한다 — 한 해가 365행이라 전량을 내리지 않는다. */
  it('고르면 보이는 달의 기간을 지정해 조회한다', async () => {
    const { user, dayRequests } = renderScreen();

    await selectCalendar(user, 'CAL-A');

    await waitFor(() => {
      expect(dayRequests).toHaveLength(1);
    });

    const url = dayRequests[0];

    expect(url?.pathname).toBe('/mdm/work-calendars/5001/days');
    expect(url?.searchParams.get('from')).toBe('2026-08-01');
    expect(url?.searchParams.get('to')).toBe('2026-08-31');
  });

  it('고른 캘린더의 이름을 밝힌다', async () => {
    const { user } = renderScreen();

    await selectCalendar(user, 'CAL-A');

    expect(within(gridPane()).getByText('CAL-A 캘린더')).toBeInTheDocument();
  });

  it('고른 줄을 `aria-current` 로 밝힌다', async () => {
    const { user } = renderScreen();

    await selectCalendar(user, 'CAL-A');

    expect(screen.getByRole('button', { name: 'CAL-A' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'CAL-B' })).not.toHaveAttribute('aria-current');
  });

  it('캘린더 줄의 이름 칸을 눌러도 그 줄을 고른다', async () => {
    const { user } = renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });
    await user.click(screen.getByText('CAL-A 캘린더'));

    expect(screen.getByRole('button', { name: 'CAL-A' })).toHaveAttribute('aria-current', 'true');
  });

  it('한 달의 모든 날이 칸으로 선다', async () => {
    const { user } = renderScreen();

    await selectCalendar(user, 'CAL-A');
    await waitFor(() => {
      expect(within(gridPane()).getByRole('table')).toBeInTheDocument();
    });

    expect(within(gridPane()).getByText('1')).toBeInTheDocument();
    expect(within(gridPane()).getByText('31')).toBeInTheDocument();
  });

  it('요일 머리글 일곱이 선다', async () => {
    const { user } = renderScreen();

    await selectCalendar(user, 'CAL-A');
    await waitFor(() => {
      expect(within(gridPane()).getByRole('table')).toBeInTheDocument();
    });

    expect(within(gridPane()).getAllByRole('columnheader')).toHaveLength(7);
  });

  it('설정이 없는 날은 「미설정」으로 그린다', async () => {
    const { user } = renderScreen({
      respondDays: () =>
        jsonResponse({ items: [dayItem('2026-08-03', { dayTypeCode: 'HOLIDAY' })] }),
    });

    await selectCalendar(user, 'CAL-A');
    await waitFor(() => {
      expect(within(gridPane()).getByRole('table')).toBeInTheDocument();
    });

    expect(
      within(cellOf('2026-08-03') as HTMLElement).getByText(t.grid.status.holiday),
    ).toBeInTheDocument();
    expect(
      within(cellOf('2026-08-04') as HTMLElement).getByText(t.grid.status.unset),
    ).toBeInTheDocument();
  });

  it('세 상태를 각각 그린다', async () => {
    const { user } = renderScreen({
      respondDays: () =>
        jsonResponse({
          items: [
            dayItem('2026-08-03'),
            dayItem('2026-08-04', { dayTypeCode: 'HOLIDAY' }),
            dayItem('2026-08-05', {
              dayTypeCode: 'PARTIAL',
              startTime: '08:00',
              endTime: '12:00',
            }),
          ],
        }),
    });

    await selectCalendar(user, 'CAL-A');
    await waitFor(() => {
      expect(within(gridPane()).getByRole('table')).toBeInTheDocument();
    });

    expect(
      within(cellOf('2026-08-03') as HTMLElement).getByText(t.grid.status.working),
    ).toBeInTheDocument();
    expect(
      within(cellOf('2026-08-04') as HTMLElement).getByText(t.grid.status.holiday),
    ).toBeInTheDocument();
    expect(
      within(cellOf('2026-08-05') as HTMLElement).getByText(t.grid.status.partial),
    ).toBeInTheDocument();
  });

  it('부분 가동은 시각을 함께 보인다', async () => {
    const { user } = renderScreen({
      respondDays: () =>
        jsonResponse({
          items: [
            dayItem('2026-08-05', {
              dayTypeCode: 'PARTIAL',
              startTime: '08:00',
              endTime: '12:00',
            }),
          ],
        }),
    });

    await selectCalendar(user, 'CAL-A');

    expect(await within(gridPane()).findByText('08:00 ~ 12:00')).toBeInTheDocument();
  });

  it('다음 달로 옮기면 그 달의 기간으로 다시 조회한다', async () => {
    const { user, dayRequests } = renderScreen();

    await selectCalendar(user, 'CAL-A');
    await waitFor(() => {
      expect(dayRequests).toHaveLength(1);
    });

    await user.click(within(gridPane()).getByRole('button', { name: t.grid.nextMonth }));

    await waitFor(() => {
      expect(dayRequests.at(-1)?.searchParams.get('from')).toBe('2026-09-01');
    });
    expect(dayRequests.at(-1)?.searchParams.get('to')).toBe('2026-09-30');
  });

  it('이전 달로도 옮긴다', async () => {
    const { user, dayRequests } = renderScreen();

    await selectCalendar(user, 'CAL-A');
    await waitFor(() => {
      expect(dayRequests).toHaveLength(1);
    });

    await user.click(within(gridPane()).getByRole('button', { name: t.grid.previousMonth }));

    await waitFor(() => {
      expect(dayRequests.at(-1)?.searchParams.get('from')).toBe('2026-07-01');
    });
  });

  it('지금 보고 있는 달을 밝힌다', async () => {
    const { user } = renderScreen();

    await selectCalendar(user, 'CAL-A');

    expect(within(gridPane()).getByText(t.grid.monthLabel(2026, 8))).toBeInTheDocument();

    await user.click(within(gridPane()).getByRole('button', { name: t.grid.nextMonth }));

    expect(within(gridPane()).getByText(t.grid.monthLabel(2026, 9))).toBeInTheDocument();
  });

  it('일자 조회가 실패하면 다시 시도할 자리를 준다', async () => {
    const { user } = renderScreen({
      respondDays: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await selectCalendar(user, 'CAL-A');

    expect(
      await within(gridPane()).findByRole('button', { name: messages.common.retry }),
    ).toBeInTheDocument();
  });

  it('고른 캘린더를 그 자리에서 고치러 간다', async () => {
    const { user } = renderScreen();

    await selectCalendar(user, 'CAL-A');
    await user.click(within(gridPane()).getByRole('button', { name: t.actions.editCalendar }));

    expect(await screen.findByRole('dialog', { name: t.form.editTitle })).toBeInTheDocument();
  });

  it('고르기 전에는 고칠 자리도 없다', async () => {
    renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });

    expect(
      within(gridPane()).queryByRole('button', { name: t.actions.editCalendar }),
    ).not.toBeInTheDocument();
  });
});

const openDay = async (
  user: ReturnType<typeof userEvent.setup>,
  date: string,
  status: string,
): Promise<void> => {
  await selectCalendar(user, 'CAL-A');
  await waitFor(() => {
    expect(within(gridPane()).getByRole('table')).toBeInTheDocument();
  });
  await user.click(screen.getByRole('button', { name: t.grid.pickDay(date, status) }));
  await screen.findByRole('dialog', { name: t.dayForm.title(date) });
};

describe('W-05-09 작업 캘린더 — 하루 편집', () => {
  it('칸을 누르면 그 날의 창이 열린다', async () => {
    const { user } = renderScreen();

    await openDay(user, '2026-08-04', t.grid.status.unset);

    expect(screen.getByRole('dialog', { name: t.dayForm.title('2026-08-04') })).toBeInTheDocument();
  });

  it('칸의 접근 이름에 날짜와 지금 상태가 있다', async () => {
    const { user } = renderScreen({
      respondDays: () =>
        jsonResponse({ items: [dayItem('2026-08-04', { dayTypeCode: 'HOLIDAY' })] }),
    });

    await selectCalendar(user, 'CAL-A');

    expect(
      await screen.findByRole('button', {
        name: t.grid.pickDay('2026-08-04', t.grid.status.holiday),
      }),
    ).toBeInTheDocument();
  });

  it('설정이 있는 날은 그 값으로 창이 찬다', async () => {
    const { user } = renderScreen({
      respondDays: () =>
        jsonResponse({
          items: [
            dayItem('2026-08-05', {
              dayTypeCode: 'PARTIAL',
              startTime: '08:00',
              endTime: '12:00',
              remarks: '반일',
            }),
          ],
        }),
    });

    await openDay(user, '2026-08-05', t.grid.status.partial);

    expect(screen.getByRole('radio', { name: t.grid.status.partial })).toBeChecked();
    expect(screen.getByRole('textbox', { name: /시작 시각/ })).toHaveValue('08:00');
    expect(screen.getByRole('textbox', { name: /비고/ })).toHaveValue('반일');
  });

  it('설정이 없는 날은 구분이 고르지 않은 채로 열린다', async () => {
    const { user } = renderScreen();

    await openDay(user, '2026-08-04', t.grid.status.unset);

    for (const label of [t.grid.status.working, t.grid.status.holiday, t.grid.status.partial]) {
      expect(screen.getByRole('radio', { name: label })).not.toBeChecked();
    }
  });

  it('부분 가동이 아니면 시각 두 칸을 잠근다(사유 문장 없음)', async () => {
    const { user } = renderScreen();

    await openDay(user, '2026-08-04', t.grid.status.unset);
    await user.click(screen.getByRole('radio', { name: t.grid.status.holiday }));

    expect(screen.getByRole('textbox', { name: /시작 시각/ })).toBeDisabled();
    expect(
      screen.queryByText('구분을 「부분 가동」으로 고르면 시각을 입력할 수 있습니다.'),
    ).not.toBeInTheDocument();
  });

  it('부분 가동을 고르면 시각 두 칸이 열린다', async () => {
    const { user } = renderScreen();

    await openDay(user, '2026-08-04', t.grid.status.unset);
    await user.click(screen.getByRole('radio', { name: t.grid.status.partial }));

    expect(screen.getByRole('textbox', { name: /시작 시각/ })).toBeEnabled();
    expect(screen.getByRole('textbox', { name: /종료 시각/ })).toBeEnabled();
  });

  it('구분을 바꿔도 적어 둔 시각을 지우지 않는다', async () => {
    const { user } = renderScreen();

    await openDay(user, '2026-08-04', t.grid.status.unset);
    await user.click(screen.getByRole('radio', { name: t.grid.status.partial }));
    await user.type(screen.getByRole('textbox', { name: /시작 시각/ }), '08:00');
    await user.click(screen.getByRole('radio', { name: t.grid.status.holiday }));
    await user.click(screen.getByRole('radio', { name: t.grid.status.partial }));

    expect(screen.getByRole('textbox', { name: /시작 시각/ })).toHaveValue('08:00');
  });

  it('그 하루만 담아 보낸다', async () => {
    const { user, writes } = renderScreen();

    await openDay(user, '2026-08-04', t.grid.status.unset);
    await user.click(screen.getByRole('radio', { name: t.grid.status.holiday }));
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const request = onlyWrite(writes);

    expect(request.method).toBe('PUT');
    expect(new URL(request.url).pathname).toBe('/mdm/work-calendars/5001/days');
    expect(request.headers.get('Idempotency-Key')).not.toBeNull();
    expect(request.headers.get('If-Match')).toBeNull();
    expect(await request.json()).toEqual({
      days: [
        {
          calendarDate: '2026-08-04',
          dayTypeCode: 'HOLIDAY',
          startTime: null,
          endTime: null,
          reasonCode: null,
          remarks: null,
        },
      ],
    });
  });

  it('검증에 걸리면 저장이 나가지 않는다', async () => {
    const { user, writes } = renderScreen();

    await openDay(user, '2026-08-04', t.grid.status.unset);
    await user.click(screen.getByRole('radio', { name: t.grid.status.partial }));
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    expect(await screen.findAllByText(t.dayValidation.timesRequired)).not.toHaveLength(0);
    expect(writes.length).toBe(0);
  });

  it('종료가 시작보다 빠르면 막는다', async () => {
    const { user, writes } = renderScreen();

    await openDay(user, '2026-08-04', t.grid.status.unset);
    await user.click(screen.getByRole('radio', { name: t.grid.status.partial }));
    await user.type(screen.getByRole('textbox', { name: /시작 시각/ }), '12:00');
    await user.type(screen.getByRole('textbox', { name: /종료 시각/ }), '08:00');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    expect(await screen.findByText(t.dayValidation.endAfterStart)).toBeInTheDocument();
    expect(writes.length).toBe(0);
  });

  it('저장하면 창이 닫히고 그 달을 다시 읽는다', async () => {
    const { user, dayRequests } = renderScreen({
      respondWrite: () => jsonResponse({ appliedCount: 1 }),
    });

    await openDay(user, '2026-08-04', t.grid.status.unset);
    const before = dayRequests.length;
    await user.click(screen.getByRole('radio', { name: t.grid.status.working }));
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(dayRequests.length).toBeGreaterThan(before);
    });
  });

  it('서버가 준 필드 오류를 그 칸 옆에 낸다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          {
            errors: [
              { scope: 'field', field: 'startTime', code: 'BAD', message: '시각이 잘못됐습니다.' },
            ],
          },
          { status: 400 },
        ),
    });

    await openDay(user, '2026-08-04', t.grid.status.unset);
    await user.click(screen.getByRole('radio', { name: t.grid.status.partial }));
    await user.type(screen.getByRole('textbox', { name: /시작 시각/ }), '08:00');
    await user.type(screen.getByRole('textbox', { name: /종료 시각/ }), '12:00');
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    expect(await screen.findByText('시각이 잘못됐습니다.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /시작 시각/ })).toBeInvalid();
  });

  it('서버가 준 오류도 그 칸을 고치면 사라진다', async () => {
    const { user } = renderScreen({
      respondWrite: () =>
        jsonResponse(
          {
            errors: [
              { scope: 'field', field: 'remarks', code: 'BAD', message: '비고가 너무 깁니다.' },
            ],
          },
          { status: 400 },
        ),
    });

    await openDay(user, '2026-08-04', t.grid.status.unset);
    await user.click(screen.getByRole('radio', { name: t.grid.status.holiday }));
    await user.click(screen.getByRole('button', { name: messages.common.save }));
    await screen.findByText('비고가 너무 깁니다.');

    await user.type(screen.getByRole('textbox', { name: /비고/ }), '짧게');

    expect(screen.queryByText('비고가 너무 깁니다.')).not.toBeInTheDocument();
  });

  it('실패하면 창을 닫지 않는다', async () => {
    const { user } = renderScreen({
      respondWrite: () => jsonResponse({ message: '권한 없음' }, { status: 403 }),
    });

    await openDay(user, '2026-08-04', t.grid.status.unset);
    await user.click(screen.getByRole('radio', { name: t.grid.status.holiday }));
    await user.click(screen.getByRole('button', { name: messages.common.save }));

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: t.dayForm.title('2026-08-04') })).toBeInTheDocument();
  });

  it('사유 칸은 필수가 아니고 따로 안내 문장을 두지 않는다', async () => {
    const { user } = renderScreen();

    await openDay(user, '2026-08-04', t.grid.status.unset);

    expect(screen.getByRole('textbox', { name: t.dayForm.reason })).not.toBeRequired();
    expect(screen.queryByText('사유는 비워 두어도 저장됩니다.')).toBeNull();
  });
});

const openBulk = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await selectCalendar(user, 'CAL-A');
  await waitFor(() => {
    expect(within(gridPane()).getByRole('table')).toBeInTheDocument();
  });
  await user.click(within(gridPane()).getByRole('button', { name: t.bulk.open }));
  await screen.findByRole('dialog', { name: t.bulk.title });
};

const bulkDialog = () => screen.getByRole('dialog', { name: t.bulk.title });

describe('W-05-09 작업 캘린더 — 일괄 적용', () => {
  it('처음 기간은 지금 보고 있는 달이다', async () => {
    const { user } = renderScreen();

    await openBulk(user);

    expect(within(bulkDialog()).getByRole('textbox', { name: /시작일/ })).toHaveValue('2026-08-01');
    expect(within(bulkDialog()).getByRole('textbox', { name: /종료일/ })).toHaveValue('2026-08-31');
  });

  it('바뀔 날 수를 누르기 전에 보인다', async () => {
    const { user } = renderScreen();

    await openBulk(user);

    expect(within(bulkDialog()).getByText(t.bulk.willChange(31))).toBeInTheDocument();
  });

  it('요일을 고르면 그 수가 줄어든다', async () => {
    const { user } = renderScreen();

    await openBulk(user);
    await user.click(within(bulkDialog()).getByRole('checkbox', { name: t.grid.weekdays[0] }));

    expect(within(bulkDialog()).getByText(t.bulk.willChange(5))).toBeInTheDocument();
  });

  it('되돌릴 수 없다는 것을 말한다', async () => {
    const { user } = renderScreen();

    await openBulk(user);

    expect(within(bulkDialog()).getByText(t.bulk.notReversible)).toBeInTheDocument();
  });

  it('바꿀 날이 없으면 적용을 잠그고 사유를 말한다', async () => {
    const { user } = renderScreen();

    await openBulk(user);
    await user.clear(within(bulkDialog()).getByRole('textbox', { name: /종료일/ }));
    await user.type(within(bulkDialog()).getByRole('textbox', { name: /종료일/ }), '2026-07-01');

    expect(within(bulkDialog()).getByRole('button', { name: t.bulk.apply })).toBeDisabled();
    expect(within(bulkDialog()).getByText(t.bulk.nothingToChange)).toBeInTheDocument();
  });

  it('보인 수만큼의 날짜 목록을 보낸다', async () => {
    const { user, writes } = renderScreen({
      respondWrite: () => jsonResponse({ appliedCount: 5 }),
    });

    await openBulk(user);
    await user.click(within(bulkDialog()).getByRole('checkbox', { name: t.grid.weekdays[0] }));
    await user.click(within(bulkDialog()).getByRole('radio', { name: t.grid.status.holiday }));
    await user.click(within(bulkDialog()).getByRole('button', { name: t.bulk.apply }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const body = (await onlyWrite(writes).json()) as { days: { calendarDate: string }[] };

    expect(body.days).toHaveLength(5);
    expect(body.days.map((day) => day.calendarDate)).toEqual([
      '2026-08-02',
      '2026-08-09',
      '2026-08-16',
      '2026-08-23',
      '2026-08-30',
    ]);
  });

  it('고른 설정을 모든 날에 같게 싣는다', async () => {
    const { user, writes } = renderScreen({
      respondWrite: () => jsonResponse({ appliedCount: 5 }),
    });

    await openBulk(user);
    await user.click(within(bulkDialog()).getByRole('checkbox', { name: t.grid.weekdays[0] }));
    await user.click(within(bulkDialog()).getByRole('radio', { name: t.grid.status.holiday }));
    await user.click(within(bulkDialog()).getByRole('button', { name: t.bulk.apply }));

    await waitFor(() => {
      expect(writes.length).toBe(1);
    });

    const body = (await onlyWrite(writes).json()) as { days: { dayTypeCode: string }[] };

    expect(body.days.every((day) => day.dayTypeCode === 'HOLIDAY')).toBe(true);
  });

  it('부분 가동인데 시각이 비면 막는다', async () => {
    const { user, writes } = renderScreen();

    await openBulk(user);
    await user.click(within(bulkDialog()).getByRole('radio', { name: t.grid.status.partial }));
    await user.click(within(bulkDialog()).getByRole('button', { name: t.bulk.apply }));

    expect(await screen.findAllByText(t.dayValidation.timesRequired)).not.toHaveLength(0);
    expect(writes.length).toBe(0);
  });

  it('구분을 고르지 않으면 막는다', async () => {
    const { user, writes } = renderScreen();

    await openBulk(user);
    await user.click(within(bulkDialog()).getByRole('button', { name: t.bulk.apply }));

    expect(await screen.findByText(t.dayValidation.dayTypeRequired)).toBeInTheDocument();
    expect(writes.length).toBe(0);
  });

  it('적용하면 창이 닫히고 그 달을 다시 읽는다', async () => {
    const { user, dayRequests } = renderScreen({
      respondWrite: () => jsonResponse({ appliedCount: 31 }),
    });

    await openBulk(user);
    const before = dayRequests.length;
    await user.click(within(bulkDialog()).getByRole('radio', { name: t.grid.status.working }));
    await user.click(within(bulkDialog()).getByRole('button', { name: t.bulk.apply }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.bulk.title })).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(dayRequests.length).toBeGreaterThan(before);
    });
  });

  it('실패하면 창을 닫지 않고 이유를 보인다', async () => {
    const { user } = renderScreen({
      respondWrite: () => jsonResponse({ message: '권한 없음' }, { status: 403 }),
    });

    await openBulk(user);
    await user.click(within(bulkDialog()).getByRole('radio', { name: t.grid.status.working }));
    await user.click(within(bulkDialog()).getByRole('button', { name: t.bulk.apply }));

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: t.bulk.title })).toBeInTheDocument();
  });

  it('고르기 전에는 일괄 적용 자리가 없다', async () => {
    renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });

    expect(within(gridPane()).queryByRole('button', { name: t.bulk.open })).not.toBeInTheDocument();
  });
});

const applicationPane = () => screen.getByRole('region', { name: t.applications.title });

describe('W-05-09 작업 캘린더 — 적용 대상', () => {
  it('고르기 전에는 고르라고 말한다', async () => {
    renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });

    expect(within(applicationPane()).getByText(t.applications.pickCalendar)).toBeInTheDocument();
  });

  it('고르면 이 캘린더를 따르는 대상만 조회한다', async () => {
    const { user, applicationRequests } = renderScreen();

    await selectCalendar(user, 'CAL-A');

    await waitFor(() => {
      expect(
        applicationRequests.some((url) => url.searchParams.get('workCalendarId') === '5001'),
      ).toBe(true);
    });
  });

  it('따르는 대상을 유형과 이름으로 보인다', async () => {
    const { user } = renderScreen({
      respondApplications: (request) =>
        new URL(request.url).searchParams.get('workCalendarId') === null
          ? jsonResponse(applicationsResponse())
          : jsonResponse(applicationsResponse([makeApplication({ targetName: '제1공장' })])),
    });

    await selectCalendar(user, 'CAL-A');

    expect(await within(applicationPane()).findByText('제1공장')).toBeInTheDocument();
    expect(within(applicationPane()).getByText(t.applications.types.plant)).toBeInTheDocument();
  });

  it('해제가 무엇을 뜻하는지 제목 옆 ⓘ 로 밝힌다', async () => {
    renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });

    expect(
      within(applicationPane()).getByRole('button', { name: t.applications.releaseNote }),
    ).toBeInTheDocument();
  });

  it('기본 캘린더가 없는 공장 수를 보인다', async () => {
    renderScreen({
      respondApplications: (request) =>
        new URL(request.url).searchParams.get('targetTypeCode') === 'PLANT'
          ? jsonResponse(applicationsResponse([makeApplication({ targetId: 11 })]))
          : jsonResponse(applicationsResponse()),
    });

    expect(await screen.findByText(t.applications.unassignedPlants(1))).toBeInTheDocument();
  });

  it('모두 지정돼 있으면 아무 말도 하지 않는다', async () => {
    renderScreen({
      respondApplications: (request) =>
        new URL(request.url).searchParams.get('targetTypeCode') === 'PLANT'
          ? jsonResponse(
              applicationsResponse([
                makeApplication({ targetId: 11 }),
                makeApplication({ targetId: 12 }),
              ]),
            )
          : jsonResponse(applicationsResponse()),
    });

    await screen.findByRole('button', { name: 'CAL-A' });

    expect(screen.queryByText(/기본 캘린더가 지정되지 않은/)).not.toBeInTheDocument();
  });

  it('대상을 지정하면 고른 캘린더로 보낸다', async () => {
    const { user, applicationWrites } = renderScreen();

    await selectCalendar(user, 'CAL-A');
    await user.click(within(applicationPane()).getByRole('button', { name: t.applications.add }));
    await screen.findByRole('dialog', { name: t.applications.addTitle });

    const dialog = screen.getByRole('dialog', { name: t.applications.addTitle });
    await user.click(within(dialog).getByRole('combobox', { name: /대상/ }));
    await user.click(await screen.findByRole('option', { name: '제1공장' }));
    await user.click(within(dialog).getByRole('button', { name: t.applications.add }));

    await waitFor(() => {
      expect(applicationWrites.length).toBe(1);
    });

    const request = onlyWrite(applicationWrites);

    expect(request.method).toBe('PUT');
    expect(await request.json()).toEqual({
      targetTypeCode: 'PLANT',
      targetId: 11,
      workCalendarId: 5001,
    });
  });

  it('대상을 지정하면 해석 미리보기와 캘린더 상세도 무효화한다(#388)', async () => {
    const { user, queryClient, applicationWrites } = renderScreen({
      respondApplications: (request) =>
        request.method === 'PUT' ? jsonResponse({}) : jsonResponse({ items: [], page: pageOf([]) }),
    });
    const effectiveKey = ['work-calendar-effective', 3001];
    const detailKey = ['work-calendars', 'detail', 5001];
    queryClient.setQueryData(effectiveKey, {});
    queryClient.setQueryData(detailKey, {});

    await selectCalendar(user, 'CAL-A');
    await user.click(within(applicationPane()).getByRole('button', { name: t.applications.add }));
    const dialog = await screen.findByRole('dialog', { name: t.applications.addTitle });
    await user.click(within(dialog).getByRole('combobox', { name: /대상/ }));
    await user.click(await screen.findByRole('option', { name: '제1공장' }));
    await user.click(within(dialog).getByRole('button', { name: t.applications.add }));

    await waitFor(() => {
      expect(applicationWrites.length).toBe(1);
    });
    await waitFor(() => {
      expect(queryClient.getQueryState(effectiveKey)?.isInvalidated).toBe(true);
    });
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
  });

  it('해제는 캘린더를 비워 보낸다', async () => {
    const { user, applicationWrites } = renderScreen({
      respondApplications: (request) =>
        request.method !== 'GET'
          ? jsonResponse({}, { status: 204 })
          : new URL(request.url).searchParams.get('workCalendarId') === null
            ? jsonResponse(applicationsResponse())
            : jsonResponse(applicationsResponse([makeApplication({ targetName: '제1공장' })])),
    });

    await selectCalendar(user, 'CAL-A');
    await user.click(
      await screen.findByRole('button', { name: t.applications.releaseLabel('제1공장') }),
    );

    await waitFor(() => {
      expect(applicationWrites.length).toBe(1);
    });

    expect(await onlyWrite(applicationWrites).json()).toEqual({
      targetTypeCode: 'PLANT',
      targetId: 11,
    });
  });

  it('공장을 고르면 지정이 옮겨진다는 것을 말한다', async () => {
    const { user } = renderScreen();

    await selectCalendar(user, 'CAL-A');
    await user.click(within(applicationPane()).getByRole('button', { name: t.applications.add }));

    expect(
      await screen.findByRole('button', { name: t.applications.plantMovesNote }),
    ).toBeInTheDocument();
  });

  it('유형을 바꾸면 고른 대상을 거둔다', async () => {
    const { user } = renderScreen();

    await selectCalendar(user, 'CAL-A');
    await user.click(within(applicationPane()).getByRole('button', { name: t.applications.add }));
    const dialog = await screen.findByRole('dialog', { name: t.applications.addTitle });

    await user.click(within(dialog).getByRole('combobox', { name: /대상/ }));
    await user.click(await screen.findByRole('option', { name: '제1공장' }));
    expect(within(dialog).getByRole('button', { name: t.applications.add })).toBeEnabled();

    await user.click(
      within(dialog).getByRole('radio', { name: t.applications.types.equipmentGroup }),
    );

    expect(within(dialog).getByRole('button', { name: t.applications.add })).toBeDisabled();
  });

  it('설비 그룹을 고르면 생산라인 목록에서 고른다', async () => {
    const { user } = renderScreen();

    await selectCalendar(user, 'CAL-A');
    await user.click(within(applicationPane()).getByRole('button', { name: t.applications.add }));
    const dialog = await screen.findByRole('dialog', { name: t.applications.addTitle });

    await user.click(
      within(dialog).getByRole('radio', { name: t.applications.types.equipmentGroup }),
    );
    await user.click(within(dialog).getByRole('combobox', { name: /대상/ }));

    expect(await screen.findByRole('option', { name: '프레스라인 A' })).toBeInTheDocument();
  });

  it('대상을 고르기 전에는 지정을 잠근다', async () => {
    const { user } = renderScreen();

    await selectCalendar(user, 'CAL-A');
    await user.click(within(applicationPane()).getByRole('button', { name: t.applications.add }));
    const dialog = await screen.findByRole('dialog', { name: t.applications.addTitle });

    expect(within(dialog).getByRole('button', { name: t.applications.add })).toBeDisabled();
  });
});

const effectivePane = () => screen.getByRole('region', { name: t.effective.title });

describe('W-05-09 작업 캘린더 — 해석 미리보기', () => {
  it('캘린더를 고르기 전에는 서지 않는다', async () => {
    renderScreen();

    await screen.findByRole('button', { name: 'CAL-A' });

    expect(screen.queryByRole('region', { name: t.effective.title })).not.toBeInTheDocument();
  });

  it('고르면 설비를 고르라고 말한다', async () => {
    const { user } = renderScreen();

    await selectCalendar(user, 'CAL-A');

    expect(within(effectivePane()).getByText(t.effective.pickEquipment)).toBeInTheDocument();
  });

  it('설비를 고르기 전에는 해석을 조회하지 않는다', async () => {
    const { user, effectiveRequests } = renderScreen();

    await selectCalendar(user, 'CAL-A');

    expect(effectiveRequests).toHaveLength(0);
  });

  it('설비를 고르면 따르는 캘린더와 정해진 층을 말한다', async () => {
    const { user } = renderScreen({
      respondEffective: () =>
        jsonResponse({
          equipmentId: 3001,
          equipmentName: '프레스 1호기',
          calendarCode: 'CAL-A',
          workCalendarId: 5001,
          resolvedFromLevelCode: 'PLANT',
          steps: [
            {
              levelCode: 'EQUIPMENT_GROUP',
              targetId: 21,
              targetName: '프레스라인 A',
              hasApplication: false,
            },
            { levelCode: 'PLANT', targetId: 11, targetName: '제1공장', hasApplication: true },
          ],
        }),
    });

    await selectCalendar(user, 'CAL-A');
    await user.click(within(effectivePane()).getByRole('combobox', { name: /설비/ }));
    await user.click(await screen.findByRole('option', { name: '프레스 1호기' }));

    expect(
      await within(effectivePane()).findByText(
        t.effective.follows('CAL-A', t.effective.levels.plant),
      ),
    ).toBeInTheDocument();
  });

  it('훑은 경로를 차례대로 보인다', async () => {
    const { user } = renderScreen({
      respondEffective: () =>
        jsonResponse({
          equipmentId: 3001,
          equipmentName: '프레스 1호기',
          calendarCode: 'CAL-A',
          resolvedFromLevelCode: 'PLANT',
          steps: [
            {
              levelCode: 'EQUIPMENT_GROUP',
              targetId: 21,
              targetName: '프레스라인 A',
              hasApplication: false,
            },
            { levelCode: 'PLANT', targetId: 11, targetName: '제1공장', hasApplication: true },
          ],
        }),
    });

    await selectCalendar(user, 'CAL-A');
    await user.click(within(effectivePane()).getByRole('combobox', { name: /설비/ }));
    await user.click(await screen.findByRole('option', { name: '프레스 1호기' }));

    const rows = await within(effectivePane()).findAllByRole('row');

    expect(rows[1]).toHaveTextContent('프레스라인 A');
    expect(rows[1]).toHaveTextContent(t.effective.noApplication);
    expect(rows[2]).toHaveTextContent('제1공장');
    expect(rows[2]).toHaveTextContent(t.effective.hasApplication);
  });

  it('경로 표의 칸 이름이 「대상」이다', async () => {
    const { user } = renderScreen({
      respondEffective: () =>
        jsonResponse({
          equipmentId: 3001,
          equipmentName: '프레스 1호기',
          calendarCode: 'CAL-A',
          resolvedFromLevelCode: 'PLANT',
          steps: [
            { levelCode: 'PLANT', targetId: 11, targetName: '제1공장', hasApplication: true },
          ],
        }),
    });

    await selectCalendar(user, 'CAL-A');
    await user.click(within(effectivePane()).getByRole('combobox', { name: /설비/ }));
    await user.click(await screen.findByRole('option', { name: '프레스 1호기' }));

    const headers = await within(effectivePane()).findAllByRole('columnheader');

    expect(headers.map((header) => header.textContent)).toContain(t.effective.stepTarget);
  });

  it('어느 층에도 지정이 없으면 그 사실을 밝힌다', async () => {
    const { user } = renderScreen({
      respondEffective: () =>
        jsonResponse({
          equipmentId: 3001,
          equipmentName: '프레스 1호기',
          steps: [
            { levelCode: 'PLANT', targetId: 11, targetName: '제1공장', hasApplication: false },
          ],
        }),
    });

    await selectCalendar(user, 'CAL-A');
    await user.click(within(effectivePane()).getByRole('combobox', { name: /설비/ }));
    await user.click(await screen.findByRole('option', { name: '프레스 1호기' }));

    expect(await within(effectivePane()).findByText(t.effective.none)).toBeInTheDocument();
  });

  it('해석 조회가 실패하면 다시 시도할 자리를 준다', async () => {
    const { user } = renderScreen({
      respondEffective: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await selectCalendar(user, 'CAL-A');
    await user.click(within(effectivePane()).getByRole('combobox', { name: /설비/ }));
    await user.click(await screen.findByRole('option', { name: '프레스 1호기' }));

    expect(
      await within(effectivePane()).findByRole('button', { name: messages.common.retry }),
    ).toBeInTheDocument();
  });
});
