import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { rememberPopViewMode } from '../../patterns/pop-view-mode';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { deferred } from '../../test/deferred';
import { calendarWeek } from '../pop-work-history/period';
import type { ProductLotSplit, SplitLookup, SplitResult } from './queries';
import { ProductLotSplitScreen } from './screen';

const t = messages.productLotSplit;
const WORKER = '900028';
const LOT_NO = 'SYN-PL-261118-0412';

afterEach(() => {
  vi.useRealTimers();
  delete window.pop;
  window.localStorage.removeItem('omf-mes.pop.view-mode');
});

const lookupOf = (overrides: Partial<SplitLookup> = {}): SplitLookup => ({
  lot: {
    lotId: 123,
    lotNo: LOT_NO,
    itemCode: 'SYN-ITEM-01',
    itemName: '합성 보호 케이스',
    uomCode: 'EA',
    statusCode: 'NORMAL',
    workOrderNo: 'WO-SYN-0012',
    labelQty: 100,
  },
  blocked: null,
  locations: [
    {
      locationId: 45,
      locationCode: 'FG-A-01',
      warehouseCode: 'FG',
      onHandQty: 100,
      selectable: true,
      blocked: null,
      systemRoleCode: null,
    },
  ],
  ...overrides,
});

const RESULT: SplitResult = {
  productLotSplitId: 9,
  parentLot: { lotId: 123, lotNo: LOT_NO, qty: 70, documentIssueLogId: 501, issueSeq: 2 },
  childLot: { lotId: 777, lotNo: `${LOT_NO}-S1`, qty: 30, documentIssueLogId: 502, issueSeq: 1 },
  location: { locationId: 45, locationCode: 'FG-A-01', warehouseCode: 'FG' },
  splitAt: '2026-11-20T02:12:00Z',
};

const splitRow = (overrides: Partial<ProductLotSplit> = {}): ProductLotSplit => ({
  productLotSplitId: 3,
  status: 'UNCONFIRMED',
  parentLot: { lotId: 301, lotNo: 'SYN-PL-261116-0107', qty: 150 },
  childLot: { lotId: 302, lotNo: 'SYN-PL-261116-0107-S2', qty: 50 },
  item: { itemId: 1, itemCode: 'SYN-ITEM-01', itemName: '합성 보호 케이스', uomCode: 'EA' },
  location: { locationId: 46, locationCode: 'FG-A-04' },
  splitAt: '2026-11-19T09:05:00Z',
  splitWorkerNo: WORKER,
  confirmedAt: null,
  confirmedWorkerNo: null,
  lastPrint: { parent: 'PRINTED', child: 'FAILED' },
  ...overrides,
});

interface Sent {
  method: string;
  path: string;
  search: URLSearchParams;
  headers: Headers;
  body: unknown;
}

interface Options {
  lookup?: SplitLookup | ((lotNo: string) => Response | Promise<Response>);
  queue?: ProductLotSplit[] | (() => ProductLotSplit[]);
  split?: () => Response;
  reasons?: { code: string; codeName: string }[];
}

const REASONS = [
  { code: 'PRINT_FAILURE', codeName: '인쇄 실패' },
  { code: 'DAMAGED', codeName: '라벨 손상' },
  { code: 'LOST', codeName: '분실' },
  { code: 'LOT_SPLIT', codeName: 'LOT 분리' },
];

