import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MaterialList, type MaterialListProps, type MaterialRow } from './material-list';

vi.mock('../../patterns/pop-uniform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/pop-uniform')>()),
  useFitCount: () => 1,
}));

const t = messages.materialInputScan;

const rows: MaterialRow[] = [1, 2, 3].map((lotId) => ({
  key: `lot-${String(lotId)}`,
  lotId,
  lotNo: `LOT-${String(lotId)}`,
  itemId: lotId,
}));

const props = (extra: Partial<MaterialListProps> = {}): MaterialListProps => ({
  rows,
  isLoading: false,
  hasWorkOrder: true,
  isError: false,
  describeItem: (itemId) => `ITEM-${String(itemId)}`,
  describeUom: () => 'EA',
  pendingLotIds: [],
  wipLeftOf: () => null,
  recordedQtyOf: () => null,
  selectedLotId: null,
  selectedRecords: [],
  revealKey: 0,
  summary: null,
  onSelect: () => undefined,
  order: 'newest',
  onOrderChange: () => undefined,
  ...extra,
});

const shownItem = () =>
  screen.getByRole('list', { name: t.scanned.materialsLabel }).textContent ?? '';

describe('투입 목록 쪽 이동', () => {
  it('투입하면 고른 줄이 다른 쪽으로 가도 방금 투입한 LOT 이 있는 쪽을 보인다', () => {
    const view = render(<MaterialList {...props({ selectedLotId: 1 })} />);
    expect(shownItem()).toContain('ITEM-1');

    view.rerender(
      <MaterialList {...props({ selectedLotId: 3, revealLot: { lotId: 2, tick: 1 } })} />,
    );
    expect(shownItem()).toContain('ITEM-2');
    expect(shownItem()).not.toContain('ITEM-3');
  });

  it('같은 LOT 을 다시 투입해도 그 쪽으로 돌아온다', () => {
    const firstInput = { lotId: 2, tick: 1 };
    const view = render(<MaterialList {...props({ selectedLotId: 1, revealLot: firstInput })} />);
    expect(shownItem()).toContain('ITEM-2');

    view.rerender(<MaterialList {...props({ selectedLotId: 3, revealLot: firstInput })} />);
    expect(shownItem()).toContain('ITEM-3');

    view.rerender(
      <MaterialList {...props({ selectedLotId: 3, revealLot: { lotId: 2, tick: 2 } })} />,
    );
    expect(shownItem()).toContain('ITEM-2');
  });
});
