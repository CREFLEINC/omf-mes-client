import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { pickDate } from '../../test/date-picker';
import { messageRow } from '../integration-sync/fixtures';
import type { Session } from '../../patterns/session';
import { presetPeriod } from './created-period';
import { ErpOutboundScreen } from './screen';

const ROUTE = '/master-data/erp-outbound';
const SETTINGS_PATH = '/integration/outbound-item-settings';
const MESSAGES_PATH = '/integration/messages';

const SETTINGS = {
  items: [
    {
      outboundItemCode: 'PRODUCTION_RESULT',
      outboundItemName: '생산 실적',
      enabled: true,
      locked: true,
      lockReason: '필수',
      interfaceCode: 'IF-WO-CLOSE-SEND',
      pendingMessageCount: 0,
      failedMessageCount: 0,
    },
    {
      outboundItemCode: 'GOODS_RECEIPT',
      outboundItemName: '입고 (G/R)',
      enabled: true,
      locked: false,
      interfaceCode: 'IF-GR-SEND',
      pendingMessageCount: 2,
      failedMessageCount: 1,
    },
    {
      outboundItemCode: 'SHIPMENT_PGI',
      outboundItemName: '출하 (PGI)',
      enabled: false,
      locked: false,
      interfaceCode: 'IF-SHIPMENT-PGI-SEND',
      pendingMessageCount: 0,
      failedMessageCount: 0,
    },
    {
      outboundItemCode: 'RETURN',
      outboundItemName: '반품',
      enabled: true,
      locked: false,
      interfaceCode: null,
      pendingMessageCount: 0,
      failedMessageCount: 0,
    },
  ],
};

const GR_PENDING = [
  messageRow({
    integrationMessageId: 9101,
    messageKey: 'IF-GR-SEND:SAMPLE-GR-0001',
    interfaceCode: 'IF-GR-SEND',
    directionCode: 'OUTBOUND',
    statusCode: 'PENDING',
    targetTypeCode: 'GOODS_RECEIPT',
    targetId: 7701,
    retryCount: 0,
    lastErrorMessage: null,
  }),
  messageRow({
    integrationMessageId: 9102,
    messageKey: 'IF-GR-SEND:SAMPLE-GR-0002',
    interfaceCode: 'IF-GR-SEND',
    directionCode: 'OUTBOUND',
    statusCode: 'PENDING',
    targetTypeCode: 'GOODS_RECEIPT',
    targetId: 7702,
    retryCount: 0,
    lastErrorMessage: null,
  }),
];

const settingsRoute: StubRoute = {
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === SETTINGS_PATH,
  respond: () => jsonResponse(SETTINGS),
};

const messagesRoute = (status = 200): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === MESSAGES_PATH,
  respond: (request) => {
    if (status !== 200) return jsonResponse({ message: '' }, { status });
    const query = new URL(request.url).searchParams;
    const isGrPending =
      query.get('interfaceCode') === 'IF-GR-SEND' && query.get('statusCode') === 'PENDING';
    const items = isGrPending ? GR_PENDING : [];

    return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
  },
});

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const renderScreen = (routes: StubRoute[], search = '', session?: Session | null) => {
  const requests: URL[] = [];
  const stub = createStubFetch(routes);
  const fetch: StubFetch = async (request) => {
    requests.push(new URL(request.url));

    return stub(request);
  };

  renderWithProviders(
    <>
      <div id="hub-actions" data-testid="hub-actions" />
      <ErpOutboundScreen />
      <LocationProbe />
    </>,
    { fetch, route: `${ROUTE}${search}`, ...(session === undefined ? {} : { session }) },
  );

  return { requests, user: userEvent.setup() };
};

const itemsPane = () => within(screen.getByRole('region', { name: '송신 항목' }));
const pendingPane = () => within(screen.getByRole('region', { name: '송신 대기 목록' }));
const itemRow = (name: string): HTMLElement => {
  const row = itemsPane()
    .getByRole('button', { name: `${name} 선택` })
    .closest('tr');
  if (row === null) throw new Error(`${name} 줄이 없습니다`);

  return row;
};
const pendingListRequests = (requests: URL[]) =>
  requests.filter((url) => url.pathname === MESSAGES_PATH && url.searchParams.get('size') !== '1');