const render = (options: Options = {}) => {
  const sent: Sent[] = [];
  const record = async (request: Request): Promise<void> => {
    const url = new URL(request.url);
    const text = request.method === 'GET' ? '' : await request.clone().text();
    sent.push({
      method: request.method,
      path: url.pathname,
      search: url.searchParams,
      headers: request.headers,
      body: text === '' ? null : (JSON.parse(text) as unknown),
    });
  };
  const queueOf = (): ProductLotSplit[] =>
    typeof options.queue === 'function' ? options.queue() : (options.queue ?? []);
  const pathIs = (path: string) => (request: Request) => new URL(request.url).pathname === path;
  let reissueSeq = 0;

  const fetch = createStubFetch([
    {
      match: pathIs('/logistics/product-lot-splits:lookup'),
      respond: async (request) => {
        await record(request);
        const lotNo = new URL(request.url).searchParams.get('lotNo') ?? '';
        if (typeof options.lookup === 'function') return options.lookup(lotNo);
        return jsonResponse(options.lookup ?? lookupOf());
      },
    },
    {
      match: (request) =>
        pathIs('/logistics/product-lot-splits')(request) && request.method === 'GET',
      respond: async (request) => {
        await record(request);
        const search = new URL(request.url).searchParams;
        const page = Number(search.get('page'));
        const size = Number(search.get('size'));
        const all = queueOf();
        return jsonResponse({
          items: all.slice((page - 1) * size, page * size),
          page: { page, size, total: all.length },
          unconfirmedCount: all.length,
        });
      },
    },
    {
      match: (request) =>
        pathIs('/logistics/product-lot-splits')(request) && request.method === 'POST',
      respond: async (request) => {
        await record(request);
        return options.split?.() ?? jsonResponse(RESULT);
      },
    },
    {
      match: (request) => pathIs('/app/document-issues')(request) && request.method === 'POST',
      respond: async (request) => {
        await record(request);
        reissueSeq += 1;
        const body = (await request.json()) as { targets: { targetId: number }[] };
        return jsonResponse(
          {
            items: body.targets.map((target, index) => ({
              documentIssueLogId: 900 + reissueSeq * 10 + index,
              documentTypeCode: 'PRODUCTION_LOT_LABEL',
              target: { targetTypeCode: 'LOT', targetId: target.targetId, displayName: 'LOT' },
              issueSeq: 3,
              issuedBy: 1,
              issuedByName: '합성',
              issuedAt: '2026-11-20T03:00:00Z',
              printOutcome: 'PENDING',
            })),
            issuedCount: body.targets.length,
          },
          { status: 201 },
        );
      },
    },
    {
      match: (request) => /:report-print$/u.test(new URL(request.url).pathname),
      respond: async (request) => {
        await record(request);
        return jsonResponse({});
      },
    },
    {
      match: pathIs('/app/printers'),
      respond: () =>
        jsonResponse({
          items: [
            {
              printerName: 'syn-label-printer',
              displayName: '합성 라벨 프린터',
              status: 'READY',
              statusMessage: '대기 중',
              isDefault: true,
            },
          ],
        }),
    },
    {
      match: pathIs('/mdm/code-values'),
      respond: () =>
        jsonResponse({
          items: (options.reasons ?? REASONS).map((reason, index) => ({
            codeValueId: index + 1,
            codeGroupId: 9,
            code: reason.code,
            codeName: reason.codeName,
            displayOrder: index + 1,
            isActive: true,
          })),
          page: { page: 1, size: 50, total: (options.reasons ?? REASONS).length },
        }),
    },
  ]);
  const identity: PopIdentity = {
    terminalId: 7,
    processes: null,
    equipment: null,
    workerNo: WORKER,
    plantId: 7701,
  };

  renderWithProviders(
    <PopIdentityProvider value={identity}>
      <ProductLotSplitScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch },
  );

  return { sent };
};

const shellPrints = (failAt: number | null = null) => {
  const saved: string[] = [];
  window.pop = {
    rendition: {
      save: (_bytes: Uint8Array, label: string) => {
        saved.push(label);
        return failAt !== null && saved.length === failAt
          ? Promise.reject(new Error('용지 없음'))
          : Promise.resolve('/tmp/x.tspl');
      },
    },
  } as unknown as typeof window.pop;
  return saved;
};

const scan = async (user: ReturnType<typeof userEvent.setup>, lotNo = LOT_NO) => {
  const field = screen.getByRole('textbox', { name: t.work.scanLabel });
  await user.type(field, `${lotNo}{Enter}`);
};

const keypad = async (user: ReturnType<typeof userEvent.setup>, digits: string) => {
  for (const digit of digits) {
    await user.click(screen.getByRole('button', { name: digit }));
  }
};

