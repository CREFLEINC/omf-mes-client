import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { toBundleFields, type GoodsIssueBundle } from './bundles';
import { GoodsIssueQrScreen } from './screen';
import { demandWorkOrder, FAILED_ISSUE, PRINTED_ISSUE } from './split-fixtures';

const t = messages.goodsIssueQr;
const b = t.bundle;
const PLANT_ID = 7701;

const bundle = (overrides: Partial<GoodsIssueBundle> = {}): GoodsIssueBundle => ({
  goodsIssueId: 7501,
  goodsIssueNo: 'GI-SYN-0001',
  issuedAt: '2026-12-23T01:00:00Z',
  item: { itemId: 1, itemCode: 'SYN-A', itemName: '합성 하우징' },
  qty: 32,
  uomId: 7301,
  uomCode: 'EA',
  lots: [
    { lotId: 11, lotNo: 'SYN-A|30|0001', qty: 30 },
    { lotId: 12, lotNo: 'SYN-A|5|0002-S1', qty: 2 },
  ],
  labelLineId: 7601,
  labelLineNo: 1,
  sourceWarehouse: { warehouseId: 31, warehouseCode: 'WH31', warehouseName: '자재 창고' },
  destination: {
    warehouseCode: 'WH22',
    locationCode: 'SYN-SYS-WHOLE',
    systemRoleCode: 'WAREHOUSE_WHOLE',
  },
  labelIssue: null,
  ...overrides,
});

const A = bundle({ demandWorkOrders: [demandWorkOrder(1, 'SYN-L1')] });
const B = bundle({
  item: { itemId: 2, itemCode: 'SYN-B', itemName: '합성 커버' },
  qty: 10,
  lots: [{ lotId: 13, lotNo: 'SYN-B|10|0001', qty: 10 }],
  labelLineId: 7603,
  labelLineNo: 3,
  demandWorkOrders: [demandWorkOrder(1, 'SYN-L1'), demandWorkOrder(2, 'SYN-L2')],
});
const FAILED = bundle({
  goodsIssueId: 7502,
  goodsIssueNo: 'GI-SYN-0002',
  issuedAt: '2026-12-22T01:00:00Z',
  lots: [{ lotId: 14, lotNo: 'SYN-A|32|0009', qty: 32 }],
  labelLineId: 7611,
  labelIssue: FAILED_ISSUE,
});
const DONE = bundle({
  goodsIssueId: 7503,
  goodsIssueNo: 'GI-SYN-0003',
  lots: [{ lotId: 15, lotNo: 'SYN-A|32|0010', qty: 32 }],
  labelLineId: 7621,
  labelIssue: PRINTED_ISSUE,
});

afterEach(() => {
  delete window.pop;
});

const render = async ({ listFails = false, printFails = false } = {}) => {
  const asked: URLSearchParams[] = [];
  const issued: unknown[] = [];
  const reported: unknown[] = [];
  const saved: string[] = [];

  window.pop = {
    rendition: {
      save: (bytes: Uint8Array) => {
        saved.push(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
        return printFails ? Promise.reject(new Error('용지 없음')) : Promise.resolve('/tmp/x');
      },
    },
  } as unknown as typeof window.pop;

  const path = (request: Request) => new URL(request.url).pathname;
  const fetch = createStubFetch([
    {
      match: (request) => path(request) === '/logistics/split-material-lots',
      respond: () =>
        jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 }, unprintedCount: 0 }),
    },
    {
      match: (request) => path(request) === '/logistics/goods-issue-bundles',
      respond: (request) => {
        const search = new URL(request.url).searchParams;
        asked.push(search);
        if (listFails) return jsonResponse({ message: '실패' }, { status: 500 });
        const items = search.get('labelState') === 'PRINTED' ? [DONE] : [FAILED, A, B];
        return jsonResponse({
          items,
          page: { page: 1, size: 200, total: items.length },
          unprintedCount: 3,
        });
      },
    },
    {
      match: (request) => path(request) === '/app/printers',
      respond: () => jsonResponse({ items: [] }),
    },
    {
      match: (request) => path(request) === '/mdm/code-values',
      respond: () =>
        jsonResponse({
          items: [
            {
              codeValueId: 2,
              codeGroupId: 9,
              code: 'DAMAGED',
              codeName: '훼손',
              displayOrder: 1,
              isActive: true,
            },
          ],
          page: { page: 1, size: 50, total: 1 },
        }),
    },
    {
      match: (request) => path(request) === '/app/document-issues',
      respond: async (request) => {
        issued.push(await request.json());
        return jsonResponse(
          {
            items: [
              {
                documentIssueLogId: 9000 + issued.length,
                issueSeq: 1,
                lotNo: null,
                printOutcome: 'PENDING',
              },
            ],
          },
          { status: 201 },
        );
      },
    },
    {
      match: (request) => path(request).endsWith(':report-print'),
      respond: async (request) => {
        reported.push(await request.json());
        return jsonResponse({});
      },
    },
  ]);

  renderWithProviders(
    <PopIdentityProvider
      value={{
        terminalId: 7,
        processes: null,
        equipment: null,
        workerNo: '900028',
        plantId: PLANT_ID,
      }}
    >
      <GoodsIssueQrScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch },
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('tab', { name: new RegExp(`^${t.kinds.bundle}`, 'u') }));

  return { user, asked, issued, reported, saved };
};

