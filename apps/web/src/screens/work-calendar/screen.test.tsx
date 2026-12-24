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

  it('「다시 시도」가 조회를 다시 낸다', async () => {
    const { user, sent } = renderScreen({
      respondCalendars: () => jsonResponse({ message: '서버 오류' }, { status: 500 }),
    });

    await user.click(await screen.findByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(sent.length).toBeGreaterThan(1);
    });
  });
});

describe('W-05-09 작업 캘린더 — 등록·수정', () => {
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

  it('중지 뒤에 목록을 다시 읽는다', async () => {
    const { user, sent } = renderScreen();

    await openRetire(user, 'CAL-A');
    const before = sent.length;
    await user.click(within(confirmDialog()).getByRole('button', { name: t.retire.confirm }));

    await waitFor(() => {
      expect(sent.length).toBeGreaterThan(before);
    });
  });
});

describe('W-05-09 작업 캘린더 — 달력 그리드', () => {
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
});

const applicationPane = () => screen.getByRole('region', { name: t.applications.title });

describe('W-05-09 작업 캘린더 — 적용 대상', () => {
  it('고르면 이 캘린더를 따르는 대상만 조회한다', async () => {
    const { user, applicationRequests } = renderScreen();

    await selectCalendar(user, 'CAL-A');

    await waitFor(() => {
      expect(
        applicationRequests.some((url) => url.searchParams.get('workCalendarId') === '5001'),
      ).toBe(true);
    });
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
});

const effectivePane = () => screen.getByRole('region', { name: t.effective.title });

describe('W-05-09 작업 캘린더 — 해석 미리보기', () => {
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
});
