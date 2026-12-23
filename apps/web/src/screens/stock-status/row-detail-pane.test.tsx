import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { itemViewFixtures } from './fixtures';
import { LotDispositionActions } from './lot-disposition-actions';
import { RowDetailPane } from './row-detail-pane';

const t = messages.stockStatus;
const page = (items: unknown[]) => ({ items, page: { page: 1, size: 50, total: items.length } });
const row = itemViewFixtures[0]!;

const renderPane = () => {
  const sent: Request[] = [];
  const stub = createStubFetch([
    {
      match: (r) => new URL(r.url).pathname === '/inventory/balances',
      respond: () =>
        jsonResponse({
          ...page([
            {
              groupBy: 'LOT',
              itemId: row.itemId,
              lotId: 9401,
              lotNo: 'LOT-ROW-1',
              warehouseId: 9101,
              ownershipTypeCode: 'OWNED',
              qualityStatusCode: 'DEFECTIVE',
              onHandQty: 40,
              reservedQty: 0,
              pickedQty: 0,
              blockedQty: 40,
              availableQty: 0,
              uomId: row.uomId,
            },
          ]),
          summary: {
            itemCount: 1,
            lotCount: 1,
            onHandQty: 40,
            availableQty: 0,
            blockedQty: 40,
            asOf: '2026-12-02T00:00:00Z',
          },
          expiryUnknownCount: 0,
        }),
    },
    {
      match: (r) => new URL(r.url).pathname === '/quality/disposition-decisions',
      respond: () =>
        jsonResponse(
          page([
            {
              dispositionDecisionId: 3102,
              dispositionTypeCode: 'SCRAP',
              lotId: 9401,
              lotNo: 'LOT-ROW-1',
              decisionQty: 40,
            },
          ]),
        ),
    },
  ]);
  renderWithProviders(
    <RowDetailPane
      row={row}
      warehouseId={9101}
      scope="material"
      itemCode="RM-1"
      itemName="합성 원자재"
      locationName={null}
      uomLookup={{ entries: [], isError: false, isLoading: false }}
      codeNames={{ quality: (c) => c, inventory: (c) => c, ownership: (c) => c, lotType: (c) => c }}
      actions={
        <LotDispositionActions
          target={{ warehouseId: 9101, itemId: row.itemId }}
          scope="material"
        />
      }
    />,
    {
      fetch: async (request) => {
        sent.push(request.clone());
        return stub(request);
      },
    },
  );
  return sent;
};

describe('RowDetailPane — 품목별 · 위치별 줄 상세(omf-all-around#375)', () => {
  it('고른 줄의 LOT 과 처리 대기 판정을 보이고, 폐기 판정뿐이면 제목 줄에 [폐기 요청]만 세운다', async () => {
    const sent = renderPane();

    const lots = await screen.findByRole('table', { name: t.rowDetail.lots });
    expect(await within(lots).findByText('LOT-ROW-1')).toBeInTheDocument();
    const pending = screen.getByRole('table', { name: t.rowDetail.pending });
    expect(await within(pending).findByText(t.pick.types.SCRAP)).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: t.actions.requestDisposal }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.reinstate })).toBeNull();

    const balance = sent.find((r) => new URL(r.url).pathname === '/inventory/balances');
    const query = new URL(balance?.url ?? 'http://api.test').searchParams;
    expect(query.get('groupBy')).toBe('LOT');
    expect(query.get('warehouseId')).toBe('9101');
    expect(query.get('itemTypeCode')).toBe('RAW_MATERIAL,SUBSIDIARY_MATERIAL,SEMI_FINISHED');
  });
});

describe('RowDetailPane — LOT · 처리 대기 판정을 쪽 끝까지, 수량에 단위(사용자 지시 · omf-all-around#405)', () => {
  const lotOf = (lotId: number, onHandQty: number) => ({
    groupBy: 'LOT',
    itemId: row.itemId,
    lotId,
    lotNo: `LOT-P-${String(lotId)}`,
    warehouseId: 9101,
    ownershipTypeCode: 'OWNED',
    qualityStatusCode: 'GOOD',
    onHandQty,
    reservedQty: 0,
    pickedQty: 0,
    blockedQty: 0,
    availableQty: onHandQty,
    uomId: row.uomId,
  });
  const decisionOf = (id: number) => ({
    dispositionDecisionId: id,
    dispositionTypeCode: 'SCRAP',
    lotId: id,
    lotNo: `LOT-D-${String(id)}`,
    decisionQty: 7,
  });
  const paged = (pages: unknown[][]) => (r: Request) => {
    const query = new URL(r.url).searchParams;
    const index = Number(query.get('page') ?? '1');
    const total = pages.flat().length;

    return {
      items: pages[index - 1] ?? [],
      page: { page: index, size: Number(query.get('size')), total },
    };
  };

  it('둘째 쪽의 LOT · 판정까지 다 보이고, 보유 · 가용 · 판정 수량에 단위를 붙인다', async () => {
    const sent: Request[] = [];
    const lotPages = paged([[lotOf(1, 500), lotOf(2, 20)], [lotOf(3, 30)]]);
    const decisionPages = paged([[decisionOf(11)], [decisionOf(12)]]);
    const stub = createStubFetch([
      {
        match: (r) => new URL(r.url).pathname === '/inventory/balances',
        respond: (r) =>
          jsonResponse({
            ...lotPages(r),
            summary: {
              itemCount: 1,
              lotCount: 3,
              onHandQty: 550,
              availableQty: 550,
              blockedQty: 0,
              asOf: '2026-12-02T00:00:00Z',
            },
            expiryUnknownCount: 0,
          }),
      },
      {
        match: (r) => new URL(r.url).pathname === '/quality/disposition-decisions',
        respond: (r) => jsonResponse(decisionPages(r)),
      },
    ]);
    renderWithProviders(
      <RowDetailPane
        row={row}
        warehouseId={9101}
        scope="material"
        itemCode="RM-1"
        itemName="합성 원자재"
        locationName={null}
        uomLookup={{
          entries: [{ value: String(row.uomId), label: 'EA', isActive: true }],
          isError: false,
          isLoading: false,
        }}
        codeNames={{
          quality: (c) => c,
          inventory: (c) => c,
          ownership: (c) => c,
          lotType: (c) => c,
        }}
      />,
      {
        fetch: async (request) => {
          sent.push(request.clone());
          return stub(request);
        },
      },
    );

    const lots = await screen.findByRole('table', { name: t.rowDetail.lots });
    expect(await within(lots).findByText('LOT-P-3')).toBeInTheDocument();
    expect(within(lots).getAllByText('500 EA')).toHaveLength(2);
    expect(within(lots).getAllByText('30 EA')).toHaveLength(2);
    const pending = screen.getByRole('table', { name: t.rowDetail.pending });
    expect(await within(pending).findByText('LOT-D-12')).toBeInTheDocument();
    expect(within(pending).getAllByText('7 EA')).toHaveLength(2);

    const rowNosOf = (table: HTMLElement) =>
      within(table)
        .getAllByRole('row')
        .slice(1)
        .map((each) => within(each).getAllByRole('cell')[0]?.textContent);
    expect(rowNosOf(lots)).toEqual(['1', '2', '3']);
    expect(rowNosOf(pending)).toEqual(['1', '2']);

    const balancePages = sent
      .filter((r) => new URL(r.url).pathname === '/inventory/balances')
      .map((r) => [
        new URL(r.url).searchParams.get('page'),
        new URL(r.url).searchParams.get('size'),
      ]);
    expect(balancePages).toEqual([
      ['1', '200'],
      ['2', '200'],
    ]);
  });
});
