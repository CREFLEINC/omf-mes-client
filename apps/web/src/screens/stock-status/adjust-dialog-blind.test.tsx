import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { countLineResponse } from '../stocktaking/fixtures';
import { AdjustDialog } from './adjust-dialog';
import { balance } from './fixtures';

/*
 * 실사 단위 [재고 조정] 창 — 블라인드 실사면 현재 보유 · 조정 수량(차이)을 가리고, 조정 후 예상(센 수량)은 보인다
 * (omf-all-around#405).
 */
const BLIND = messages.stocktaking.inStatus.blindBadge;
const COUNT_ID = 9001;

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 200, total: items.length },
});

const routes = [
  {
    match: (request: Request) =>
      request.method === 'GET' &&
      new URL(request.url).pathname === `/inventory/counts/${String(COUNT_ID)}/lines`,
    respond: () =>
      jsonResponse(
        listBody([
          countLineResponse({
            inventoryCountLineId: 9401,
            locationId: 9201,
            itemId: 9301,
            lotId: 9401,
            systemQty: 120,
            countedQty: 117,
            varianceQty: -3,
            varianceReasonCode: 'MISPLACED',
          }),
        ]),
      ),
  },
  {
    match: (request: Request) =>
      request.method === 'GET' && new URL(request.url).pathname === '/inventory/balances',
    respond: () =>
      jsonResponse(
        listBody([
          balance({
            groupBy: 'LOT',
            inventoryBalanceId: 9551,
            locationId: 9201,
            lotId: 9401,
            lotNo: 'SAMPLE-LOT-0001',
            onHandQty: 120,
          }),
        ]),
      ),
  },
  {
    match: (request: Request) => /^\/mdm\/locations\/\d+$/.test(new URL(request.url).pathname),
    respond: () =>
      jsonResponse({
        location: { locationId: 9201, locationCode: 'SAMPLE-LOC-01', locationName: '합성 위치' },
      }),
  },
  {
    match: (request: Request) => /^\/trace\/lots\/\d+$/.test(new URL(request.url).pathname),
    respond: () => jsonResponse({ lot: { lotId: 9401, lotNo: 'SAMPLE-LOT-0001' } }),
  },
  {
    match: (request: Request) => request.method === 'GET',
    respond: () => jsonResponse(listBody([])),
  },
];

const renderDialog = (isBlind: boolean) =>
  renderWithProviders(
    <AdjustDialog
      target={{
        kind: 'count',
        warehouseId: 9101,
        inventoryCountId: COUNT_ID,
        label: 'IC-1',
        isBlind,
      }}
      filterQuery={{}}
      scope="material"
      onClose={vi.fn()}
      onDone={vi.fn()}
    />,
    { fetch: createStubFetch(routes) },
  );

const rowCells = async (): Promise<string[]> => {
  const table = await screen.findByRole('table', { name: messages.stockStatus.adjust.table.label });
  const [, row] = await within(table).findAllByRole('row');

  return within(row as HTMLElement)
    .getAllByRole('cell')
    .map((cell) => (cell.textContent ?? '').trim());
};

describe('AdjustDialog — 블라인드 실사 조정(omf-all-around#405)', () => {
  it('블라인드면 현재 보유 · 조정 수량을 「블라인드」로 가리고 조정 후 예상은 보인다', async () => {
    renderDialog(true);

    await waitFor(async () => {
      expect((await rowCells()).some((text) => text.startsWith('117'))).toBe(true);
    });
    const cells = await rowCells();
    expect(cells.filter((text) => text === BLIND)).toHaveLength(2);
    expect(cells.some((text) => text.startsWith('120'))).toBe(false);
    expect(cells.some((text) => text.startsWith('117'))).toBe(true);
    expect(screen.queryByRole('textbox', { name: /SAMPLE-LOT-0001/ })).not.toBeInTheDocument();
  });

  it('블라인드가 아니면 현재 보유 · 조정 수량이 보인다', async () => {
    renderDialog(false);

    const cells = await rowCells();
    expect(cells).not.toContain(BLIND);
    expect(cells.some((text) => text.startsWith('120'))).toBe(true);
    expect(await screen.findByRole('textbox', { name: /SAMPLE-LOT-0001/ })).toHaveValue('-3');
  });
});