const splitButton = () => screen.getByRole('button', { name: /라벨 2장 인쇄$/u });

describe('P-04-08 생산 LOT 분리', () => {
  it('Q24 · US1-1 · Q1 스캔 → 위치 하나 자동 선택 → 키패드 30 → 「원래 70 / 새 30」 → 분리 → 두 장 미리보기 → 인쇄 → 보고', async () => {
    const user = userEvent.setup();
    const saved = shellPrints();
    const { sent } = render();

    await scan(user);
    await screen.findByText(LOT_NO);
    expect(sent.find((each) => each.path.endsWith(':lookup'))?.search.get('lotNo')).toBe(LOT_NO);
    expect(screen.getByRole('radio', { name: /FG-A-01/u }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(splitButton()).toHaveProperty('disabled', true);

    await keypad(user, '30');
    const preview = screen.getByRole('group', { name: t.preview.label });
    expect(within(preview).getByText('70 EA')).toBeTruthy();
    expect(within(preview).getByText('30 EA')).toBeTruthy();

    await user.click(splitButton());
    const dialog = await screen.findByRole('dialog', { name: t.dialog.splitTitle });
    const post = sent.find(
      (each) => each.method === 'POST' && each.path === '/logistics/product-lot-splits',
    );
    expect(post?.body).toMatchObject({ lotId: 123, locationId: 45, qty: 30 });
    expect((post?.body as { businessDate: string }).businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(post?.headers.get('X-Worker-No')).toBe(WORKER);
    expect(post?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(within(dialog).getByText(t.dialog.parentCaption(2))).toBeTruthy();
    expect(within(dialog).getByText(t.dialog.childCaption(1))).toBeTruthy();
    expect(within(dialog).getByText('70 EA')).toBeTruthy();
    expect(within(dialog).getByText('30 EA')).toBeTruthy();
    expect(within(dialog).queryByText(/WO-SYN-0012/u)).toBeNull();

    await user.click(within(dialog).getByRole('button', { name: t.dialog.print }));
    await screen.findByText(t.result.printedTitle);
    expect(saved).toEqual([LOT_NO, `${LOT_NO}-S1`]);
    const reports = sent.filter((each) => each.path.endsWith(':report-print'));
    expect(reports.map((each) => each.path)).toEqual([
      '/app/document-issues/501:report-print',
      '/app/document-issues/502:report-print',
    ]);
    expect(
      reports.every((each) => (each.body as { outcome: string }).outcome === 'SUCCEEDED'),
    ).toBe(true);
  });

  it('F1 조회가 끝나면 스캔 칸이 비고 다시 포커스를 잡아, 막힌 LOT 다음 스캔이 이어 붙지 않는다', async () => {
    const user = userEvent.setup();
    const { sent } = render({
      lookup: (lotNo) =>
        jsonResponse(
          lotNo === 'SYN-BLOCKED'
            ? lookupOf({ blocked: { code: 'INVALID_STATE', detail: 'HOLD' } })
            : lookupOf(),
        ),
    });
    const field = screen.getByRole('textbox', { name: t.work.scanLabel });

    await user.type(field, 'SYN-BLOCKED{Enter}');
    await screen.findByText(t.blocked.INVALID_STATE.title('보류'));
    await waitFor(() => {
      expect(document.activeElement).toBe(field);
    });
    expect((field as HTMLInputElement).value).toBe('');

    await user.keyboard(`${LOT_NO}{Enter}`);
    await waitFor(() => {
      expect(
        sent
          .filter((each) => each.path.endsWith(':lookup'))
          .map((each) => each.search.get('lotNo')),
      ).toEqual(['SYN-BLOCKED', LOT_NO]);
    });
  });

  it.each(['pop', 'pc'] as const)(
    '%s 모드에서 앞 LOT 을 조회하는 사이 스캔한 LOT 도 조회하고 마지막 LOT 을 연다',
    async (mode) => {
      rememberPopViewMode(mode);
      const user = userEvent.setup();
      const first = deferred<Response>();
      const { sent } = render({
        lookup: (lotNo) => (lotNo === 'SYN-FIRST' ? first.promise : jsonResponse(lookupOf())),
      });
      const field = screen.getByRole('textbox', {
        name: mode === 'pc' ? t.pc.lotNo : t.work.scanLabel,
      });

      await user.type(field, `SYN-FIRST{Enter}${LOT_NO}{Enter}`);
      await waitFor(() => {
        expect(
          sent
            .filter((each) => each.path.endsWith(':lookup'))
            .map((each) => each.search.get('lotNo')),
        ).toEqual(['SYN-FIRST', LOT_NO]);
      });
      expect((await screen.findAllByText(LOT_NO)).length).toBeGreaterThan(0);

      first.resolve(jsonResponse(lookupOf({ lot: { ...lookupOf().lot, lotNo: 'SYN-FIRST' } })));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(screen.queryByText('SYN-FIRST')).not.toBeInTheDocument();
    },
  );

  it('US1-3 분리 직후 인쇄는 사유를 묻지 않는다 — 다시 발행 요청이 없다', async () => {
    const user = userEvent.setup();
    shellPrints();
    const { sent } = render();

    await scan(user);
    await screen.findByText(LOT_NO);
    await keypad(user, '30');
    await user.click(splitButton());
    const dialog = await screen.findByRole('dialog', { name: t.dialog.splitTitle });
    expect(within(dialog).queryByRole('radiogroup')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: t.dialog.print }));
    await screen.findByText(t.result.printedTitle);
    expect(sent.some((each) => each.path === '/app/document-issues')).toBe(false);
  });

  describe('T026 막힌 이유 — 스캔 조회의 blocked', () => {
    const cases: [string, string | null, string][] = [
      ['SEMI_FINISHED_LOT', null, t.blocked.SEMI_FINISHED_LOT.title],
      ['NOT_PRODUCTION_LOT', null, t.blocked.NOT_PRODUCTION_LOT.title],
      ['SPLIT_SERIAL_LOT', null, t.blocked.SPLIT_SERIAL_LOT.title],
      ['INVALID_STATE', 'HOLD', t.blocked.INVALID_STATE.title('보류')],
      ['LOT_SPLIT_UNCONFIRMED', '2026-11-20T02:12:00Z', t.blocked.LOT_SPLIT_UNCONFIRMED.title],
      ['LOT_ALREADY_RESERVED', 'SR-2611-0042', t.blocked.LOT_ALREADY_RESERVED.title],
    ];

    it('US2-1 · Q8 예약된 LOT 은 지시서 번호를 문구에 넣는다', async () => {
      const user = userEvent.setup();
      render({
        lookup: lookupOf({ blocked: { code: 'LOT_ALREADY_RESERVED', detail: 'SR-2611-0042' } }),
      });

      await scan(user);
      expect(
        await screen.findByText(t.blocked.LOT_ALREADY_RESERVED.body('SR-2611-0042'), {
          exact: false,
        }),
      ).toBeTruthy();
    });
  });

  it('US2-1 · Q8 분리 409 가 실은 값(지시서 번호 · 분리 시각 · 상태)을 조회 때와 같은 문구로 보인다', async () => {
    const user = userEvent.setup();
    let answer: { code: string; detail: string | null } = {
      code: 'LOT_ALREADY_RESERVED',
      detail: 'SR-2611-0042',
    };
    render({
      split: () =>
        jsonResponse({ ...answer, message: '거절', conflictCause: 'user' }, { status: 409 }),
    });

    await scan(user);
    await screen.findByText(LOT_NO);
    await keypad(user, '30');
    await user.click(splitButton());
    expect(
      await screen.findByText(t.blocked.LOT_ALREADY_RESERVED.body('SR-2611-0042'), {
        exact: false,
      }),
    ).toBeTruthy();

    answer = { code: 'INVALID_STATE', detail: 'HOLD' };
    await scan(user);
    await screen.findByText(LOT_NO);
    await keypad(user, '30');
    await user.click(splitButton());
    expect(await screen.findByText(t.blocked.INVALID_STATE.title('보류'))).toBeTruthy();

    answer = { code: 'LOT_SPLIT_UNCONFIRMED', detail: '2026-11-20T02:12:00Z' };
    await scan(user);
    await screen.findByText(LOT_NO);
    await keypad(user, '30');
    await user.click(splitButton());
    expect(
      await screen.findByText(t.blocked.LOT_SPLIT_UNCONFIRMED.body('11-20 09:12'), {
        exact: false,
      }),
    ).toBeTruthy();
  });

  it('US2-7 · Q13 확인 전 LOT 은 「분리 확인을 먼저 하세요」와 나눈 시각을 보인다', async () => {
    const user = userEvent.setup();
    render({
      lookup: lookupOf({
        blocked: { code: 'LOT_SPLIT_UNCONFIRMED', detail: '2026-11-20T02:12:00Z' },
      }),
    });

    await scan(user);
    expect(await screen.findByText(t.blocked.LOT_SPLIT_UNCONFIRMED.title)).toBeTruthy();
    expect(
      screen.getByText(t.blocked.LOT_SPLIT_UNCONFIRMED.body('11-20 09:12'), { exact: false }),
    ).toBeTruthy();
    expect(
      within(screen.getByRole('group', { name: t.lot.label })).getByText(t.lot.queued),
    ).toBeTruthy();
  });

  it('Q7 인쇄 한 장(새 LOT) 실패 → 결과 띠 「1장을 인쇄하지 못했습니다」, 목록 칩 「인쇄 실패」', async () => {
    const user = userEvent.setup();
    shellPrints(2);
    let printedOnce = false;
    const { sent } = render({
      queue: () =>
        printedOnce
          ? [
              splitRow({
                productLotSplitId: 9,
                parentLot: { lotId: 123, lotNo: LOT_NO, qty: 70 },
                childLot: { lotId: 777, lotNo: `${LOT_NO}-S1`, qty: 30 },
                lastPrint: { parent: 'PRINTED', child: 'FAILED' },
              }),
            ]
          : [],
    });

    await scan(user);
    await screen.findByText(LOT_NO);
    await keypad(user, '30');
    await user.click(splitButton());
    const dialog = await screen.findByRole('dialog', { name: t.dialog.splitTitle });
    printedOnce = true;
    await user.click(within(dialog).getByRole('button', { name: t.dialog.print }));

    expect(await screen.findByText(t.result.failedTitle(1, t.result.whichChild))).toBeTruthy();
    const reports = sent.filter((each) => each.path.endsWith(':report-print'));
    expect((reports[1]?.body as { outcome: string }).outcome).toBe('FAILED');
    expect(await screen.findByText(t.queue.failedLabel(t.result.whichChild))).toBeTruthy();
    expect(screen.getByText(t.queue.newTag)).toBeTruthy();
  });

  it('US1-7 · Q7 확인 대기 줄을 고르면 사유(「LOT 분리」 없음)를 받고 두 장을 다시 출력한다', async () => {
    const user = userEvent.setup();
    const saved = shellPrints();
    const row = splitRow();
    const { sent } = render({
      queue: [row],
      lookup: (lotNo) =>
        jsonResponse(
          lookupOf({
            lot: { ...lookupOf().lot, lotNo, workOrderNo: 'WO-SYN-0099' },
            blocked: { code: 'LOT_SPLIT_UNCONFIRMED', detail: row.splitAt },
          }),
        ),
    });

    await user.click(
      await screen.findByRole('radio', { name: t.queue.choose(row.parentLot.lotNo) }),
    );
    await user.click(screen.getByRole('button', { name: t.bar.reprint }));
    const dialog = await screen.findByRole('dialog', { name: t.dialog.reprintTitle });
    await within(dialog).findByRole('radio', { name: '인쇄 실패' });
    expect(within(dialog).queryByRole('radio', { name: 'LOT 분리' })).toBeNull();
    expect(within(dialog).getByRole('button', { name: t.dialog.print })).toHaveProperty(
      'disabled',
      true,
    );

    await user.click(within(dialog).getByRole('radio', { name: '라벨 손상' }));
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: t.dialog.print })).toHaveProperty(
        'disabled',
        false,
      );
    });
    await user.click(within(dialog).getByRole('button', { name: t.dialog.print }));

    expect(await screen.findByText(t.result.reprinted)).toBeTruthy();
    const issue = sent.find((each) => each.path === '/app/document-issues');
    expect(issue?.body).toEqual({
      documentTypeCode: 'PRODUCTION_LOT_LABEL',
      targets: [
        { targetTypeCode: 'LOT', targetId: 301 },
        { targetTypeCode: 'LOT', targetId: 302 },
      ],
      reissueReasonCode: 'DAMAGED',
      printerName: 'syn-label-printer',
    });
    expect(saved).toEqual([row.parentLot.lotNo, row.childLot.lotNo]);
  });
});

