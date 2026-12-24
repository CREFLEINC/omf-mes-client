import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useSearchParams } from 'react-router';
import { describe, expect, it } from 'vitest';

import { plantToday } from '../../patterns/plant-time';
import { pickDate } from '../../test/date-picker';
import { SYNTHETIC_SESSION } from '../../test/session-harness';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { partnerFixtures, shipmentRequestFixtures } from './fixtures';
import { ShipmentScheduleScreen } from './screen';

const t = messages.shipmentSchedule;

const ROUTE = '/shipment/shipment-schedule';
const LIST_PATH = '/logistics/shipment-requests';
const PARTNERS_PATH = '/mdm/partners';

const ROWS = shipmentRequestFixtures;

interface RecordedRequest {
  method: string;
  url: URL;
}

const createRecordingFetch = (
  routes: StubRoute[],
): { fetch: StubFetch; requests: RecordedRequest[] } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);

  const fetch: StubFetch = async (request) => {
    requests.push({ method: request.method, url: new URL(request.url) });

    return stub(request);
  };

  return { fetch, requests };
};

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const listBody = (
  items: unknown[],
  page: Partial<{ page: number; size: number; total: number }> = {},
) => ({ items, page: { page: 1, size: 50, total: items.length, ...page } });

const listRoute = (
  items: unknown[] = ROWS,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingListRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(body, { status }),
});

const lookupRoute = (
  pathname: string,
  items: unknown[],
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingLookupRoute = (pathname: string): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

const partnerRoutes = (): StubRoute[] => [lookupRoute(PARTNERS_PATH, partnerFixtures)];

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const SearchProbe = ({ to }: { to: string }) => {
  const [, setSearchParams] = useSearchParams();

  return (
    <button
      type="button"
      onClick={() => {
        setSearchParams(new URLSearchParams(to));
      }}
    >
      주소 이동
    </button>
  );
};

const renderScreen = (
  routes: StubRoute[],
  search = '',
  navigateTo = '',
): { requests: RecordedRequest[]; user: ReturnType<typeof userEvent.setup> } => {
  const { fetch, requests } = createRecordingFetch(routes);

  renderWithProviders(
    <>
      <ShipmentScheduleScreen />
      <LocationProbe />
      <SearchProbe to={navigateTo} />
    </>,
    { fetch, route: `${ROUTE}${search}`, session: SYNTHETIC_SESSION },
  );

  return { requests, user: userEvent.setup() };
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const currentLocation = (): string => screen.getByTestId('location').textContent ?? '';

const listTable = (): HTMLElement => screen.getAllByRole('table')[0] as HTMLElement;

const SHIP_DATE_FROM = '?shipDateFrom=2026-08-01';

describe('ShipmentScheduleScreen — 출하일 시작 없이는 조회하지 않는다', () => {
  it('출하일 시작 없이 진입하면 시작일을 오늘로 채워 조회한다', async () => {
    const { requests } = renderScreen([listRoute(), ...partnerRoutes()]);

    await screen.findByText('SAMPLE-SR-0001');

    const query = requestsTo(requests, LIST_PATH)[0]?.url.searchParams;
    expect(query?.get('shipDateFrom')).toBe(plantToday());
    expect(query?.has('shipDateTo')).toBe(false);
  });

  it('출하일 시작을 채우면 조회가 나간다', async () => {
    const { requests } = renderScreen([listRoute(), ...partnerRoutes()], SHIP_DATE_FROM);

    await screen.findByText('SAMPLE-SR-0001');

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
  });

  it('시작일이 종료일보다 뒤면 조회하지 않는다', async () => {
    const { requests } = renderScreen(
      [listRoute(), ...partnerRoutes()],
      '?shipDateFrom=2026-09-01&shipDateTo=2026-08-31',
    );

    await screen.findByText(t.reasons.periodReversed);

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(0);
  });

  it('없는 날짜가 시작에 있으면 요청을 보내지 않고 형식 사유를 낸다', async () => {
    const { requests } = renderScreen(
      [listRoute(), ...partnerRoutes()],
      '?shipDateFrom=2026-02-31',
    );

    await screen.findByText(t.reasons.periodInvalid);

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(0);
  });
});

describe('ShipmentScheduleScreen — 조건과 주소', () => {
  it('주소의 조건이 요청 쿼리에 그대로 실린다', async () => {
    const { requests } = renderScreen(
      [listRoute(), ...partnerRoutes()],
      '?shipDateFrom=2026-08-01&shipDateTo=2026-08-31&customer=9101&shipToPartner=9111&progress=PARTIALLY_SHIPPED&inspection=true',
    );

    await screen.findByText('SAMPLE-SR-0001');

    const query = requestsTo(requests, LIST_PATH)[0]?.url.searchParams;

    expect(query?.get('shipDateFrom')).toBe('2026-08-01');
    expect(query?.get('shipDateTo')).toBe('2026-08-31');
    expect(query?.get('customerId')).toBe('9101');
    expect(query?.get('shipToPartnerId')).toBe('9111');
    expect(query?.get('shipmentProgressCode')).toBe('PARTIALLY_SHIPPED');
    expect(query?.has('statusCode')).toBe(false);
    expect(query?.get('shippingInspectionRequired')).toBe('true');
  });

  it('조건 줄에서 조회하면 주소와 요청에 함께 나타난다', async () => {
    const { requests, user } = renderScreen([listRoute(), ...partnerRoutes()], SHIP_DATE_FROM);

    await screen.findByText('SAMPLE-SR-0001');

    await pickDate(user, screen.getByLabelText(t.fields.periodTo), '2026-08-31');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });

    expect(currentLocation()).toContain('shipDateTo=2026-08-31');
  });

  it('뒤집힌 기간은 요청을 보내지 않는다', async () => {
    const { requests } = renderScreen(
      [listRoute(), ...partnerRoutes()],
      '?shipDateFrom=2026-08-31&shipDateTo=2026-08-01',
    );

    await screen.findByText(t.reasons.periodReversed);

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(0);
  });
});

