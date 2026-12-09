import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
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
const period = messages.popWorkHistory.period;
const history = messages.popWorkHistory;

/* 값은 모두 지어낸 것이다. */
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
  /* 폐번된 LOT 의 옛 발행 기록 — 서버가 다시 찍을 수 없다고 알린다. */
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

const renderScreen = () => {
  const calls: URLSearchParams[] = [];
  const sent: Sent[] = [];
  const pathOf = (request: Request): string => new URL(request.url).pathname;
  const routes: StubRoute[] = [
    {
      match: (request) => pathOf(request) === '/app/document-issues' && request.method === 'GET',
      respond: (request) => {
        const search = new URL(request.url).searchParams;

        calls.push(search);

        const items = ROWS.filter(
          (row) =>
            (search.get('documentTypeCode') ?? row.documentTypeCode) === row.documentTypeCode &&
            (search.get('printOutcome') ?? row.printOutcome) === row.printOutcome,
        );

        return jsonResponse({ items, page: { page: 1, size: 10, total: items.length } });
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
    <PopIdentityProvider value={IDENTITY}>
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
  it('최근 7일의 발행 기록을 대상 없이 기간으로 묻고, 종류 · 회차 · 사유 · 결과를 보인다', async () => {
    const { calls } = renderScreen();

    expect(await screen.findByText('SYN-Z01-R001')).toBeTruthy();
    expect(bodyRows()).toHaveLength(4);

    const [material, location, production] = bodyRows() as [HTMLElement, HTMLElement, HTMLElement];

    expect(within(material).getByText(t.types.MATERIAL_LOT_LABEL)).toBeTruthy();
    expect(within(material).getByText('합성 원료')).toBeTruthy();
    expect(within(location).getByText(t.types.LOCATION_LABEL)).toBeTruthy();
    expect(within(location).getByText(t.table.issueSeqValue(2))).toBeTruthy();
    expect(within(location).getByText('훼손')).toBeTruthy();
    expect(within(production).getByText(t.outcome.FAILED)).toBeTruthy();

    const search = calls[0];

    expect(search?.has('targetTypeCode')).toBe(false);
    expect(search?.has('targetId')).toBe(false);
    expect(search?.has('documentTypeCode')).toBe(false);

    const from = Date.parse(search?.get('issuedFrom') ?? '');
    const to = Date.parse(search?.get('issuedTo') ?? '');

    expect((to - from) / (24 * 60 * 60 * 1000)).toBe(7);
  });

  it('라벨 종류 · 실패만 · 오늘로 좁혀 다시 묻는다', async () => {
    const user = userEvent.setup();
    const { calls } = renderScreen();

    await screen.findByText('SYN-Z01-R001');
    await user.click(screen.getByRole('tab', { name: t.types.PRODUCTION_LOT_LABEL }));
    await user.click(screen.getByRole('tab', { name: t.filter.failedOnly }));
    await user.click(screen.getByRole('tab', { name: period.today }));

    expect(await screen.findByText(t.outcome.FAILED, { selector: '.pu-chip' })).toBeTruthy();
    expect(bodyRows()).toHaveLength(1);

    const search = calls.at(-1);

    expect(search?.get('documentTypeCode')).toBe('PRODUCTION_LOT_LABEL');
    expect(search?.get('printOutcome')).toBe('FAILED');
    expect(
      (Date.parse(search?.get('issuedTo') ?? '') - Date.parse(search?.get('issuedFrom') ?? '')) /
        (24 * 60 * 60 * 1000),
    ).toBe(1);
  });

  it('고른 자재 LOT · 위치 라벨을 사유와 함께 다시 발행해 찍는다', async () => {
    const user = userEvent.setup();
    const printed = shellPrints();
    const { sent } = renderScreen();

    await screen.findByText('SYN-Z01-R001');

    const reprint = screen.getByRole('button', { name: history.bar.reprint });

    expect(reprint.hasAttribute('disabled')).toBe(true);
    /* 폐번된 LOT 의 줄에는 선택 칸이 없다. */
    expect(within(bodyRows()[3] as HTMLElement).queryByRole('checkbox')).toBeNull();

    await user.click(within(bodyRows()[0] as HTMLElement).getByRole('checkbox'));
    await user.click(within(bodyRows()[1] as HTMLElement).getByRole('checkbox'));
    await user.click(reprint);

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
    /* 자재 LOT 라벨에는 서버가 실어 준 지금 수량(40)과 공급사 LOT 이, 위치 라벨에는 위치 코드가 실린다. */
    expect(printed).toHaveLength(2);
    expect(printed[0]).toContain('SYN-SUP-LOT-7');
    expect(printed[0]).toContain('40');
    expect(printed[1]).toContain('SYN-Z01-R001');
  });
});
