import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from '../../patterns/pop-identity';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { deferred } from '../../test/deferred';
import {
  blockedCompletion,
  completedShipment,
  completion,
  completionResult,
  requestRow,
} from './fixtures';
import { PopShipmentCompleteScreen } from './screen';

const t = messages.popShipmentComplete;
const u = messages.popUniform;

const CODE = 'SHPREQ:SR-261118-001';

interface Stub {
  lookups?: (Response | (() => Response | Promise<Response>))[];
  complete?: Response[];
  list?: Response[];
}

const errorEnvelope = (code: string, status: number): Response =>
  jsonResponse({ errors: [{ scope: 'screen', code, message: '' }] }, { status });

const renderScreen = (
  stub: Stub = {},
  workerNo: string | null = '100027',
  route = '/pop/shipment-complete',
) => {
  const requests: Request[] = [];
  const lookups = [...(stub.lookups ?? [])];
  let lastLookup: Response | (() => Response | Promise<Response>) = jsonResponse(completion());

  const stubFetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    const path = decodeURIComponent(url.pathname);
    requests.push(request.clone());

    if (path === '/logistics/shipment-requests:lookup') {
      lastLookup = lookups.shift() ?? lastLookup;
      const next = typeof lastLookup === 'function' ? lastLookup() : lastLookup.clone();
      return next;
    }
    if (request.method === 'POST' && path === '/logistics/shipment-requests/501:complete') {
      return stub.complete?.shift() ?? jsonResponse(completionResult());
    }
    if (path === '/logistics/shipment-requests') {
      return (
        stub.list?.shift() ??
        jsonResponse({ items: [requestRow()], page: { page: 1, size: 20, total: 1 } })
      );
    }
    if (path === '/mdm/partners') {
      return jsonResponse({
        items: [{ partnerId: 71, partnerCode: 'C-GANA', partnerName: '가나전자', isActive: true }],
        page: { page: 1, size: 200, total: 1 },
      });
    }

    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
  };

  const { queryClient } = renderWithProviders(
    <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo }}>
      <PopShipmentCompleteScreen />
    </PopIdentityProvider>,
    { route, fetch: stubFetch },
  );

  const pathOf = (request: Request) => decodeURIComponent(new URL(request.url).pathname);

  return {
    queryClient,
    requests,
    lookupCalls: () => requests.filter((r) => pathOf(r) === '/logistics/shipment-requests:lookup'),
    completeCalls: () => requests.filter((r) => pathOf(r).endsWith(':complete')),
    listCalls: () => requests.filter((r) => pathOf(r) === '/logistics/shipment-requests'),
  };
};

const scan = async (user: ReturnType<typeof userEvent.setup>, value: string) => {
  const field = screen.getByRole('textbox', { name: t.scan.label });
  await user.clear(field);
  await user.type(field, `${value}{Enter}`);
};

const completeButton = () => screen.getByRole('button', { name: t.bar.complete });

const typeDirect = async (user: ReturnType<typeof userEvent.setup>, value: string) => {
  await user.click(screen.getByRole('button', { name: u.scan.manual }));
  const dialog = await screen.findByRole('dialog', {
    name: u.scan.manualTitle(t.scan.manualLabel),
  });
  const field = within(dialog).getByRole('textbox', { name: t.scan.manualLabel });
  expect(field).toHaveAttribute('placeholder', u.scan.manualPlaceholder(t.scan.manualLabel));
  await user.type(field, value);
  await user.click(within(dialog).getByRole('button', { name: u.dialog.confirm }));
};