describe('ShipmentScheduleScreen — 정렬', () => {
  it('머리글을 누르면 sort가 요청에 실리고 쪽이 첫 쪽으로 돌아간다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(ROWS, { total: 120 }), ...partnerRoutes()],
      `${SHIP_DATE_FROM}&page=2`,
    );

    await screen.findByText('SAMPLE-SR-0001');
    const header = screen.getByRole('columnheader', { name: t.table.requestedShipDate });
    await user.click(within(header).getByRole('button'));

    await waitFor(() => {
      expect(currentLocation()).toContain('sort=requestedShipDate');
    });

    expect(currentLocation()).not.toContain('page=');
    expect(requestsTo(requests, LIST_PATH).at(-1)?.url.searchParams.get('sort')).toBe(
      'requestedShipDate',
    );
  });
});

describe('ShipmentScheduleScreen — 조회 실패', () => {
  it('조회에 실패하면 배너와 다시 시도가 나온다', async () => {
    const { requests, user } = renderScreen(
      [failingListRoute(500), ...partnerRoutes()],
      SHIP_DATE_FROM,
    );

    await screen.findByText(messages.httpError.loadTitle);

    const before = requestsTo(requests, LIST_PATH).length;
    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(before);
    });
  });
});

describe('ShipmentScheduleScreen — 참조 값', () => {
  it('참조 목록 조회가 실패하면 사유와 다시 시도를 낸다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(), failingLookupRoute(PARTNERS_PATH)],
      SHIP_DATE_FROM,
    );

    await screen.findByText(t.reasons.referencesFailed);

    expect(listTable()).toHaveTextContent(t.values.referenceFailed);

    const before = requestsTo(requests, PARTNERS_PATH).length;
    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, PARTNERS_PATH).length).toBeGreaterThan(before);
    });
  });
});
const DETAIL_PATH = `${LIST_PATH}/9001`;

