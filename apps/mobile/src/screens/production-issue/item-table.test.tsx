import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ItemTable } from './item-table';
import type { ItemRow, LotRow } from './model';

const t = messages.productionIssue.order;

const row = (overrides: Partial<ItemRow>): ItemRow => ({
  itemId: 10,
  itemCode: 'RM-1020',
  itemName: '커버 플레이트',
  uomCode: 'EA',
  requested: 150,
  picked: 0,
  remaining: 150,
  planned: 0,
  excess: 0,
  minimumMove: 150,
  moveLeft: 150,
  fullyPicked: false,
  noLotLeft: false,
  locations: [],
  ...overrides,
});

const lot = (overrides: Partial<LotRow>): LotRow => ({
  lotId: 1,
  lotNo: 'ML-A',
  itemId: 10,
  locations: 'L1-03',
  qty: 100,
  ...overrides,
});

const placeNameOf = ({ locationId, locationCode }: { locationId: number; locationCode: string }) =>
  ({ 7: 'B-01', 8: 'A-07' })[locationId] ?? locationCode;

const statusOf = (code: string) =>
  within(screen.getByRole('row', { name: code }))
    .queryByRole('img')
    ?.getAttribute('aria-label') ?? null;

describe('M-01-16 자재 · LOT 표', () => {
  it('요청을 채우면 피킹 완료, 피킹할 LOT 이 없으면 피킹할 LOT 없음만 보인다', () => {
    render(
      <ItemTable
        rows={[
          row({ itemId: 1, itemCode: 'FULL', picked: 150, remaining: 0, fullyPicked: true }),
          row({ itemId: 2, itemCode: 'NOLOT', fullyPicked: true, noLotLeft: true }),
          row({ itemId: 3, itemCode: 'OPEN' }),
        ]}
        picked={[]}
        placeNameOf={placeNameOf}
        unitOf={() => null}
        onOpenLot={() => undefined}
      />,
    );

    expect(statusOf('FULL')).toBe(t.summary.fullyPicked);
    expect(statusOf('NOLOT')).toBe(t.summary.noLotLeft);
    expect(statusOf('OPEN')).toBeNull();
  });

  it('자재 줄 아래에 그 자재의 피킹한 LOT(✓) 을 두고, 위치는 자재 줄에 보인다', () => {
    render(
      <ItemTable
        rows={[
          row({
            itemId: 10,
            itemCode: 'A',
            locations: [{ locationId: 7, locationCode: 'L2-01', locationAlias: null, qty: 60 }],
          }),
          row({
            itemId: 20,
            itemCode: 'B',
            locations: [{ locationId: 8, locationCode: 'L1-07', locationAlias: null, qty: 40 }],
          }),
        ]}
        picked={[lot({ lotId: 1, lotNo: 'ML-A', itemId: 10 })]}
        placeNameOf={placeNameOf}
        unitOf={() => null}
        onOpenLot={() => undefined}
      />,
    );

    const order = screen
      .getAllByRole('row')
      .slice(1)
      .map((each) => each.getAttribute('aria-label') ?? each.querySelector('button')?.textContent);
    expect(order).toEqual(['A', 'ML-A', 'B']);
    const picked = screen.getByRole('button', { name: t.lotSheet.open('ML-A') }).closest('tr');
    expect(picked).toHaveAttribute('data-picked', 'true');
    expect(picked).toHaveTextContent('L1-03');
    expect(screen.getByRole('row', { name: 'A' })).toHaveTextContent('B-01');
    expect(screen.getByRole('row', { name: 'B' })).toHaveTextContent('A-07');
    expect(screen.queryByRole('button', { name: t.lotSheet.open('L2-01') })).toBeNull();
  });

  it('피킹한 줄에 박스인지 소포장인지 적고, 가릴 수 없으면 번호만 적는다', () => {
    const units = new Map<string, 'box' | 'smallPack'>([
      ['ML-A', 'box'],
      ['ML-B', 'smallPack'],
    ]);
    render(
      <ItemTable
        rows={[row({ itemId: 10, itemCode: 'A' })]}
        picked={['ML-A', 'ML-B', 'ML-C'].map((lotNo, index) => lot({ lotId: index + 1, lotNo }))}
        placeNameOf={placeNameOf}
        unitOf={({ lotNo }) => units.get(lotNo) ?? null}
        onOpenLot={() => undefined}
      />,
    );

    const textOf = (lotNo: string) =>
      screen.getByRole('button', { name: t.lotSheet.open(lotNo) }).textContent;
    expect(textOf('ML-A')).toBe(`ML-A ${messages.materialUnit.box}`);
    expect(textOf('ML-B')).toBe(`ML-B ${messages.materialUnit.smallPack}`);
    expect(textOf('ML-C')).toBe('ML-C');
  });
});