describe('ErpOutboundScreen — 송신 항목', () => {
  it('송신 항목마다 송신 여부와 대기 · 실패 건수를 낸다 — 송신이 없는 항목은 「—」다', async () => {
    renderScreen([settingsRoute, messagesRoute()]);

    await itemsPane().findByRole('button', { name: '입고 (G/R) 선택' });
    await waitFor(() => {
      expect(
        within(itemRow('입고 (G/R)'))
          .getAllByRole('cell')
          .map((c) => c.textContent),
      ).toEqual(['입고 (G/R)', '—', 'ON', '2건', '1건']);
    });
    expect(within(itemRow('생산 실적')).getByText('필수')).toBeInTheDocument();
    expect(within(itemRow('출하 (PGI)')).getByText('OFF')).toBeInTheDocument();
    expect(
      within(itemRow('반품'))
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['반품', '—', 'ON', '—', '—']);
  });

  it('건수는 송신 항목 설정에 실려 오는 서버 값이다 — 메시지 목록을 따로 세지 않는다', async () => {
    const { requests } = renderScreen([settingsRoute, messagesRoute()]);

    await waitFor(() => {
      expect(within(itemRow('입고 (G/R)')).getByText('2건')).toBeInTheDocument();
    });
    expect(requests.filter((url) => url.searchParams.get('size') === '1')).toHaveLength(0);
  });
});

describe('ErpOutboundScreen — 상태 선택', () => {
  it('상태 선택으로 화면 안에서 거른다 — 송신 대기 · 송신 OFF(#358)', async () => {
    const { user } = renderScreen([settingsRoute, messagesRoute()]);
    await itemsPane().findByRole('button', { name: '입고 (G/R) 선택' });
    const filter = within(screen.getByRole('region', { name: '조회 조건' }));

    await user.click(filter.getByRole('combobox', { name: '송신 상태 선택' }));
    await user.click(screen.getByRole('option', { name: '송신 OFF' }));
    await user.click(filter.getByRole('button', { name: '조회' }));

    expect(itemsPane().getByRole('button', { name: '출하 (PGI) 선택' })).toBeInTheDocument();
    expect(itemsPane().queryByRole('button', { name: '입고 (G/R) 선택' })).toBeNull();

    await user.click(filter.getByRole('combobox', { name: '송신 상태 선택' }));
    await user.click(screen.getByRole('option', { name: '송신 대기' }));
    await user.click(filter.getByRole('button', { name: '조회' }));

    expect(itemsPane().getByRole('button', { name: '입고 (G/R) 선택' })).toBeInTheDocument();
    expect(itemsPane().queryByRole('button', { name: '반품 선택' })).toBeNull();
  });
});

describe('ErpOutboundScreen — 탭 막대 송신 켜짐 · 꺼짐', () => {
  it('송신이 꺼진 서버면 「송신 OFF」를 세우고, 대기 · 실패 건수 칩은 두지 않는다(사용자 지시 2026-12-04)', async () => {
    renderScreen([
      {
        match: (request) =>
          request.method === 'GET' && new URL(request.url).pathname === SETTINGS_PATH,
        respond: () => jsonResponse({ ...SETTINGS, sendEnabled: false }),
      },
      messagesRoute(),
    ]);

    const hub = within(screen.getByTestId('hub-actions'));
    expect(await hub.findByText('송신 OFF')).toBeInTheDocument();
    expect(hub.queryByText(/^송신 (대기|실패) /)).toBeNull();
  });

  it('켜짐을 모르는 서버(응답에 없음)면 켜짐 · 꺼짐을 세우지 않는다', async () => {
    renderScreen([settingsRoute, messagesRoute()]);
    await itemsPane().findByRole('button', { name: '입고 (G/R) 선택' });

    const hub = within(screen.getByTestId('hub-actions'));
    expect(hub.queryByText(/^송신 (ON|OFF)$/)).toBeNull();
  });
});

describe('ErpOutboundScreen — 끝 쪽 넘김', () => {
  it('송신 예정이 끝 쪽을 넘었으면 「첫 쪽으로」로 빠져나간다', async () => {
    const beyondRoute: StubRoute = {
      match: (request) => {
        const url = new URL(request.url);
        return url.pathname === MESSAGES_PATH && url.searchParams.get('page') === '3';
      },
      respond: () => jsonResponse({ items: [], page: { page: 3, size: 20, total: 2 } }),
    };
    const { user } = renderScreen(
      [beyondRoute, settingsRoute, messagesRoute()],
      '?item=GOODS_RECEIPT&page=3',
    );

    expect(await pendingPane().findByText('이 쪽에는 송신 대기 건이 없습니다')).toBeInTheDocument();
    await user.click(pendingPane().getByRole('button', { name: '첫 쪽으로' }));

    expect(await pendingPane().findByText('SAMPLE-GR-0001')).toBeInTheDocument();
    expect(screen.getByTestId('location')).not.toHaveTextContent('page=');
  });
});

