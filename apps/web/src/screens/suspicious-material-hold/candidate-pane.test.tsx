import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import type { SelectedLotSnapshot } from './candidate-model';
import { SuspiciousMaterialCandidatePane } from './candidate-pane';
import { SessionProvider } from '../../patterns/session';

type Lot = components['schemas']['LotQualityStatus'];
const LOTS = '/quality/lot-statuses';
const lot = (id: number, overrides: Partial<Lot> = {}): Lot => ({
  lotId: id,
  lotNo: `SYN-LOT-${String(id)}`,
  inboundLotId: null,
  inboundLotNo: null,
  itemId: 801001,
  lotStatusCode: 'INSPECTION_PENDING',
  versionNo: id,
  warehouseId: 802001,
  locationId: 803001,
  onHandQty: 25,
  uomId: 804001,
  fullyHeld: false,
  latestTransitionAt: '2026-08-25T09:00:00+09:00',
  ...overrides,
});
const page = (items: Lot[], current = 1, total = items.length) => ({
  items,
  page: { page: current, size: 10, total },
});
const references = (path: string): unknown => {
  const entries: Record<string, unknown> = {
    '/mdm/items': { itemId: 801001, itemCode: 'SYN', itemName: '품목' },
    '/mdm/warehouses': {
      warehouseId: 802001,
      warehouseCode: 'WH',
      warehouseName: '창고',
      isActive: true,
    },
    '/mdm/code-values': {
      code: 'INSPECTION_PENDING',
      codeName: '검사 대기',
    },
    '/mdm/uoms': { uomId: 804001, uomCode: 'SYN-EA', uomName: '합성 단위' },
    '/mdm/locations': {
      locationId: 803001,
      locationCode: 'LOC',
      locationName: '위치',
      isActive: true,
    },
  };
  const detail = /^\/mdm\/items\/(\d+)$/.exec(path);
  if (detail !== null)
    return {
      item: {
        itemId: Number(detail[1]),
        itemCode: `SYN-${detail[1]!}`,
        itemName: '상세 품목',
        isActive: true,
      },
    };
  return entries[path] === undefined
    ? undefined
    : { items: [entries[path]], page: { page: 1, size: 50, total: 1 } };
};
const Harness = () => {
  const [selection, setSelection] = useState<SelectedLotSnapshot[]>([]);
  return (
    <SuspiciousMaterialCandidatePane
      isLocked={false}
      selection={selection}
      onSelectionChange={setSelection}
      detail={null}
    />
  );
};
type LotResponder = (request: Request, call: number) => Response | Promise<Response>;
const renderPane = (respond: LotResponder) => {
  const urls: URL[] = [];
  let calls = 0;
  const fetch = createStubFetch([
    {
      match: (request) => {
        const path = new URL(request.url).pathname;
        return path === LOTS || references(path) !== undefined;
      },
      respond: (request) => {
        const path = new URL(request.url).pathname;
        urls.push(new URL(request.url));
        if (path === LOTS) return respond(request, ++calls) as Response;
        return jsonResponse(references(path));
      },
    },
  ]);
  return {
    ...renderWithProviders(
      <SessionProvider>
        <Harness />
      </SessionProvider>,
      { fetch, session: null },
    ),
    urls,
    user: userEvent.setup(),
  };
};
const lotUrls = (urls: URL[]): URL[] => urls.filter((url) => url.pathname === LOTS);

describe('의심자재 후보 pane', () => {
  it('draft는 조회 전 요청을 바꾸지 않고 조회·page 이동 때 선택을 비운다', async () => {
    const { urls, user } = renderPane((_, call) =>
      jsonResponse(page(call === 1 ? [lot(701)] : [lot(702)], call === 3 ? 2 : 1, 40)),
    );
    await user.click(await screen.findByRole('checkbox', { name: 'SYN-LOT-701 선택' }));
    await user.type(screen.getByLabelText('LOT 번호'), 'SYN-SEARCH');
    expect(lotUrls(urls)).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: '조회' }));
    expect(await screen.findByRole('checkbox', { name: 'SYN-LOT-702 선택' })).not.toBeChecked();
    expect(lotUrls(urls)[1]?.searchParams.get('q')).toBe('SYN-SEARCH');
    await user.click(screen.getByRole('button', { name: '다음' }));
    await waitFor(() => expect(lotUrls(urls).at(-1)?.searchParams.get('page')).toBe('2'));
  });

  it('품목 · 창고는 「조건 더보기」에 접혀 있고, 걸린 창고는 칩으로 보이며 × 가 그것만 풀어 조회한다(C-6)', async () => {
    const { urls, user } = renderPane(() => jsonResponse(page([lot(701)])));
    await screen.findByRole('checkbox', { name: 'SYN-LOT-701 선택' });
    const more = screen.getByRole('button', { name: messages.common.filterMore.open });
    expect(screen.queryByRole('button', { name: '초기화' })).toBeNull();
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('위치 검색')).not.toBeVisible();

    await user.click(more);
    await user.click(screen.getByLabelText('위치 검색'));
    await user.click(await screen.findByRole('option', { name: 'WH · 창고' }));
    expect(screen.getByRole('button', { name: '초기화' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '조회' }));
    await waitFor(() =>
      expect(lotUrls(urls).at(-1)?.searchParams.get('warehouseId')).toBe('802001'),
    );

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.close }));
    expect(screen.getByText('창고: WH · 창고')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: messages.common.filterMore.remove('창고') }),
    );
    await waitFor(() => expect(lotUrls(urls).at(-1)?.searchParams.has('warehouseId')).toBe(false));
    expect(screen.queryByText('창고: WH · 창고')).toBeNull();
  });
});