const nameOf = (each: GoodsIssueBundle) =>
  b.choose(each.goodsIssueNo, each.item.itemCode, each.uomCode);
const tile = (each: GoodsIssueBundle) => screen.findByRole('checkbox', { name: nameOf(each) });

describe('P-01-02 묶음 라벨', () => {
  it('라벨에 찍을 생산라인은 자재를 쓸 W/O 의 생산라인을 거듭 없이 싣는다', () => {
    const withDemand = bundle({
      demandWorkOrders: [
        demandWorkOrder(1, 'WC910'),
        demandWorkOrder(2, 'WC910'),
        demandWorkOrder(3, 'INJ-03'),
      ],
    });

    expect(toBundleFields(withDemand, 1).lineCodes).toEqual(['WC910', 'INJ-03']);
    expect(toBundleFields(bundle(), 1).lineCodes).toEqual([]);
  });

  it('인쇄가 실패하면 실패로 보고하고 남은 장은 발행하지 않는다', async () => {
    const { user, issued, reported } = await render({ printFails: true });
    await tile(A);

    await user.click(
      screen.getByRole('button', { name: t.group.toggleOf(A.goodsIssueNo, false, 2) }),
    );
    await user.click(screen.getByRole('button', { name: t.bar.print(2) }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: t.preview.print(2) }),
    );

    expect(
      await screen.findByText(t.result.partial(2, 0, 1) + t.result.notSent(1)),
    ).toBeInTheDocument();
    expect(issued).toHaveLength(1);
    expect(reported).toEqual([{ outcome: 'FAILED', failureReason: '용지 없음' }]);
  });

  it('묶음 머리에 자재를 쓸 생산라인을 한 번씩 보이고, 미리보기에 작업지시와 생산라인을 보인다', async () => {
    const { user } = await render();
    await tile(A);

    const group = within(screen.getByRole('region', { name: b.issue(A.goodsIssueNo) }));
    expect(group.getByText(t.group.productionLine('SYN-L1, SYN-L2'))).toBeInTheDocument();
    const withoutDemand = within(
      screen.getByRole('region', { name: b.issue(FAILED.goodsIssueNo) }),
    );
    expect(withoutDemand.queryByText(/^생산라인/u)).toBeNull();

    await user.click(await tile(B));
    await user.click(screen.getByRole('button', { name: t.bar.print(1) }));
    const list = within(
      within(await screen.findByRole('dialog')).getByRole('list', { name: t.preview.workOrders }),
    );
    const [first, second] = list.getAllByRole('listitem');
    expect(first).toHaveTextContent('SYN-WO-1');
    expect(first).toHaveTextContent(t.group.productionLine('SYN-L1'));
    expect(second).toHaveTextContent('SYN-WO-2');
    expect(second).toHaveTextContent(t.group.productionLine('SYN-L2'));
  });
});
