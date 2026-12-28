import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { PopLabelHistoryScreen } from './screen';

const t = messages.popLabelHistory;
const history = messages.popWorkHistory;

const issue = (id: number, fields: Record<string, unknown> = {}) => ({
  documentIssueLogId: id,
  documentTypeCode: 'MATERIAL_LOT_LABEL',
  target: { targetTypeCode: 'LOT', targetId: id, displayName: `SYN-LOT-${String(id)}` },
  lotId: id,
  lotNo: `SYN-MAT|50|261130|SYN-P|${String(id)}`,
  issueSeq: 1,
  issuedBy: 3,
  issuedByName: '합성 작업자',
  issuedAt: '2026-12-09T08:02:00Z',
  printOutcome: 'SUCCEEDED',
  itemCode: 'SYN-MAT',
  itemName: '합성 원료',
  reprintable: true,
  ...fields,
});

const ROWS = [
  issue(1, {
    label: {
      labelQty: 40,
      lotQty: 50,
      uomCode: 'KG',
      supplierCode: 'SYN-P',
      supplierName: '합성 공급사',
      supplierLotNo: 'SYN-SUP-LOT-7',
      lotCreatedAt: '2026-11-30T02:00:00Z',
    },
  }),
  issue(2, {
    documentTypeCode: 'LOCATION_LABEL',
    target: { targetTypeCode: 'LOCATION', targetId: 61, displayName: 'SYN-Z01-R001' },
    lotId: null,
    lotNo: null,
    itemCode: null,
    itemName: null,
    issueSeq: 2,
    reissueReasonCode: 'DAMAGED',
    reissueReasonName: '훼손',
    label: { warehouseCode: 'SYN', locationCode: 'SYN-Z01-R001', aliasName: '합성 선반' },
  }),
  issue(3, { documentTypeCode: 'PRODUCTION_LOT_LABEL', printOutcome: 'FAILED' }),
  issue(4, { documentTypeCode: 'PRODUCTION_LOT_LABEL', reprintable: false }),
];

const IDENTITY: PopIdentity = {
  terminalId: 101,
  processes: [],
  equipment: null,
  workerNo: '3391',
  plantId: 1,
};

interface Sent {
  path: 'issue' | 'report';
  body: unknown;
}

const SECOND_PAGE_ROW = { ...ROWS[0], ...issue(101) };

const renderScreen = (identity: PopIdentity = IDENTITY, total?: number) => {
  const calls: URLSearchParams[] = [];
  const sent: Sent[] = [];
  const pathOf = (request: Request): string => new URL(request.url).pathname;
  const routes: StubRoute[] = [
    {
      match: (request) => pathOf(request) === '/app/document-issues' && request.method === 'GET',
      respond: (request) => {
        const search = new URL(request.url).searchParams;

        calls.push(search);

        const isSecondPage = search.get('page') === '2';
        const items = (isSecondPage ? [SECOND_PAGE_ROW] : ROWS).filter(
          (row) =>
            (search.get('documentTypeCode') ?? row.documentTypeCode) === row.documentTypeCode &&
            (search.get('printOutcome') ?? row.printOutcome) === row.printOutcome,
        );

        return jsonResponse({ items, page: { page: 1, size: 10, total: total ?? items.length } });
      },
    },
    {
      match: (request) => pathOf(request) === '/app/document-issues' && request.method === 'POST',
      respond: async (request) => {
        const body = (await request.json()) as {
          documentTypeCode: string;
          targets: { targetId: number }[];
        };

        sent.push({ path: 'issue', body });

        return jsonResponse(
          {
            items: [
              {
                documentIssueLogId: 9000 + (body.targets[0]?.targetId ?? 0),
                documentTypeCode: body.documentTypeCode,
                issueSeq: 3,
                target: {
                  targetTypeCode: 'LOT',
                  targetId: body.targets[0]?.targetId ?? 0,
                  displayName: 'SYN',
                },
                lotNo: 'SYN-MAT|50|261130|SYN-P|1',
                printOutcome: 'PENDING',
              },
            ],
          },
          { status: 201 },
        );
      },
    },
    {
      match: (request) => /:report-print$/u.test(pathOf(request)),
      respond: async (request) => {
        sent.push({ path: 'report', body: await request.json() });

        return jsonResponse({});
      },
    },
    {
      match: (request) => pathOf(request) === '/app/printers',
      respond: () =>
        jsonResponse({
          items: [
            {
              printerName: 'syn-label-printer',
              displayName: '합성 라벨 프린터',
              status: 'READY',
              statusMessage: '대기 중',
              isDefault: true,
              supportedDocumentTypeCodes: ['MATERIAL_LOT_LABEL'],
            },
          ],
        }),
    },
    {
      match: (request) => pathOf(request) === '/mdm/uoms',
      respond: () =>
        jsonResponse({ items: [{ uomId: 5, uomCode: 'EA', uomName: '개', decimalScale: 0 }] }),
    },
    {
      match: (request) => pathOf(request) === '/mdm/code-values',
      respond: () =>
        jsonResponse({
          items: [
            { codeValueId: 2, code: 'DAMAGED', codeName: '훼손', displayOrder: 1, isActive: true },
          ],
          page: { page: 1, size: 50, total: 1 },
        }),
    },
  ];

  renderWithProviders(
    <PopIdentityProvider value={identity}>
      <PopLabelHistoryScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch: createStubFetch(routes), route: '/pop/label-history' },
  );

  return { calls, sent };
};

