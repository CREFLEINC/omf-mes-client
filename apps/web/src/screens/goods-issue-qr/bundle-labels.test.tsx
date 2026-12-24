import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import type { GoodsIssueBundle } from './bundles';
import { GoodsIssueQrScreen } from './screen';
import { FAILED_ISSUE, PRINTED_ISSUE } from './split-fixtures';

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

const A = bundle();
const B = bundle({
  item: { itemId: 2, itemCode: 'SYN-B', itemName: '합성 커버' },
  qty: 10,
  lots: [{ lotId: 13, lotNo: 'SYN-B|10|0001', qty: 10 }],
  labelLineId: 7603,
  labelLineNo: 3,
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
  it('출고마다 묶어 품목별 합계와 LOT 수를 보이고 도착 자리는 이름으로 보인다', async () => {
    const { asked } = await render();
    await tile(A);

    const card = screen.getByRole('region', { name: b.issue(A.goodsIssueNo) });
    expect(within(card).getAllByRole('checkbox')).toHaveLength(2);
    expect(within(card).getByText('32 EA')).toBeInTheDocument();
    expect(within(card).getByText(b.lotCount(2))).toBeInTheDocument();
    const role = messages.warehouseLocation.values.systemRoles.WAREHOUSE_WHOLE;
    expect(within(card).getByText(b.destination(`WH22 ${role}`))).toBeInTheDocument();
    expect(screen.queryByText(/SYN-SYS-WHOLE/u)).toBeNull();
    expect(asked[0]?.get('plantId')).toBe(String(PLANT_ID));
    expect(asked[0]?.get('labelState')).toBe('UNPRINTED');
    expect(asked[0]?.has('issuedFrom')).toBe(false);
  });

  it('출고 하나를 모두 골라 품목마다 한 장씩 발행하고 결과를 보고한다', async () => {
    const { user, issued, reported, saved } = await render();
    await tile(A);

    await user.click(
      screen.getByRole('button', { name: t.group.toggleOf(A.goodsIssueNo, false, 2) }),
    );
    await user.click(screen.getByRole('button', { name: t.bar.print(2) }));
    const dialog = await screen.findByRole('dialog', { name: t.preview.title });
    expect(within(dialog).getByRole('img')).toHaveAccessibleName('GI-SYN-0001 SYN-A');
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(2);
    await user.click(within(dialog).getByRole('button', { name: t.preview.print(2) }));

    expect(await screen.findByText(b.printed(2))).toBeInTheDocument();
    expect(issued).toEqual(
      [7601, 7603].map((targetId) => ({
        documentTypeCode: 'GOODS_ISSUE_QR',
        targets: [{ targetTypeCode: 'GOODS_ISSUE_LINE', targetId }],
      })),
    );
    expect(reported).toEqual([{ outcome: 'SUCCEEDED' }, { outcome: 'SUCCEEDED' }]);
    expect(saved[0]).toContain('"OMF-GIB|7601|GI-SYN-0001|1"');
    expect(saved[1]).toContain('"OMF-GIB|7603|GI-SYN-0001|3"');
  });

  it('인쇄에 실패했던 묶음은 사유를 골라야 발행한다', async () => {
    const { user, issued } = await render();

    await user.click(await tile(FAILED));
    await user.click(screen.getByRole('button', { name: t.bar.print(1) }));
    const reason = await screen.findByRole('dialog', { name: t.reasons.title });
    expect(within(reason).getByText(b.needFailed(1))).toBeInTheDocument();
    await user.click(await within(reason).findByRole('radio', { name: '훼손' }));
    await user.click(within(reason).getByRole('button', { name: t.reasons.confirm(1) }));
    await user.click(
      within(await screen.findByRole('dialog', { name: t.preview.title })).getByRole('button', {
        name: t.preview.print(1),
      }),
    );

    await waitFor(() => {
      expect(issued).toEqual([expect.objectContaining({ reissueReasonCode: 'DAMAGED' })]);
    });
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

  it.each([
    ['담긴 LOT 라벨', 'SYN-A|5|0002-S1'],
    ['묶음 라벨 QR', 'OMF-GIB|7601|GI-SYN-0001|1'],
  ])('%s 을 스캔하면 그 묶음을 고른다', async (_name, code) => {
    const { user } = await render();
    await tile(A);

    await user.type(screen.getByRole('textbox', { name: b.search }), `${code}{Enter}`);

    expect(await tile(A)).toHaveAttribute('aria-checked', 'true');
    expect(await tile(B)).toHaveAttribute('aria-checked', 'false');
  });

  it('재발행은 출고일 기간으로 조회하고 사유를 받는다', async () => {
    const { user, asked } = await render();
    await tile(A);

    await user.click(screen.getByRole('tab', { name: t.tabs.printed }));
    await user.click(await tile(DONE));
    await user.click(screen.getByRole('button', { name: t.bar.reprint(1) }));

    expect(await screen.findByRole('dialog', { name: t.reasons.title })).toBeInTheDocument();
    const printed = asked.find((each) => each.get('labelState') === 'PRINTED');
    expect(printed?.has('issuedFrom')).toBe(true);
    expect(printed?.has('issuedTo')).toBe(true);
  });

  it('목록을 받지 못하면 없음이 아니라 실패로 알린다', async () => {
    await render({ listFails: true });

    expect(await screen.findByText(b.loadFailedTitle)).toBeInTheDocument();
    expect(screen.queryByText(b.unprintedEmpty)).toBeNull();
  });
});