describe('ErpOutboundScreen — 송신 예정 목록', () => {
  it('고르지 않았으면 첫 항목을 연다', async () => {
    renderScreen([settingsRoute, messagesRoute()]);

    expect(await pendingPane().findByText('송신 대기 건이 없습니다')).toBeInTheDocument();
    expect(pendingPane().getByRole('heading', { name: '송신 대기 목록' })).toBeInTheDocument();
    expect(itemsPane().getByRole('button', { name: '생산 실적 선택' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('고른 항목을 다시 눌러 풀어도 등록일 조건 · 쪽 크기는 주소에 남는다', async () => {
    const { user } = renderScreen(
      [settingsRoute, messagesRoute()],
      '?item=GOODS_RECEIPT&from=2026-11-01&to=2026-11-07&size=50',
    );

    await user.click(await itemsPane().findByText('입고 (G/R)'));

    expect(screen.getByTestId('location')).toHaveTextContent(
      `${ROUTE}?item=&from=2026-11-01&to=2026-11-07&size=50`,
    );
  });

  it('항목 줄을 누르면 그 항목의 송신 예정을 주소에 남기고 목록으로 낸다', async () => {
    const { requests, user } = renderScreen([settingsRoute, messagesRoute()]);

    await user.click(await itemsPane().findByText('입고 (G/R)'));

    expect(
      await pendingPane().findByRole('heading', { name: '송신 대기 목록' }),
    ).toBeInTheDocument();
    expect(pendingPane().getByText('SAMPLE-GR-0001')).toBeInTheDocument();
    expect(pendingPane().queryByText('IF-GR-SEND:SAMPLE-GR-0001')).toBeNull();
    expect(pendingPane().queryByText('GOODS_RECEIPT · 7702')).toBeNull();
    expect(screen.getByTestId('location')).toHaveTextContent(`${ROUTE}?item=GOODS_RECEIPT`);

    const list = pendingListRequests(requests).at(-1);
    expect(list?.searchParams.get('interfaceCode')).toBe('IF-GR-SEND');
    expect(list?.searchParams.get('statusCode')).toBe('PENDING');
    expect(list?.searchParams.get('directionCode')).toBe('OUTBOUND');
  });

  it('상세에서 송신 실패로 바꾸면 실패 건을 불러 같은 표로 보이고 주소에 남긴다', async () => {
    const { requests, user } = renderScreen([settingsRoute, messagesRoute()]);

    await user.click(await itemsPane().findByText('입고 (G/R)'));
    const switcher = await screen.findByRole('group', { name: '송신 목록 구분' });
    expect(within(switcher).getByRole('button', { name: /송신 대기/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(within(switcher).getByRole('button', { name: /송신 실패/ }));

    expect(await screen.findByRole('heading', { name: '송신 실패 목록' })).toBeInTheDocument();
    expect(await screen.findByText('송신 실패 건이 없습니다')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('status=failed');
    const list = pendingListRequests(requests).at(-1);
    expect(list?.searchParams.get('interfaceCode')).toBe('IF-GR-SEND');
    expect(list?.searchParams.get('statusCode')).toBe('FAILED');
  });

  it('송신 대기 표 아래 쪽 넘김 줄 — 총 N건 · 쪽 크기 · [처음]~[마지막], 쪽 크기는 서버 size 로 싣는다(사용자 지시 2026-11-24)', async () => {
    const { requests, user } = renderScreen(
      [settingsRoute, messagesRoute()],
      '?item=GOODS_RECEIPT',
    );

    await pendingPane().findByText('SAMPLE-GR-0001');
    const nav = within(pendingPane().getByRole('navigation', { name: '쪽 이동' }));
    expect(nav.getByText('총 2건')).toBeVisible();
    expect(nav.getByText('1 / 1')).toBeInTheDocument();
    for (const name of ['처음', '이전', '다음', '마지막']) {
      expect(nav.getByRole('button', { name })).toBeDisabled();
    }
    expect(pendingListRequests(requests).at(-1)?.searchParams.get('size')).toBe('50');

    await user.click(nav.getByRole('combobox', { name: '페이지 크기' }));
    expect(nav.getByRole('combobox', { name: '페이지 크기' })).toHaveTextContent('50건');
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /20건$/ }));

    await waitFor(() => {
      expect(pendingListRequests(requests).at(-1)?.searchParams.get('size')).toBe('20');
    });
    expect(screen.getByTestId('location')).toHaveTextContent('size=20');
    expect(screen.getByTestId('location')).not.toHaveTextContent('page=');
  });

  it('송신 대기가 없어도 쪽 넘김 줄은 선다(총 0건)', async () => {
    renderScreen([settingsRoute, messagesRoute()]);

    expect(await pendingPane().findByText('송신 대기 건이 없습니다')).toBeInTheDocument();
    const nav = within(pendingPane().getByRole('navigation', { name: '쪽 이동' }));
    expect(nav.getByText('총 0건')).toBeInTheDocument();
  });

  it('생성일 「전체」면 송신 대기를 전체 기간(2000-01-01 ~ 오늘)으로 부른다 — 서버는 기간을 꼭 받는다(#358)', async () => {
    const { requests } = renderScreen([settingsRoute, messagesRoute()], '?item=GOODS_RECEIPT');

    await pendingPane().findByText('SAMPLE-GR-0001');
    const chips = within(pendingPane().getByRole('group', { name: '등록일' }));
    expect(chips.getByRole('button', { name: '최근 1주일' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(chips.getByRole('button', { name: '최근 1개월' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(pendingPane().queryByRole('combobox', { name: '등록일' })).toBeNull();
    expect(pendingPane().queryByText('직접 지정')).toBeNull();
    expect(pendingPane().getByLabelText('시작일')).toHaveTextContent('날짜를 선택하세요');
    expect(pendingPane().getByLabelText('종료일')).toHaveTextContent('날짜를 선택하세요');
    const last = pendingListRequests(requests).at(-1);
    expect(last?.searchParams.get('createdFrom')).toMatch(/^2000-01-01T00:00:00[+-]\d{2}:\d{2}$/);
    expect(last?.searchParams.get('createdTo')).toMatch(/^\d{4}-\d{2}-\d{2}T23:59:59/);
  });

  it('등록일 날짜 두 칸으로 조회하면 그 기간을 실어 부르고 주소에 남긴다 — 날짜를 고치면 라벨 선택이 풀린다', async () => {
    const { requests, user } = renderScreen(
      [settingsRoute, messagesRoute()],
      '?item=GOODS_RECEIPT',
    );

    await pendingPane().findByText('SAMPLE-GR-0001');
    const week = within(pendingPane().getByRole('group', { name: '등록일' })).getByRole('button', {
      name: '최근 1주일',
    });
    await user.click(week);
    expect(week).toHaveAttribute('aria-pressed', 'true');
    await pickDate(user, pendingPane().getByLabelText('시작일'), '2026-11-01');
    expect(week).toHaveAttribute('aria-pressed', 'false');
    await pickDate(user, pendingPane().getByLabelText('종료일'), '2026-11-24');
    await user.click(pendingPane().getByRole('button', { name: '조회' }));

    await waitFor(() => {
      const last = pendingListRequests(requests).at(-1);
      expect(last?.searchParams.get('createdFrom')).toMatch(/^2026-11-01T00:00:00/);
      expect(last?.searchParams.get('createdTo')).toMatch(/^2026-11-24T23:59:59/);
    });
    expect(screen.getByTestId('location')).toHaveTextContent('from=2026-11-01&to=2026-11-24');
  });

  it('등록일 라벨을 누르면 그 범위를 바로 걸고, 다시 누르면 전체로 돌아간다(사용자 지시 2026-11-25)', async () => {
    const { requests, user } = renderScreen(
      [settingsRoute, messagesRoute()],
      '?item=GOODS_RECEIPT',
    );

    await pendingPane().findByText('SAMPLE-GR-0001');
    const chips = within(pendingPane().getByRole('group', { name: '등록일' }));
    const month = chips.getByRole('button', { name: '최근 1개월' });
    const expected = presetPeriod('month', new Date());
    await user.click(month);

    expect(month).toHaveAttribute('aria-pressed', 'true');
    expect(chips.getByRole('button', { name: '최근 1주일' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByTestId('location')).toHaveTextContent(
      `from=${expected.from}&to=${expected.to}`,
    );
    expect(pendingPane().getByLabelText('시작일')).toHaveTextContent(expected.from);
    expect(pendingPane().getByLabelText('종료일')).toHaveTextContent(expected.to);
    await waitFor(() => {
      const last = pendingListRequests(requests).at(-1);
      expect(last?.searchParams.get('createdFrom')).toMatch(
        new RegExp(`^${expected.from}T00:00:00`),
      );
      expect(last?.searchParams.get('createdTo')).toMatch(new RegExp(`^${expected.to}T23:59:59`));
    });

    await user.click(month);

    expect(month).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('location')).not.toHaveTextContent('from=');
    expect(screen.getByTestId('location')).not.toHaveTextContent('to=');
    expect(pendingPane().getByLabelText('시작일')).toHaveTextContent('날짜를 선택하세요');
    expect(pendingPane().getByLabelText('종료일')).toHaveTextContent('날짜를 선택하세요');
    await waitFor(() => {
      const last = pendingListRequests(requests).at(-1);
      expect(last?.searchParams.get('createdFrom')).toMatch(/^2000-01-01T00:00:00/);
    });
  });

  it('송신 대기 줄은 어디를 눌러도 고르고, 문서 번호는 링크가 아니다(사용자 지시 2026-11-24)', async () => {
    const { user } = renderScreen([settingsRoute, messagesRoute()], '?item=GOODS_RECEIPT');

    const cell = await pendingPane().findByText('SAMPLE-GR-0001');
    expect(pendingPane().queryByRole('link')).toBeNull();
    const pick = pendingPane().getByRole('button', { name: 'SAMPLE-GR-0001 선택' });
    expect(pick).not.toHaveAttribute('aria-current', 'true');

    await user.click(cell.closest('tr')?.querySelector('td:last-child') ?? cell);

    expect(pick).toHaveAttribute('aria-current', 'true');
  });

  it('고른 송신 대기 줄을 다시 누르면 선택이 풀린다(사용자 지시 2026-11-24)', async () => {
    const { user } = renderScreen([settingsRoute, messagesRoute()], '?item=GOODS_RECEIPT');

    await pendingPane().findByText('SAMPLE-GR-0001');
    const pick = pendingPane().getByRole('button', { name: 'SAMPLE-GR-0001 선택' });
    await user.click(pick);
    expect(pick).toHaveAttribute('aria-current', 'true');
    await user.click(pick);

    expect(pick).not.toHaveAttribute('aria-current');
  });

  it('고른 송신 항목을 다시 누르면 선택이 풀리고 첫 항목으로 되돌아가지 않는다(사용자 지시 2026-11-24)', async () => {
    const { user } = renderScreen([settingsRoute, messagesRoute()], '?item=GOODS_RECEIPT');

    await pendingPane().findByText('SAMPLE-GR-0001');
    await user.click(itemsPane().getByRole('button', { name: '입고 (G/R) 선택' }));

    expect(await screen.findByText('송신 항목을 선택하세요.')).toBeInTheDocument();
    expect(itemsPane().getByRole('button', { name: '입고 (G/R) 선택' })).not.toHaveAttribute(
      'aria-current',
    );
    expect(itemsPane().getByRole('button', { name: '생산 실적 선택' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('송신이 없는 항목(반품)은 목록을 부르지 않고 그 사실만 말한다', async () => {
    const { requests } = renderScreen([settingsRoute, messagesRoute()], '?item=RETURN');

    expect(
      await pendingPane().findByText('아직 ERP로 송신하지 않는 항목입니다'),
    ).toBeInTheDocument();
    expect(pendingListRequests(requests)).toHaveLength(0);
  });

  it('송신 항목 설정을 읽을 권한이 없으면(403) 목록 대신 권한 안내를 낸다', async () => {
    renderScreen(
      [
        {
          match: (request) =>
            request.method === 'GET' && new URL(request.url).pathname === SETTINGS_PATH,
          respond: () => jsonResponse({ message: '' }, { status: 403 }),
        },
        messagesRoute(),
      ],
      '?item=GOODS_RECEIPT',
    );

    expect(
      await itemsPane().findByText(
        '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.',
      ),
    ).toBeInTheDocument();
  });

  it('메시지를 읽을 권한이 없으면(403) 송신 예정 자리에 권한 안내를 낸다', async () => {
    renderScreen([settingsRoute, messagesRoute(403)], '?item=GOODS_RECEIPT');

    expect(
      await pendingPane().findByText(
        '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.',
      ),
    ).toBeInTheDocument();
  });
});

describe('ErpOutboundScreen — 조회 상자 · 배치(#358)', () => {
  it('송신 항목 이름으로 화면 안에서 거르고, 초기화하면 다 보인다 — 서버 요청은 그대로다', async () => {
    const { requests, user } = renderScreen([settingsRoute, messagesRoute()]);
    await itemsPane().findByRole('button', { name: '입고 (G/R) 선택' });
    const settingsCalls = requests.filter((url) => url.pathname === SETTINGS_PATH).length;
    expect(screen.queryByRole('button', { name: '초기화' })).toBeNull();

    await user.type(screen.getByRole('searchbox', { name: '송신 항목 검색' }), '입고');
    await user.click(
      within(screen.getByRole('region', { name: '조회 조건' })).getByRole('button', {
        name: '조회',
      }),
    );

    expect(itemsPane().getByRole('button', { name: '입고 (G/R) 선택' })).toBeInTheDocument();
    expect(itemsPane().queryByRole('button', { name: '반품 선택' })).toBeNull();
    expect(itemsPane().getByText('총 1건')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(itemsPane().getByRole('button', { name: '반품 선택' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '초기화' })).toBeNull();
    expect(requests.filter((url) => url.pathname === SETTINGS_PATH)).toHaveLength(settingsCalls);
  });

  it('맞는 항목이 없으면 목록 자리에 빈 안내를 낸다', async () => {
    const { user } = renderScreen([settingsRoute, messagesRoute()]);
    await itemsPane().findByRole('button', { name: '입고 (G/R) 선택' });

    await user.type(screen.getByRole('searchbox', { name: '송신 항목 검색' }), '없는 이름{Enter}');

    expect(itemsPane().getByText('조건에 맞는 송신 항목이 없습니다')).toBeInTheDocument();
  });

  it('[좌우 | 상하] 배치 단추는 조회 줄 오른쪽 끝 「목록 접기」 왼쪽에 선다(사용자 지시 2026-12-05)', async () => {
    renderScreen([settingsRoute, messagesRoute()]);
    await itemsPane().findByRole('button', { name: '입고 (G/R) 선택' });

    const hub = within(screen.getByTestId('hub-actions'));
    expect(hub.queryByRole('group', { name: '목록·상세 배치' })).toBeNull();
    expect(
      screen
        .getByRole('group', { name: '목록·상세 배치' })
        .closest('.filter-bar > .filter-view-tools'),
    ).not.toBeNull();
  });
});

const SEND_CONTENT_EMPTY = {
  stateCode: 'READY',
  blockedReason: null,
  isCancellation: false,
  erpOrderNo: null,
  itemCode: null,
  itemName: null,
  goodQty: null,
  defectQty: null,
  movementTypeCode: null,
  storageLocationCodes: [],
  reportDate: null,
  lineCount: 0,
};

const RECEIPT_CONTENT = {
  ...SEND_CONTENT_EMPTY,
  erpOrderNo: 'SAMPLE-PD-0001',
  itemCode: 'SAMPLE-ITEM-01',
  itemName: '견본 제품',
  goodQty: 1200,
  defectQty: 3,
  storageLocationCodes: ['WH40'],
  reportDate: '2026-12-16',
};

const ISSUE_CONTENT = {
  ...SEND_CONTENT_EMPTY,
  isCancellation: true,
  erpOrderNo: 'SAMPLE-PD-0002',
  movementTypeCode: 'I01',
  storageLocationCodes: ['WH21', 'WH22'],
  reportDate: '2026-12-16',
  lineCount: 2,
};

const BLOCKED_CONTENT = {
  ...SEND_CONTENT_EMPTY,
  stateCode: 'BLOCKED',
  blockedReason: '입고 창고를 찾지 못했습니다.',
};

const ISSUE_LINES = [
  {
    itemCode: 'SAMPLE-MAT-01',
    itemName: '견본 자재 1',
    qty: 672,
    uomCode: 'EA',
    storageLocationCode: 'WH21',
  },
  {
    itemCode: 'SAMPLE-MAT-02',
    itemName: null,
    qty: 12.5,
    uomCode: 'KG',
    storageLocationCode: 'WH22',
  },
];

const contentRow = (
  integrationMessageId: number,
  interfaceCode: string,
  documentNo: string,
  sendContent: unknown,
) => ({
  ...messageRow({
    integrationMessageId,
    messageKey: `${interfaceCode}:${documentNo}`,
    interfaceCode,
    directionCode: 'OUTBOUND',
    statusCode: 'PENDING',
    retryCount: 0,
    lastErrorMessage: null,
  }),
  sendContent,
});

const CONTENT_ROWS: Record<string, unknown[]> = {
  'IF-WO-CLOSE-SEND': [
    contentRow(9201, 'IF-WO-CLOSE-SEND', 'SAMPLE-WO-0001', RECEIPT_CONTENT),
    contentRow(9202, 'IF-WO-CLOSE-SEND', 'SAMPLE-WO-0002', BLOCKED_CONTENT),
  ],
  'IF-OTHER-ISSUE-SEND': [contentRow(9301, 'IF-OTHER-ISSUE-SEND', 'SAMPLE-WO-0003', ISSUE_CONTENT)],
};

const SEND_CONTENT_DETAIL: Record<string, unknown> = {
  '9201': { ...RECEIPT_CONTENT, lines: [] },
  '9202': { ...BLOCKED_CONTENT, lines: [] },
  '9301': { ...ISSUE_CONTENT, lines: ISSUE_LINES },
};

const contentListRoute: StubRoute = {
  match: (request) => {
    const url = new URL(request.url);
    return (
      request.method === 'GET' &&
      url.pathname === MESSAGES_PATH &&
      url.searchParams.get('statusCode') === 'PENDING' &&
      (url.searchParams.get('interfaceCode') ?? '') in CONTENT_ROWS
    );
  },
  respond: (request) => {
    const items = CONTENT_ROWS[new URL(request.url).searchParams.get('interfaceCode') ?? ''] ?? [];
    return jsonResponse({ items, page: { page: 1, size: 20, total: items.length } });
  },
};

const DETAIL_PATH = /^\/integration\/messages\/(\d+)\/send-content$/;

const contentDetailRoute: StubRoute = {
  match: (request) => request.method === 'GET' && DETAIL_PATH.test(new URL(request.url).pathname),
  respond: (request) => {
    const id = DETAIL_PATH.exec(new URL(request.url).pathname)?.[1] ?? '';
    return jsonResponse(SEND_CONTENT_DETAIL[id]);
  },
};

const settingsWithIssueRoute: StubRoute = {
  match: settingsRoute.match,
  respond: () =>
    jsonResponse({
      ...SETTINGS,
      items: [
        ...SETTINGS.items,
        {
          outboundItemCode: 'OTHER_ISSUE',
          outboundItemName: '자재 소모',
          enabled: true,
          locked: false,
          interfaceCode: 'IF-OTHER-ISSUE-SEND',
          pendingMessageCount: 1,
          failedMessageCount: 0,
        },
      ],
    }),
};

const contentRoutes = [
  contentDetailRoute,
  contentListRoute,
  settingsWithIssueRoute,
  messagesRoute(),
];

const contentPane = () => within(pendingPane().getByRole('region', { name: '보내는 내용' }));
const contentValue = (label: string): string =>
  contentPane().getByText(label, { selector: 'dt' }).parentElement?.querySelector('dd')
    ?.textContent ?? '';
const headersOf = (table: HTMLElement): string[] =>
  within(table)
    .getAllByRole('columnheader')
    .map((cell) => (cell.textContent ?? '').replace('drag_indicator', ''));

describe('ErpOutboundScreen — 보내는 내용', () => {
  it('생산 실적은 보내는 내용을 20건씩 함께 조회하고, 줄을 고르면 생산입고로 보내는 내용을 보인다', async () => {
    const { requests, user } = renderScreen(contentRoutes);

    expect(await pendingPane().findByText('SAMPLE-WO-0001')).toBeInTheDocument();
    const list = pendingListRequests(requests).at(-1);
    expect(list?.searchParams.get('includeSendContent')).toBe('true');
    expect(list?.searchParams.get('size')).toBe('20');

    const table = pendingPane().getByRole('table', { name: '송신 대기 목록' });
    expect(headersOf(table).slice(0, 3)).toEqual(['문서 번호', '송신 내용', 'ERP W/O 번호']);
    expect(within(table).getByText('이대로 보냄')).toBeInTheDocument();
    expect(within(table).getByText('SAMPLE-PD-0001')).toBeInTheDocument();
    expect(within(table).getByText('보낼 수 없음')).toBeInTheDocument();
    expect(pendingPane().queryByRole('region', { name: '보내는 내용' })).toBeNull();

    await user.click(pendingPane().getByRole('button', { name: 'SAMPLE-WO-0001 선택' }));

    await waitFor(() => {
      expect(contentValue('품목코드')).toBe('SAMPLE-ITEM-01');
    });
    expect(contentValue('송신 내용')).toBe('이대로 보냄');
    expect(contentValue('ERP W/O 번호')).toBe('SAMPLE-PD-0001');
    expect(contentValue('품목명')).toBe('견본 제품');
    expect(contentValue('양품 수량')).toBe('1,200');
    expect(contentValue('불량 수량')).toBe('3');
    expect(contentValue('입고 창고')).toBe('WH40');
    expect(contentValue('실적일')).toBe('2026-12-16');
    expect(contentPane().queryByRole('table')).toBeNull();
    expect(requests.some((url) => url.pathname === '/integration/messages/9201/send-content')).toBe(
      true,
    );
  });

  it('보낼 수 없는 건은 사유만 보이고 빈 칸은 내지 않는다', async () => {
    const { user } = renderScreen(contentRoutes);

    await user.click(await pendingPane().findByRole('button', { name: 'SAMPLE-WO-0002 선택' }));

    await waitFor(() => {
      expect(contentValue('보낼 수 없는 사유')).toBe('입고 창고를 찾지 못했습니다.');
    });
    expect(contentValue('송신 내용')).toBe('보낼 수 없음');
    expect(contentPane().queryByText('품목코드', { selector: 'dt' })).toBeNull();
    expect(contentPane().queryByText('양품 수량', { selector: 'dt' })).toBeNull();
  });

  it('자재 소모는 수불유형 · 출고 창고 · 자재 수와 자재별 수량을 보인다 — 취소 송신은 상태 옆에 적는다', async () => {
    const { user } = renderScreen(contentRoutes, '?item=OTHER_ISSUE');

    await user.click(await pendingPane().findByRole('button', { name: 'SAMPLE-WO-0003 선택' }));

    await waitFor(() => {
      expect(contentValue('수불유형')).toBe('I01');
    });
    expect(contentValue('송신 내용')).toBe('이대로 보냄 (취소 송신)');
    expect(contentValue('출고 창고')).toBe('WH21, WH22');
    expect(contentValue('자재 수')).toBe('2종');
    expect(contentValue('출고일')).toBe('2026-12-16');

    const lines = contentPane().getByRole('table', { name: '자재별 수량' });
    expect(headersOf(lines)).toEqual(['품목코드', '품목명', '규격', '수량', '단위', '출고 창고']);
    const cellsOf = (code: string) =>
      within(within(lines).getByText(code).closest('tr') as HTMLElement)
        .getAllByRole('cell')
        .map((cell) => cell.textContent);
    expect(cellsOf('SAMPLE-MAT-01')).toEqual([
      'SAMPLE-MAT-01',
      '견본 자재 1',
      '—',
      '672',
      'EA',
      'WH21',
    ]);
    expect(cellsOf('SAMPLE-MAT-02')).toEqual(['SAMPLE-MAT-02', '—', '—', '12.5', 'KG', 'WH22']);
  });

  it('보내는 내용을 다루지 않는 항목은 예전처럼 50건씩 조회하고 열을 더하지 않는다', async () => {
    const { requests } = renderScreen(contentRoutes, '?item=GOODS_RECEIPT');

    await pendingPane().findByText('SAMPLE-GR-0001');
    const list = pendingListRequests(requests).at(-1);
    expect(list?.searchParams.has('includeSendContent')).toBe(false);
    expect(list?.searchParams.get('size')).toBe('50');
    expect(headersOf(pendingPane().getByRole('table', { name: '송신 대기 목록' }))).toEqual([
      '문서 번호',
      '등록 일시',
      '송신 예정 일시',
      '재전송 횟수',
      '실패 사유',
    ]);
  });

  it('주소의 쪽 크기가 20건을 넘어도 보내는 내용은 20건까지만 조회하고, 쪽 크기 선택지도 20건까지다', async () => {
    const { requests, user } = renderScreen(contentRoutes, '?item=PRODUCTION_RESULT&size=50');

    await pendingPane().findByText('SAMPLE-WO-0001');
    expect(pendingListRequests(requests).at(-1)?.searchParams.get('size')).toBe('20');

    const nav = within(pendingPane().getByRole('navigation', { name: '쪽 이동' }));
    await user.click(nav.getByRole('combobox', { name: '페이지 크기' }));
    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map((option) => (option.textContent ?? '').replace('check', '')),
    ).toEqual(['10건', '20건']);
  });
});

describe('ErpOutboundScreen — 공장별 송신 상태', () => {
  const plantRoute: StubRoute = {
    match: (request) =>
      request.method === 'GET' &&
      new URL(request.url).pathname === '/integration/erp-plant-settings',
    respond: () =>
      jsonResponse({
        serverReceiveEnabled: true,
        serverSendEnabled: true,
        items: [
          {
            plantId: 3,
            plantCode: 'PL11',
            plantName: 'Parts Plant',
            receiveEnabled: true,
            sendEnabled: true,
            heldMessageCount: 0,
          },
          {
            plantId: 4,
            plantCode: 'PL13',
            plantName: 'OA Plant',
            receiveEnabled: true,
            sendEnabled: false,
            heldMessageCount: 1,
          },
        ],
      }),
  };
  const heldRoute: StubRoute = {
    match: (request) => {
      const url = new URL(request.url);
      return (
        url.pathname === MESSAGES_PATH &&
        url.searchParams.get('interfaceCode') === 'IF-GR-SEND' &&
        url.searchParams.get('statusCode') === 'PENDING'
      );
    },
    respond: () =>
      jsonResponse({
        items: [{ ...GR_PENDING[0], heldPlantCodes: ['PL13'] }, GR_PENDING[1]],
        page: { page: 1, size: 50, total: 2 },
      }),
  };

  it('스위치 없이 공장별 상태만 보이고, 공장 송신이 꺼져 기다리는 줄은 송신 예정 일시 대신 그 공장을 적는다', async () => {
    renderScreen([plantRoute, heldRoute, settingsRoute, messagesRoute()], '?item=GOODS_RECEIPT');

    const hub = within(screen.getByTestId('hub-actions'));
    expect(await hub.findByText('PL13 송신 OFF (대기 1건)')).toBeInTheDocument();
    expect(hub.getByText('PL11 송수신 ON')).toBeInTheDocument();
    expect(hub.queryByRole('button', { name: '공장별 송수신' })).toBeNull();

    const held = (await pendingPane().findByText('SAMPLE-GR-0001')).closest('tr');
    const other = pendingPane().getByText('SAMPLE-GR-0002').closest('tr');
    expect(within(held as HTMLElement).getByText('PL13 송신 OFF')).toBeInTheDocument();
    expect(within(other as HTMLElement).queryByText(/송신 OFF/)).toBeNull();
  });
});