describe('ShipmentScheduleScreen — 피처 010 진행·교체 표시', () => {
  it('Q10 검색어 · 완료 대기만 · LOT 교체 있음이 요청 쿼리에 실린다', async () => {
    const { requests } = renderScreen(
      [listRoute(), ...partnerRoutes()],
      `${SHIP_DATE_FROM}&q=SAMPLE&ready=true&replaced=true`,
    );

    await screen.findByText('SAMPLE-SR-0001');
    const query = requestsTo(requests, LIST_PATH)[0]?.url.searchParams;

    expect(query?.get('q')).toBe('SAMPLE');
    expect(query?.get('completionReadyOnly')).toBe('true');
    expect(query?.get('hasReplacement')).toBe('true');
  });
});

describe('ShipmentScheduleScreen — 피처 012 목록', () => {
  const countedListRoute = (
    counts: Record<string, number>,
    items: unknown[] = ROWS,
  ): StubRoute => ({
    match: (request) => isGet(request, LIST_PATH),
    respond: () => jsonResponse({ ...listBody(items), erpSendStatusCounts: counts }),
  });

  it('US4-1·Q13 ERP 송신은 「조건 더보기」의 선택 칸 — 선택지에 건수를 붙이고 0 건 상태는 빼며, 고르고 조회하면 erpSendStatus 로 거른다', async () => {
    const { requests, user } = renderScreen(
      [
        countedListRoute({ PENDING: 2, SENT: 15, NOT_QUEUED: 1, NO_SHIPMENT: 14 }),
        ...partnerRoutes(),
      ],
      SHIP_DATE_FROM,
    );

    await screen.findByText('SAMPLE-SR-0001');
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.click(screen.getByRole('combobox', { name: t.bu012.erpSend }));

    expect(
      await screen.findByRole('option', { name: t.bu012.erpChip(t.bu012.erpStatus.NOT_QUEUED, 1) }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: t.bu012.erpChip(t.bu012.erpStatus.SENT, 15) }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('option', { name: new RegExp(t.bu012.erpStatus.SEND_ERROR, 'u') }),
    ).toBeNull();

    await user.click(
      screen.getByRole('option', { name: t.bu012.erpChip(t.bu012.erpStatus.PENDING, 2) }),
    );
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(
        requestsTo(requests, LIST_PATH).some(
          (request) => request.url.searchParams.get('erpSendStatus') === 'PENDING',
        ),
      ).toBe(true);
    });
    expect(currentLocation()).toContain('erp=PENDING');
  });

  it('FR-007·FR-008 사업부는 조회 조건 셋째 칸이고, 고르면 businessUnitId 로 거른다', async () => {
    const { requests, user } = renderScreen(
      [
        listRoute(),
        lookupRoute('/mdm/business-units', [
          {
            businessUnitId: 8301,
            legalEntityId: 1,
            businessUnitCode: 'SYN-BU',
            businessUnitName: '합성 사업부 X',
            isActive: true,
          },
          {
            businessUnitId: 8399,
            legalEntityId: 1,
            businessUnitCode: 'SYN-BU-OUT',
            businessUnitName: '범위 밖 사업부',
            isActive: true,
          },
        ]),
        ...partnerRoutes(),
      ],
      SHIP_DATE_FROM,
    );

    await user.click(await screen.findByRole('combobox', { name: t.bu012.businessUnit }));
    expect(screen.queryByRole('option', { name: '범위 밖 사업부' })).toBeNull();
    await user.click(await screen.findByRole('option', { name: '합성 사업부 X' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(
        requestsTo(requests, LIST_PATH).some(
          (request) => request.url.searchParams.get('businessUnitId') === '8301',
        ),
      ).toBe(true);
    });
  });
});