const shellPrints = () => {
  const printed: string[] = [];

  window.pop = {
    rendition: {
      save: (bytes: Uint8Array) => {
        printed.push(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

        return Promise.resolve('/tmp/x.tspl');
      },
    },
  } as unknown as typeof window.pop;

  return printed;
};

afterEach(() => {
  delete (window as { pop?: unknown }).pop;
});

const bodyRows = (): HTMLElement[] => screen.getAllByRole('row').slice(1);

describe('P-06-04 라벨 발행 이력', () => {
  it('고른 자재 LOT · 위치 라벨을 사유와 함께 다시 발행해 찍는다', async () => {
    const user = userEvent.setup();
    const printed = shellPrints();
    const { sent } = renderScreen();

    await screen.findByText('합성 선반');

    const reprint = screen.getByRole('button', { name: history.bar.reprint });

    expect(reprint.hasAttribute('disabled')).toBe(true);
    expect(within(bodyRows()[3] as HTMLElement).queryByRole('checkbox')).toBeNull();

    await user.click(within(bodyRows()[0] as HTMLElement).getByRole('checkbox'));
    await user.click(within(bodyRows()[1] as HTMLElement).getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: t.bar.reprint(2) }));

    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText(t.bar.target(2))).toBeTruthy();
    await user.click(await within(dialog).findByText('훼손'));
    await user.click(within(dialog).getByRole('button', { name: history.bar.reprint }));

    expect(await screen.findByText(history.result.printed(2))).toBeTruthy();
    expect(sent.filter((each) => each.path === 'issue').map((each) => each.body)).toEqual([
      {
        documentTypeCode: 'MATERIAL_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: 1, lotId: 1 }],
        reissueReasonCode: 'DAMAGED',
        printerName: 'syn-label-printer',
      },
      {
        documentTypeCode: 'LOCATION_LABEL',
        targets: [{ targetTypeCode: 'LOCATION', targetId: 61 }],
        reissueReasonCode: 'DAMAGED',
        printerName: 'syn-label-printer',
      },
    ]);
    expect(sent.filter((each) => each.path === 'report').map((each) => each.body)).toEqual([
      { outcome: 'SUCCEEDED' },
      { outcome: 'SUCCEEDED' },
    ]);
    expect(printed).toHaveLength(2);
    expect(printed[0]).toContain('SYN-SUP-LOT-7');
    expect(printed[0]).toContain('40');
    expect(printed[1]).toContain('SYN-Z01-R001');
  });

  describe('PC 모드', () => {
    const PC_IDENTITY: PopIdentity = { ...IDENTITY, warehouseId: 21 };

    it('고른 라벨을 F9 로 사유와 함께 다시 발행한다', async () => {
      const user = userEvent.setup();
      shellPrints();
      const { sent } = renderScreen(PC_IDENTITY);

      await screen.findByText('합성 선반');
      await user.keyboard('{F9}');
      expect(screen.queryByRole('dialog')).toBeNull();

      await user.click(within(bodyRows()[1] as HTMLElement).getByRole('checkbox'));
      await user.keyboard('{F9}');
      const dialog = await screen.findByRole('dialog');
      await user.click(await within(dialog).findByText('훼손'));
      await user.click(within(dialog).getByRole('button', { name: history.bar.reprint }));

      await waitFor(() => {
        expect(sent.filter((each) => each.path === 'issue').map((each) => each.body)).toEqual([
          {
            documentTypeCode: 'LOCATION_LABEL',
            targets: [{ targetTypeCode: 'LOCATION', targetId: 61 }],
            reissueReasonCode: 'DAMAGED',
            printerName: 'syn-label-printer',
          },
        ]);
      });
    });

    it('100건씩 받고, 쪽을 넘겨도 앞쪽에서 고른 라벨까지 함께 다시 발행한다', async () => {
      const user = userEvent.setup();
      shellPrints();
      const { calls, sent } = renderScreen(PC_IDENTITY, 101);
      const nav = messages.screenPatterns.pageNav;
      const listCalls = () =>
        calls
          .filter((each) => each.get('size') !== '1')
          .map((each) => [each.get('page'), each.get('size')]);

      await screen.findByText('합성 선반');
      expect(listCalls()).toEqual([['1', '100']]);
      await user.click(within(bodyRows()[1] as HTMLElement).getByRole('checkbox'));
      await user.click(screen.getByRole('button', { name: nav.next }));
      await waitFor(() => {
        expect(bodyRows()).toHaveLength(1);
      });
      expect(listCalls()).toEqual([
        ['1', '100'],
        ['2', '100'],
      ]);

      await user.click(within(bodyRows()[0] as HTMLElement).getByRole('checkbox'));
      await user.keyboard('{F9}');
      const dialog = await screen.findByRole('dialog');
      await user.click(await within(dialog).findByText('훼손'));
      await user.click(within(dialog).getByRole('button', { name: history.bar.reprint }));

      await waitFor(() => {
        expect(
          sent
            .filter((each) => each.path === 'issue')
            .map((each) => (each.body as { targets: { targetId: number }[] }).targets[0]?.targetId),
        ).toEqual([61, 101]);
      });
    });

    it('날짜를 다 적으면 그 기간으로 조회하고, 너무 긴 기간은 조회하지 않는다', async () => {
      const user = userEvent.setup();
      const { calls } = renderScreen(PC_IDENTITY);

      await screen.findByText('합성 선반');
      const from = screen.getByRole('textbox', { name: history.period.from });
      const to = screen.getByRole('textbox', { name: history.period.to });
      await user.clear(from);
      await user.type(from, '20200102');
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(calls.some((each) => each.get('issuedFrom')?.startsWith('2020-01-02'))).toBe(false);

      await user.clear(to);
      await user.type(to, '2020-01-03');
      await waitFor(() => {
        expect(calls.at(-1)?.get('issuedFrom')).toContain('2020-01-02');
        expect(calls.at(-1)?.get('issuedTo')).toContain('2020-01-04');
      });
    });

    it('라벨, 결과, 검색어를 조회 조건으로 보낸다', async () => {
      const user = userEvent.setup();
      const { calls } = renderScreen(PC_IDENTITY);

      await screen.findByText('합성 선반');
      await user.selectOptions(
        screen.getByRole('combobox', { name: t.table.type }),
        'PRODUCTION_LOT_LABEL',
      );
      await user.selectOptions(screen.getByRole('combobox', { name: t.table.outcome }), 'FAILED');
      await user.type(
        screen.getByRole('textbox', { name: messages.popStockInquiry.search.label }),
        'SYN-LOT{Enter}',
      );

      await waitFor(() => {
        const last = calls.filter((each) => each.get('size') !== '1').at(-1);

        expect(last?.get('documentTypeCode')).toBe('PRODUCTION_LOT_LABEL');
        expect(last?.get('printOutcome')).toBe('FAILED');
        expect(last?.get('q')).toBe('SYN-LOT');
      });
    });
  });
});