describe('PopShipmentCompleteScreen (P-04-07)', () => {
  it('처음 화면에 출하할 요청서 목록이 보이고, 고르면 스캔과 같은 확인 화면으로 간다', async () => {
    const user = userEvent.setup();
    const { listCalls, lookupCalls } = renderScreen();

    const waiting = await screen.findByRole('region', { name: t.search.waitingTitle });
    expect(new URL(listCalls()[0]?.url ?? '').searchParams.get('shippableRemainderOnly')).toBe(
      'true',
    );
    await user.click(
      await within(waiting).findByRole('button', { name: t.search.select('SR-261118-001') }),
    );

    expect(await screen.findByText(t.head.ready)).toBeInTheDocument();
    expect(new URL(lookupCalls()[0]?.url ?? '').searchParams.get('code')).toBe(CODE);
    expect(screen.queryByRole('region', { name: t.search.waitingTitle })).toBeNull();
  });

  it('주소에 요청서 번호가 오면(OQC 의 「출하로 가기」) 그 요청서를 바로 연다', async () => {
    const { lookupCalls } = renderScreen({}, '100027', '/pop/shipment-complete?no=SR-261118-001');

    expect(await screen.findByText(t.head.ready)).toBeInTheDocument();
    expect(lookupCalls()).toHaveLength(1);
    expect(new URL(lookupCalls()[0]?.url ?? '').searchParams.get('code')).toBe(
      'SHPREQ:SR-261118-001',
    );
  });

  it('US4-3·W-2 — [직접 입력]은 지시서 번호만 쳐도 연다(앞머리 SHPREQ: 를 붙여 조회) — 「직접 입력으로 조회」(W-6)', async () => {
    const user = userEvent.setup();
    const { lookupCalls } = renderScreen();

    await typeDirect(user, 'SR-261118-001');

    expect(await screen.findByText(t.head.ready)).toBeInTheDocument();
    expect(new URL(lookupCalls()[0]?.url ?? '').searchParams.get('code')).toBe(CODE);
  });

  it('US4-3·W-2 — [직접 입력]에 코드 전체를 쳐도 그대로 연다. 없는 번호면 직접 입력용 문구로 알린다', async () => {
    const user = userEvent.setup();
    const { lookupCalls } = renderScreen({
      lookups: [jsonResponse(completion()), errorEnvelope('SHIPMENT_REQUEST_NOT_FOUND', 404)],
    });

    await typeDirect(user, CODE);
    expect(await screen.findByText(t.head.ready)).toBeInTheDocument();
    expect(new URL(lookupCalls()[0]?.url ?? '').searchParams.get('code')).toBe(CODE);

    await typeDirect(user, 'SR-261118-099');
    expect(await screen.findByText(t.scan.directNotFound('SR-261118-099'))).toBeInTheDocument();
  });

  it('US4-5·Q9 — 지시서 코드를 스캔하면 확인 화면에 고객·납품처·수주, 라인 목표/피킹/초과/LOT 수, LOT 판정·코드, 창고가 보인다', async () => {
    const user = userEvent.setup();
    const { lookupCalls } = renderScreen();

    await scan(user, CODE);

    expect(await screen.findByText(t.head.ready)).toBeInTheDocument();
    expect(new URL(lookupCalls()[0]?.url ?? '').searchParams.get('code')).toBe(CODE);
    expect(screen.getByText('SR-261118-001')).toBeInTheDocument();
    expect(screen.getByText('가나전자 (C-GANA)')).toBeInTheDocument();
    expect(screen.getByText('가나전자 2공장 (C-GANA2)')).toBeInTheDocument();
    expect(screen.getByText('SO-T1')).toBeInTheDocument();

    const lines = screen.getByRole('table', { name: t.lines.caption });
    const line1 = within(lines).getAllByRole('row')[1] as HTMLElement;
    expect(within(line1).getByText('FG-A100')).toBeInTheDocument();
    expect(within(line1).getByText('센서 모듈 A')).toBeInTheDocument();
    expect(within(line1).getByText('100 EA')).toBeInTheDocument();
    expect(within(line1).getByText('110 EA')).toBeInTheDocument();
    expect(within(line1).getByText('+10 EA')).toBeInTheDocument();
    expect(within(line1).getByText('3')).toBeInTheDocument();

    const lots = screen.getByRole('table', { name: t.lots.caption });
    const lot1 = within(lots).getByText('P2611-0001').closest('tr') as HTMLElement;
    expect(within(lot1).getByText(t.lots.oqc.ACCEPTED)).toBeInTheDocument();
    expect(within(lot1).getByText('GN-PLT-0007')).toBeInTheDocument();
    const lot4 = within(lots).getByText('P2611-0101').closest('tr') as HTMLElement;
    expect(within(lot4).getByText(t.lots.oqc.NOT_REQUIRED)).toBeInTheDocument();

    expect(screen.getByText('완제품 창고 A (WH-FG-A)')).toHaveClass('psc-wh-chip');
    expect(screen.getByText('완제품 창고 B (WH-FG-B)')).toHaveClass('psc-wh-chip');
    const band = screen.getByRole('group', { name: t.head.band });
    expect(within(band).queryByText('LOT 수')).toBeNull();
    expect(within(band).queryByText('수량')).toBeNull();
    expect(screen.queryByRole('region', { name: t.warehouses.heading })).toBeNull();
    const line2 = within(lines).getAllByRole('row')[2] as HTMLElement;
    expect(within(line2).getByRole('img', { name: t.lines.matched })).toBeInTheDocument();
    expect(within(line1).queryByRole('img', { name: t.lines.matched })).toBeNull();
    expect(within(line2).getByText('0 EA')).toHaveClass('psc-zero');
    expect(within(lots).queryByText(/완제품 창고/u)).toBeNull();
    const lot3 = within(lots).getByText('P2611-0004').closest('tr') as HTMLElement;
    expect(within(lot3).getByText(t.lots.none)).toBeInTheDocument();

    expect(completeButton()).toBeEnabled();
  });

  it('앞 요청서를 조회하는 사이 스캔한 요청서도 조회하고 마지막 요청서를 연다', async () => {
    const user = userEvent.setup();
    const first = deferred<Response>();
    const { lookupCalls } = renderScreen({
      lookups: [() => first.promise, jsonResponse(completion())],
    });

    await user.type(
      screen.getByRole('textbox', { name: t.scan.label }),
      `SHPREQ:SR-FIRST{Enter}${CODE}{Enter}`,
    );
    await waitFor(() => {
      expect(completeButton()).toBeEnabled();
    });
    first.resolve(jsonResponse(completion({ shipmentRequestNo: 'SR-FIRST' })));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(lookupCalls().map((call) => new URL(call.url).searchParams.get('code'))).toEqual([
      'SHPREQ:SR-FIRST',
      CODE,
    ]);
    expect(screen.queryByText('SR-FIRST')).not.toBeInTheDocument();
  });

  it('US1-3·SC-002·Q9 — [출하 완료] 한 번으로 완료를 보내고(확인 창 없음) 결과가 다음 스캔까지 남는다', async () => {
    const user = userEvent.setup();
    const { completeCalls } = renderScreen();

    await scan(user, CODE);
    await user.click(await screen.findByRole('button', { name: t.bar.complete }));

    expect(await screen.findByText(t.result.title)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    const [call] = completeCalls();
    expect(completeCalls()).toHaveLength(1);
    expect(call?.headers.get('X-Worker-No')).toBe('100027');
    expect(call?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(call?.headers.get('If-Match')).toBe('"3"');
    const body = (await call?.json()) as { businessDate: string; occurredAt: string };
    expect(body.businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(Number.isNaN(Date.parse(body.occurredAt))).toBe(false);

    expect(screen.getByText(completedShipment.shipmentNo)).toBeInTheDocument();
    expect(completeButton()).toBeDisabled();

    await scan(user, 'SHPREQ:SR-261118-002');
    await waitFor(() => expect(screen.queryByText(t.result.title)).toBeNull());
    expect(await screen.findByText(t.head.ready)).toBeInTheDocument();
  });

  it('머리줄 [새로고침](전체 무효화)이 연 지시서를 같은 코드로 다시 읽어 그 자리에서 바꾼다 — 화면·검색 창은 닫히지 않는다', async () => {
    const user = userEvent.setup();
    const { queryClient, lookupCalls, listCalls } = renderScreen({
      lookups: [jsonResponse(blockedCompletion()), jsonResponse(completion())],
    });

    await scan(user, CODE);
    expect(await screen.findByText(t.head.blocked)).toBeInTheDocument();
    expect(completeButton()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: t.scan.search }));
    const dialog = await screen.findByRole('dialog', { name: t.search.title });
    await waitFor(() => expect(listCalls()).toHaveLength(2));

    await queryClient.invalidateQueries();

    expect(await screen.findByText(t.head.ready)).toBeInTheDocument();
    expect(lookupCalls()).toHaveLength(2);
    expect(new URL(lookupCalls()[1]?.url ?? '').searchParams.get('code')).toBe(CODE);
    await waitFor(() => expect(listCalls()).toHaveLength(3));
    expect(dialog).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: t.search.close }));
    expect(completeButton()).toBeEnabled();
  });

  it('서버가 응답하지 못해 완료하지 못하면 확인 화면에 남고 같은 멱등 키로 다시 누른다', async () => {
    const user = userEvent.setup();
    const { completeCalls } = renderScreen({
      complete: [jsonResponse({ message: 'down' }, { status: 503 })],
    });

    await scan(user, CODE);
    await user.click(await screen.findByRole('button', { name: t.bar.complete }));
    expect(
      await screen.findByText(t.failure.withMessage(t.failure.other, 'down')),
    ).toBeInTheDocument();

    await user.click(completeButton());
    expect(await screen.findByText(t.result.title)).toBeInTheDocument();
    const [first, second] = completeCalls();
    expect(second?.headers.get('Idempotency-Key')).toBe(first?.headers.get('Idempotency-Key'));
    expect(await second?.text()).toBe(await first?.text());
  });

  it('US4-4·Q10 — 지시서 검색은 「출하 가능만 표시」가 켠 채 열리고, 검색해 고른 지시서는 스캔과 같은 확인 화면으로 간다', async () => {
    const user = userEvent.setup();
    const { listCalls, lookupCalls } = renderScreen();

    await user.click(screen.getByRole('button', { name: t.scan.search }));
    const dialog = await screen.findByRole('dialog', { name: t.search.title });

    expect(within(dialog).getByRole('checkbox', { name: t.search.readyOnly })).toBeChecked();
    await waitFor(() => expect(listCalls()).toHaveLength(2));
    const firstQuery = new URL(listCalls()[1]?.url ?? '').searchParams;
    expect(firstQuery.get('completionReadyOnly')).toBe('true');
    expect(firstQuery.get('shipDateFrom')).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(
      await within(dialog).findByRole('button', { name: t.search.select('SR-261118-001') }),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('searchbox', { name: t.search.queryLabel }));
    const keyboard = await screen.findByRole('dialog', {
      name: u.scan.manualTitle(t.search.queryLabel),
    });
    const queryField = within(keyboard).getByRole('textbox', { name: t.search.queryLabel });
    expect(queryField).toHaveAttribute(
      'placeholder',
      u.scan.manualPlaceholder(t.search.queryHeading),
    );
    await user.type(queryField, '가나');
    await user.click(within(keyboard).getByRole('button', { name: u.scan.search }));
    await waitFor(() => expect(listCalls()).toHaveLength(3));
    expect(new URL(listCalls()[2]?.url ?? '').searchParams.get('q')).toBe('가나');

    const row = await within(dialog).findByRole('button', {
      name: t.search.select('SR-261118-001'),
    });
    expect(within(row).getByText(t.search.ready)).toBeInTheDocument();
    expect(within(row).getByText('가나전자(행)')).toBeInTheDocument();
    expect(within(row).getByText(t.search.summaryValue(2, 4))).toBeInTheDocument();
    expect(within(row).getByText(t.search.qtyValue('160 EA', '150 EA'))).toBeInTheDocument();
    expect(within(row).getByText(t.search.itemsValue('센서 모듈 A', 1))).toBeInTheDocument();
    expect(within(row).getByText('FG-A100')).toBeInTheDocument();
    await user.click(row);

    expect(await screen.findByText(t.head.ready)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: t.search.title })).toBeNull();
    expect(new URL(lookupCalls()[0]?.url ?? '').searchParams.get('code')).toBe(CODE);
  });

  it('US4-6 — 검색에서 출하 불가 지시서는 사유 요약을 보이고, 빈 목록은 필터 해제 안내를 준다(필터는 체크 칸 하나)', async () => {
    const user = userEvent.setup();
    const { listCalls } = renderScreen({
      list: [
        jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } }),
        jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } }),
        jsonResponse({
          items: [
            requestRow({
              completionBlockers: [
                { code: 'NOT_INSPECTED', lotNo: 'P2611-0002' },
                { code: 'PICKING_SHORT', lineNo: 2 },
              ],
              blockerSummary: { NOT_INSPECTED: 1, PICKING_SHORT: 1 },
            }),
          ],
          page: { page: 1, size: 20, total: 1 },
        }),
      ],
    });

    await user.click(screen.getByRole('button', { name: t.scan.search }));
    const dialog = await screen.findByRole('dialog', { name: t.search.title });

    expect(await within(dialog).findByText(t.search.empty)).toBeInTheDocument();
    expect(within(dialog).getByText(t.search.emptyHintFiltered)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('checkbox', { name: t.search.readyOnly }));

    await waitFor(() => expect(listCalls()).toHaveLength(3));
    const query = new URL(listCalls()[2]?.url ?? '').searchParams;
    expect(query.get('completionReadyOnly')).toBeNull();
    expect(query.get('shippableRemainderOnly')).toBe('true');
    expect(await within(dialog).findByText(t.search.blocked)).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        `${t.search.blockerCount.PICKING_SHORT(1)}, ${t.search.blockerCount.NOT_INSPECTED(1)}`,
      ),
    ).toBeInTheDocument();
  });
});