describe('P-04-08 생산 LOT 분리 — 다시 보내기', () => {
  const START = Date.parse('2026-12-31T01:00:00Z');
  const hoursLater = (hours: number): void => {
    vi.setSystemTime(START + hours * 3_600_000);
  };
  const lost = (): never => {
    throw new TypeError('Failed to fetch');
  };
  const broken = () => jsonResponse({ message: 'x' }, { status: 503 });
  const refused = () => jsonResponse({ message: 'x' }, { status: 400 });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    hoursLater(0);
  });

  const start = async (replies: (() => Response)[]) => {
    const user = userEvent.setup();
    const { sent } = render({ split: () => replies.shift()?.() ?? jsonResponse(RESULT) });
    const posts = () =>
      sent
        .filter((each) => each.method === 'POST' && each.path.endsWith('/product-lot-splits'))
        .map((each) => ({
          key: each.headers.get('Idempotency-Key'),
          body: each.body as { businessDate: string; occurredAt: string; qty: number },
        }));
    const open = async () => {
      await scan(user);
      await screen.findByText(LOT_NO);
      await keypad(user, '3');
    };
    const split = async (hours: number) => {
      hoursLater(hours);
      const count = posts().length + 1;
      await waitFor(() => expect(splitButton()).toBeEnabled());
      await user.click(splitButton());
      await waitFor(() => expect(posts()).toHaveLength(count));
    };
    await open();
    return { user, posts, open, split };
  };

  it('결과를 모르면 처음 보낸 키와 본문으로, 거절된 뒤에는 새 키와 새 시각으로 보낸다', async () => {
    const { posts, split } = await start([lost, broken, refused]);

    await split(0);
    await split(10);
    await split(20);
    await split(30);

    const [first, second, third, afterRefusal] = posts();
    expect(second).toEqual(first);
    expect(third).toEqual(first);
    expect(afterRefusal?.key).not.toBe(first?.key);
    expect(afterRefusal?.body.occurredAt).toBe(new Date(START + 30 * 3_600_000).toISOString());
    expect(afterRefusal?.body.businessDate).not.toBe(first?.body.businessDate);
  });

  it('결과를 모르는 채 수량을 바꾸거나 다시 스캔하면 새 키와 새 시각으로 보낸다', async () => {
    const { user, posts, open, split } = await start([broken, broken]);

    await split(0);
    await waitFor(() => expect(splitButton()).toBeEnabled());
    await keypad(user, '5');
    await split(10);
    await waitFor(() => expect(splitButton()).toBeEnabled());
    await open();
    await split(20);

    const [first, changed, rescanned] = posts();
    expect(changed?.body.qty).not.toBe(first?.body.qty);
    expect(new Set([first?.key, changed?.key, rescanned?.key]).size).toBe(3);
    expect(rescanned?.body.occurredAt).toBe(new Date(START + 20 * 3_600_000).toISOString());
  });
});

