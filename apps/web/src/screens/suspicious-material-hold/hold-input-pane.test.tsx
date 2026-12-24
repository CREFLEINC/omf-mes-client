import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import type { SelectedLotSnapshot } from './candidate-model';
import {
  type HoldInputLot,
  SuspiciousMaterialHoldImpact,
  SuspiciousMaterialHoldInputPane,
} from './hold-input-pane';

const selected = (
  id: number,
  overrides: Partial<SelectedLotSnapshot> = {},
): SelectedLotSnapshot => ({
  lotId: id,
  lotNo: `SYN-LOT-${String(id)}`,
  itemId: 801001,
  versionNo: id,
  warehouseId: 802001,
  locationId: 803001,
  onHandQty: 25,
  uomId: 804001,
  lotStatusCode: 'NORMAL',
  ...overrides,
});
const display = (id: number, overrides: Partial<HoldInputLot> = {}): HoldInputLot => ({
  ...selected(id),
  locationLabel: '합성 창고 / 합성 위치',
  uomLabel: '합성 단위',
  ...overrides,
});

const reasons = (
  items: { code: string; codeName: string; isActive: boolean; nameKo?: string | null }[] = [
    { code: 'DAMAGE', codeName: '파손', isActive: true },
  ],
  total = items.length,
) => jsonResponse({ items, page: { page: 1, size: 100, total } });
const renderPane = (
  lots: HoldInputLot[],
  response: Response | ((call: number) => Response | Promise<Response>) = reasons(),
) => {
  const onBodyChange = vi.fn();
  let calls = 0;
  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/mdm/code-values',
      respond: (request) => {
        expect(new URL(request.url).searchParams.get('codeGroupCode')).toBe('LOT_HOLD_REASON');
        return typeof response === 'function' ? (response(++calls) as Response) : response;
      },
    },
  ]);
  const Harness = () => {
    const [current, setCurrent] = useState(lots);
    const [notices, setNotices] = useState<string[]>([]);
    return (
      <>
        <button onClick={() => setCurrent([display(702), display(703)])}>owner 변경</button>
        <button onClick={() => setCurrent([])}>잠깐 비우기</button>
        <button onClick={() => setCurrent(lots)}>되돌리기</button>
        <SuspiciousMaterialHoldInputPane
          selection={current}
          targetLotStatusCode="HOLD"
          isLocked={false}
          onBodyChange={onBodyChange}
          onNoticesChange={setNotices}
        />
        {notices.map((notice) => (
          <p key={notice}>{notice}</p>
        ))}
        <SuspiciousMaterialHoldImpact selection={current} />
      </>
    );
  };
  const view = renderWithProviders(
    <SessionProvider>
      <Harness />
    </SessionProvider>,
    { fetch, session: SYNTHETIC_SESSION },
  );
  return { ...view, onBodyChange, user: userEvent.setup() };
};

describe('의심자재 보류 입력 pane', () => {
  it('재고 기록이 없는 LOT(창고 없음)은 「재고 없음」으로 보이고 전량 보류는 막지 않는다', async () => {
    const { warehouseId: _w, locationId: _l, onHandQty: _q, ...noStock } = selected(701);
    const { onBodyChange } = renderPane([{ ...noStock, locationLabel: null, uomLabel: null }]);

    expect(await screen.findByText('재고 없음')).toBeVisible();
    expect(screen.queryByText(/미확인/)).toBeNull();
    expect(screen.queryByText(/도착 상태가 확인되지 않아/)).toBeNull();
    expect(onBodyChange).not.toHaveBeenCalledWith(expect.objectContaining({ lots: [] }));
  });
});
