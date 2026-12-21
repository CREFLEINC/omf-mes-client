import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MaterialList, type MaterialListProps, type MaterialRow } from './material-list';

const fit = vi.hoisted(() => ({ count: 1 }));

vi.mock('../../patterns/pop-uniform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/pop-uniform')>()),
  useFitCount: () => fit.count,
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

describe('투입한 자재 품목 묶음', () => {
  afterEach(() => {
    fit.count = 1;
  });
  const g = messages.materialInputScan.groups;
  const lotRow = (
    lotId: number,
    itemId: number,
    extra: Partial<MaterialRow> = {},
  ): MaterialRow => ({
    key: `lot-${String(lotId)}`,
    lotId,
    lotNo: `LOT-${String(lotId)}`,
    itemId,
    ...extra,
  });
  const held = (lotId: number, itemId: number): MaterialRow =>
    lotRow(lotId, itemId, {
      material: {
        lotId,
        lotNo: `LOT-${String(lotId)}`,
        itemId,
        uomId: 1,
        statusCode: 'AVAILABLE',
        isHeld: true,
        fourMChange: null,
      },
    });
  const grouped = [lotRow(11, 7), lotRow(12, 7), lotRow(13, 7), lotRow(21, 8)];
  const toggleOf = () => screen.getByRole('button', { name: g.toggle('ITEM-7', 3) });

  it('같은 품목 LOT 은 접힌 묶음 한 줄로 보인다', () => {
    render(<MaterialList {...props({ rows: grouped })} />);
    expect(toggleOf().getAttribute('aria-expanded')).toBe('false');
    expect(toggleOf().textContent).toContain(g.lotCount(3));
    expect(screen.queryByText('LOT-11')).toBeNull();
  });

  it('묶음 줄을 누르면 LOT 줄이 펼쳐진다', async () => {
    fit.count = 10;
    const user = userEvent.setup();
    render(<MaterialList {...props({ rows: grouped })} />);
    await user.click(toggleOf());
    expect(toggleOf().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('LOT-11')).toBeTruthy();
    expect(screen.getByText('LOT-13')).toBeTruthy();
  });

  it('펼친 묶음의 LOT 은 다음 쪽으로 넘어가지 않고 묶음 아래 상자에 함께 보인다', async () => {
    const user = userEvent.setup();
    render(<MaterialList {...props({ rows: grouped })} />);
    expect(screen.getByText(messages.popUniform.pager.position(1, 2))).toBeTruthy();

    await user.click(toggleOf());
    expect(screen.getByText(messages.popUniform.pager.position(1, 2))).toBeTruthy();
    const box = screen.getByRole('list', { name: g.toggle('ITEM-7', 3) });
    expect(within(box).getByText('LOT-11')).toBeTruthy();
    expect(within(box).getByText('LOT-13')).toBeTruthy();
  });

  it('펼친 묶음 상자는 끌어서 위아래로 움직인다', async () => {
    const user = userEvent.setup();
    render(<MaterialList {...props({ rows: grouped })} />);
    await user.click(toggleOf());
    const box = screen.getByRole('list', { name: g.toggle('ITEM-7', 3) });
    box.scrollTop = 0;

    fireEvent(
      within(box).getByText('LOT-12'),
      new MouseEvent('pointerdown', { bubbles: true, button: 0, clientY: 300 }),
    );
    fireEvent(window, new MouseEvent('pointermove', { clientY: 240 }));
    fireEvent(window, new MouseEvent('pointerup'));

    expect(box.scrollTop).toBe(60);
  });

  it('다른 묶음을 펼치면 앞서 펼친 묶음은 접힌다', async () => {
    fit.count = 10;
    const user = userEvent.setup();
    const rows = [lotRow(11, 7), lotRow(12, 7), lotRow(21, 8), lotRow(22, 8)];
    render(<MaterialList {...props({ rows })} />);
    const first = screen.getByRole('button', { name: g.toggle('ITEM-7', 2) });
    const second = screen.getByRole('button', { name: g.toggle('ITEM-8', 2) });

    await user.click(first);
    await user.click(second);
    expect(first.getAttribute('aria-expanded')).toBe('false');
    expect(second.getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByText('LOT-11')).toBeNull();
  });

  it('펼친 묶음 안 LOT 을 골라도 그 묶음이 있는 쪽에 머문다', async () => {
    const user = userEvent.setup();
    const rows = [lotRow(21, 8), lotRow(11, 7), lotRow(12, 7)];
    const view = render(<MaterialList {...props({ rows })} />);
    await user.click(screen.getByRole('button', { name: messages.popUniform.pager.next }));
    await user.click(screen.getByRole('button', { name: g.toggle('ITEM-7', 2) }));

    view.rerender(<MaterialList {...props({ rows, selectedLotId: 12 })} />);
    expect(screen.getByText('LOT-12')).toBeTruthy();
    expect(shownItem()).toContain('ITEM-7');
  });

  it('받은 양을 모르는 LOT 이 섞인 묶음은 초과 막대 없이 투입 합계만 보인다', () => {
    const withReceipt = lotRow(11, 7, {
      receipt: {
        shopfloorReceiptLineId: 1,
        itemId: 7,
        lotId: 11,
        issuedQty: 100,
        receivedQty: 100,
        varianceQty: 0,
        uomId: 1,
        status: 'matched',
      },
    });
    const recorded = { 11: 100, 12: 10 } as Record<number, number>;
    render(
      <MaterialList
        {...props({
          rows: [withReceipt, lotRow(12, 7)],
          recordedQtyOf: (lotId: number) =>
            recorded[lotId] === undefined ? null : { qty: recorded[lotId], uomId: 1 },
        })}
      />,
    );
    const toggle = screen.getByRole('button', { name: g.toggle('ITEM-7', 2) });
    expect(within(toggle).queryByRole('progressbar')).toBeNull();
    expect(toggle.textContent).not.toContain(t.scanned.overMark('10 EA'));
    expect(toggle.textContent).toContain(t.pairs.progress('110', null, 'EA'));
  });

  it('방금 투입한 LOT 의 묶음이 있는 쪽을 보인다', () => {
    const rows = [lotRow(21, 8), lotRow(11, 7), lotRow(12, 7)];
    const view = render(<MaterialList {...props({ rows, selectedLotId: 21 })} />);
    expect(shownItem()).toContain('ITEM-8');

    view.rerender(
      <MaterialList {...props({ rows, selectedLotId: 21, revealLot: { lotId: 12, tick: 1 } })} />,
    );
    expect(shownItem()).toContain('ITEM-7');
    expect(
      screen.getByRole('button', { name: g.toggle('ITEM-7', 2) }).getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('접힌 묶음 안 LOT 을 고르면 묶음 줄이 선택 표시를 받는다', () => {
    render(<MaterialList {...props({ rows: grouped, selectedLotId: 12 })} />);
    expect(toggleOf().className).toContain('is-selected');
  });

  it('묶음 안 보류 LOT 이 있으면 접혀 있어도 경고 칩이 보인다', () => {
    render(<MaterialList {...props({ rows: [lotRow(11, 7), held(12, 7)] })} />);
    const toggle = screen.getByRole('button', { name: g.toggle('ITEM-7', 2) });
    expect(toggle.textContent).toContain(t.scanned.heldMark);
  });

  it('펼친 LOT 줄에서 투입 취소를 누를 수 있다', async () => {
    fit.count = 10;
    const user = userEvent.setup();
    const onCancelInput = vi.fn();
    render(
      <MaterialList
        {...props({
          rows: grouped,
          isDoneOf: () => true,
          canCancelOf: () => true,
          onCancelInput,
        })}
      />,
    );
    await user.click(toggleOf());
    await user.click(screen.getByRole('button', { name: t.cancelInput.openLabel('LOT-12') }));
    expect(onCancelInput).toHaveBeenCalledWith(12);
  });
});
