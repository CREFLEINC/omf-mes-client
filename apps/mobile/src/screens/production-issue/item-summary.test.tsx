import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ItemSummary } from './item-summary';
import type { ItemRow } from './model';

const t = messages.productionIssue.order.summary;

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
  fullyPicked: false,
  noLotLeft: false,
  ...overrides,
});

/** omf-all-around#469 — 덜 집은 채로 집을 LOT 이 없으면 「다 집음」이 아니라 「집을 LOT 없음」. */
describe('M-01-16 자재 요약 — 피킹 완료 · 피킹할 LOT 없음', () => {
  it('요청을 채우면 피킹 완료, 피킹할 LOT 이 없으면 피킹할 LOT 없음만 보인다', () => {
    render(
      <ItemSummary
        rows={[
          row({ itemCode: 'FULL', picked: 150, remaining: 0, fullyPicked: true }),
          row({ itemCode: 'NOLOT', fullyPicked: true, noLotLeft: true }),
          row({ itemCode: 'OPEN' }),
        ]}
      />,
    );
    const chips = (code: string) => {
      const group = screen.getByRole('group', { name: code });
      return [t.fullyPicked, t.noLotLeft].filter(
        (label) => within(group).queryByText(label) !== null,
      );
    };

    expect(chips('FULL')).toEqual([t.fullyPicked]);
    expect(chips('NOLOT')).toEqual([t.noLotLeft]);
    expect(chips('OPEN')).toEqual([]);
  });
});