describe('P-04-08 생산 LOT 분리 PC 모드', () => {
  beforeEach(() => {
    rememberPopViewMode('pc');
  });

  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it('LOT 번호와 수량을 키보드로 넣고 F9 로 분리한다. 수량이 없으면 보내지 않는다', async () => {
    const user = userEvent.setup();
    shellPrints();
    const { sent } = render();
    const posts = () =>
      sent.filter((each) => each.method === 'POST' && each.path.endsWith('/product-lot-splits'));

    await user.type(screen.getByRole('textbox', { name: t.pc.lotNo }), `${LOT_NO}{Enter}`);
    const qty = screen.getByRole('textbox', { name: t.pc.childQty });
    await waitFor(() => {
      expect(document.activeElement).toBe(qty);
    });
    await user.keyboard('{F9}');
    expect(posts()).toHaveLength(0);

    await user.keyboard('30{F9}');
    await screen.findByRole('dialog', { name: t.dialog.splitTitle });
    expect(posts().map((each) => each.body)).toEqual([
      expect.objectContaining({ lotId: 123, locationId: 45, qty: 30 }),
    ]);
  });

  it('분리 목록은 100건씩 받고, 쪽을 넘기면 고른 줄을 푼다', async () => {
    const user = userEvent.setup();
    const nav = messages.screenPatterns.pageNav;
    const { sent } = render({
      queue: Array.from({ length: 201 }, (_each, index) =>
        splitRow({
          productLotSplitId: index + 1,
          childLot: { lotId: 1000 + index, lotNo: `SYN-CHILD-${String(index + 1)}`, qty: 50 },
        }),
      ),
    });
    const listCalls = () =>
      sent
        .filter((each) => each.method === 'GET' && each.path.endsWith('/product-lot-splits'))
        .map((each) => [each.search.get('page'), each.search.get('size')]);

    await user.click(await screen.findByText('SYN-CHILD-1'));
    expect(screen.getByRole('button', { name: t.pc.reprint })).toBeEnabled();
    expect(screen.getByText(t.pc.rows(201))).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: nav.last }));
    expect(await screen.findByText('SYN-CHILD-201')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '201' })).toBeInTheDocument();
    expect(listCalls()).toEqual([
      ['1', '100'],
      ['3', '100'],
    ]);

    await user.click(screen.getByRole('button', { name: nav.first }));
    expect(await screen.findByText('SYN-CHILD-1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.pc.reprint })).toBeDisabled();
  });

  it('분리일 기간을 고르면 그 기간을 서버에 묻고 첫 쪽부터 다시 받는다', async () => {
    const user = userEvent.setup();
    const nav = messages.screenPatterns.pageNav;
    const { sent } = render({
      queue: Array.from({ length: 201 }, (_each, index) =>
        splitRow({
          productLotSplitId: index + 1,
          splitAt: '2020-01-01T00:00:00Z',
          childLot: { lotId: 1000 + index, lotNo: `SYN-CHILD-${String(index + 1)}`, qty: 50 },
        }),
      ),
    });
    const lastCall = () =>
      Object.fromEntries(
        sent.filter((each) => each.path.endsWith('/product-lot-splits')).at(-1)?.search ?? [],
      );

    await screen.findByText('SYN-CHILD-1');
    expect(lastCall()).toEqual({ status: 'UNCONFIRMED', page: '1', size: '100' });
    await user.click(screen.getByRole('button', { name: nav.last }));
    await screen.findByText('SYN-CHILD-201');

    await user.click(
      screen.getByRole('button', { name: messages.popWorkHistory.period.units.week }),
    );
    const { from, to } = calendarWeek();
    await waitFor(() => {
      expect(lastCall()).toEqual({
        status: 'UNCONFIRMED',
        splitDateFrom: from,
        splitDateTo: to,
        page: '1',
        size: '100',
      });
    });
    expect(await screen.findByText('SYN-CHILD-1')).toBeInTheDocument();
    expect(screen.getByText(t.pc.rows(201))).toBeInTheDocument();
  });
});
