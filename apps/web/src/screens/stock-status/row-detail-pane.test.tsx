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
      /* 화면이 넘기는 일 단추 — 폐기 권한이 있으면 [재등록] · [폐기 요청] 둘 다(사용자 지시 2026-12-03). */
      actions={<LotDispositionActions target={{ warehouseId: 9101, itemId: row.itemId }} scope="material" />}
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
  /* 줄 조작은 정보 탭 제목 줄에 모은다 — 폐기 판정뿐이면 [폐기 요청]만 선다(사용자 지시 2026-12-03). */
  it('고른 줄의 LOT 과 처리 대기 판정을 보이고, 폐기 판정뿐이면 제목 줄에 [폐기 요청]만 세운다', async () => {
    const sent = renderPane();

    const lots = await screen.findByRole('table', { name: t.rowDetail.lots });
    expect(await within(lots).findByText('LOT-ROW-1')).toBeInTheDocument();
    const pending = screen.getByRole('table', { name: t.rowDetail.pending });
    expect(await within(pending).findByText(t.pick.types.SCRAP)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: t.actions.requestDisposal })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.reinstate })).toBeNull();

    const balance = sent.find((r) => new URL(r.url).pathname === '/inventory/balances');
    const query = new URL(balance?.url ?? 'http://api.test').searchParams;
    expect(query.get('groupBy')).toBe('LOT');
    expect(query.get('warehouseId')).toBe('9101');
    expect(query.get('itemTypeCode')).toBe('RAW_MATERIAL,SUBSIDIARY_MATERIAL');
  });
});
