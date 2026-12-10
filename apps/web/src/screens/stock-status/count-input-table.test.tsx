import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CountInputTable } from './count-input-table';
import { toInputRows, type CountLine } from './count-lines';

/* 실사 입력 표 — 필수 표시 · 빈 필수 칸 · 단위(omf-all-around#405). */
const ts = messages.stocktaking.inStatus;

const line = (overrides: Partial<CountLine> = {}): CountLine => ({
  inventoryCountLineId: 1,
  lineNo: 1,
  locationId: 70,
  itemId: 500,
  lotId: 900,
  systemQty: 25,
  counted: false,
  countedQty: 0,
  varianceQty: null,
  uomId: 3,
  varianceReasonCode: null,
  countedAt: null,
  adjustmentLockCode: null,
  ...overrides,
});

const renderTable = (
  lines: CountLine[],
  drafts: Parameters<typeof toInputRows>[0]['drafts'] = {},
  options: {
    isReadOnly?: boolean;
    isBlind?: boolean;
    lockedLineIds?: ReadonlySet<number>;
    savedLineIds?: ReadonlySet<number>;
    approvedLineIds?: ReadonlySet<number>;
    currentBooks?: ReadonlyMap<number, number>;
    groupAxis?: 'item' | 'location';
  } = {},
) => {
  const rows = toInputRows({
    lines,
    drafts,
    isBlind: options.isBlind ?? false,
    lockedLineIds: options.lockedLineIds ?? new Set(),
    uomOf: () => ({ code: 'KG', scale: 2 }),
  });

  render(
    <CountInputTable
      rows={rows}
      groupAxis={options.groupAxis ?? 'location'}
      isSingleLot={false}
      isBlind={options.isBlind ?? false}
      isReadOnly={options.isReadOnly ?? false}
      isLocked={false}
      savedLineIds={options.savedLineIds}
      approvedLineIds={options.approvedLineIds}
      currentBooks={options.currentBooks}
      itemLabelOf={() => 'ITEM'}
      locationLabelOf={() => 'LOC'}
      lotLabelOf={(lotId) => `LOT-${String(lotId)}`}
      reasonOptions={[{ value: 'DAMAGED', label: '파손' }]}
      onChangeQty={vi.fn()}
      onChangeReason={vi.fn()}
    />,
  );
};

const reasonHeader = () =>
  screen.getByRole('columnheader', { name: new RegExp(ts.columns.reason) });

describe('CountInputTable — 차이 사유 필수 표시(omf-all-around#405)', () => {
  it('사유가 필요한 줄이 있으면 열 이름에 *, 그 칸은 aria-required · 빈 필수 칸 표시', () => {
    renderTable([line({ counted: true, countedQty: 20, varianceQty: -5 })]);

    expect(within(reasonHeader()).getByText('*')).toBeInTheDocument();
    const reason = screen.getByRole('combobox', { name: ts.reasonLabel('LOT-900') });
    expect(reason).toHaveAttribute('aria-required', 'true');
    expect(reason.closest('[data-required-empty]')).toHaveAttribute('data-required-empty', 'true');
  });

  it('사유가 필요 없으면 * · 빈 필수 표시가 없다', () => {
    renderTable([line({ counted: true, countedQty: 25, varianceQty: 0 })]);

    expect(within(reasonHeader()).queryByText('*')).toBeNull();
    const reason = screen.getByRole('combobox', { name: ts.reasonLabel('LOT-900') });
    expect(reason.closest('[data-required-empty]')).toBeNull();
  });

  it('차이가 없으면 사유 칸을 잠그고 「차이 없음」을 보인다', () => {
    renderTable([line({ counted: true, countedQty: 25, varianceQty: 0 })]);

    const reason = screen.getByRole('combobox', { name: ts.reasonLabel('LOT-900') });
    expect(reason).toBeDisabled();
    expect(reason).toHaveTextContent(ts.reasonNotNeeded);
  });

  it('조회만이면 * 를 내지 않는다', () => {
    renderTable(
      [line({ counted: true, countedQty: 20, varianceQty: -5 })],
      {},
      { isReadOnly: true },
    );

    expect(within(reasonHeader()).queryByText('*')).toBeNull();
  });

  it('실물 수량이 비면 빈 필수 칸 표시, 넣으면 없다', () => {
    renderTable([
      line(),
      line({ inventoryCountLineId: 2, lotId: 901, counted: true, countedQty: 25, varianceQty: 0 }),
    ]);

    const empty = screen.getByRole('textbox', { name: ts.countedQtyLabel('LOT-900') });
    const filled = screen.getByRole('textbox', { name: ts.countedQtyLabel('LOT-901') });
    expect(empty.closest('[data-required-empty]')).not.toBeNull();
    expect(filled.closest('[data-required-empty]')).toBeNull();
  });
});

describe('CountInputTable — 수량 단위(omf-all-around#405)', () => {
  it('장부 수량 · 차이에 단위를 붙이고 실물 수량 칸 안에 단위를 둔다', () => {
    renderTable([line({ counted: true, countedQty: 20, varianceQty: -5 })]);

    expect(screen.getByText('25 KG')).toBeInTheDocument();
    expect(screen.getByText('-5 KG')).toBeInTheDocument();
    const field = screen.getByRole('textbox', { name: ts.countedQtyLabel('LOT-900') });
    expect(field.closest('.stock-status-count-qty-cell')).toHaveTextContent('KG');
  });

  it('블라인드면 장부 · 차이 열이 없다', () => {
    renderTable([line({ systemQty: null })], {}, { isBlind: true });

    expect(screen.queryByText('25 KG')).toBeNull();
    expect(screen.queryByRole('columnheader', { name: ts.columns.systemQty })).toBeNull();
  });

  it('묶음 머리 줄의 장부 · 실물 · 차이 합계에도 단위를 붙인다', () => {
    renderTable([
      line({ counted: true, countedQty: 20, varianceQty: -5 }),
      line({
        inventoryCountLineId: 2,
        locationId: 71,
        lotId: 901,
        counted: true,
        countedQty: 25,
        varianceQty: 0,
      }),
    ]);

    expect(screen.getAllByText('장부 25 KG')).toHaveLength(2);
    expect(screen.getByText('실물 20 KG')).toBeInTheDocument();
    expect(screen.getByText('차이 -5 KG')).toBeInTheDocument();
  });
});

describe('CountInputTable — 차이를 입력하는 대로 보인다(omf-all-around#405)', () => {
  const varianceCell = () => {
    const header = screen.getByRole('columnheader', { name: ts.columns.variance });
    const index = within(header.closest('tr')!).getAllByRole('columnheader').indexOf(header);
    const row = screen.getAllByRole('row').find((r) => r.textContent?.includes('LOT-900'))!;
    return within(row).getAllByRole('cell')[index]!;
  };

  it('입력한 실물 수량 − 장부를 저장 전에 바로 보이고 「저장하면 다시 계산됩니다」는 없다', () => {
    renderTable([line({ counted: true, countedQty: 25, varianceQty: 0 })], {
      1: { countedQty: '20.5', varianceReason: '' },
    });

    expect(varianceCell()).toHaveTextContent('-4.5 KG');
    expect(varianceCell().querySelector('.stock-status-count-variance-minus')).not.toBeNull();
    expect(
      screen.queryByText(messages.stocktaking.lineTable.varianceStale),
    ).not.toBeInTheDocument();
  });

  it('남으면(양수) 파랑 · 0이면 색 없음 — 입력 중인 줄(omf-all-around#451)', () => {
    renderTable([line({ counted: true, countedQty: 25, varianceQty: 0 })], {
      1: { countedQty: '27', varianceReason: '' },
    });

    expect(varianceCell()).toHaveTextContent('+2 KG');
    expect(varianceCell().querySelector('.stock-status-count-variance-plus')).not.toBeNull();
    expect(varianceCell().querySelector('.stock-status-count-variance-minus')).toBeNull();
  });

  it('저장한 줄(글자)도 양수는 파랑, 0은 색 없음(omf-all-around#451)', () => {
    renderTable(
      [line({ counted: true, countedQty: 30, varianceQty: 5 })],
      {},
      { savedLineIds: new Set([1]) },
    );

    expect(varianceCell()).toHaveTextContent('+5 KG');
    expect(varianceCell().querySelector('.stock-status-count-variance-plus')).not.toBeNull();
  });

  it('차이 0은 파랑 · 빨강 어느 쪽도 아니다', () => {
    renderTable(
      [line({ counted: true, countedQty: 25, varianceQty: 0 })],
      {},
      { savedLineIds: new Set([1]) },
    );

    expect(varianceCell().querySelector('.stock-status-count-variance-plus')).toBeNull();
    expect(varianceCell().querySelector('.stock-status-count-variance-minus')).toBeNull();
  });

  it('지금 재고가 주어진 줄은 장부 · 차이를 그 값으로 보인다(omf-all-around#451)', () => {
    renderTable(
      [line({ counted: true, countedQty: 20, varianceQty: -5 })],
      {},
      {
        currentBooks: new Map([[1, 22]]),
      },
    );

    const row = screen.getAllByRole('row').find((r) => r.textContent?.includes('LOT-900'))!;
    expect(row).toHaveTextContent('22 KG');
    expect(row).not.toHaveTextContent('25 KG');
    expect(varianceCell()).toHaveTextContent('-2 KG');
  });

  it('빈칸이거나 잘못 적으면 「—」', () => {
    renderTable([line()], { 1: { countedQty: 'abc', varianceReason: '' } });

    expect(varianceCell()).toHaveTextContent(messages.stockStatus.values.empty);
  });

  it('첫 열 이름은 「LOT 번호」 묶음 표기', () => {
    renderTable([line()]);

    /* 묶음이 하나면 「LOT 번호」, 여럿이면 「위치 / LOT 번호」 · 「품목 / LOT 번호」. */
    expect(
      screen.getByRole('columnheader', { name: new RegExp(`^${ts.columns.lot}`) }),
    ).toBeInTheDocument();
    expect(
      [ts.columns.lot, ts.columns.locationLot, ts.columns.itemLot].every((label) =>
        label.endsWith('LOT 번호'),
      ),
    ).toBe(true);
  });
});

describe('CountInputTable — 줄을 접지 않는다(사용자 지시 · omf-all-around#405)', () => {
  it('한 묶음에 줄이 많아도 모두 펴 보이고 「외 LOT」 단추가 없다', () => {
    renderTable(
      Array.from({ length: 8 }, (_, index) =>
        line({ inventoryCountLineId: index + 1, lotId: 900 + index }),
      ),
    );

    expect(screen.getAllByRole('textbox', { name: /실물 수량/ })).toHaveLength(8);
    expect(screen.queryByRole('button', { name: /외 LOT/ })).toBeNull();
  });
});

describe('CountInputTable — 조정이 걸린 줄(omf-all-around#405)', () => {
  it('결재 중 조정이 걸린 줄은 저장한 줄처럼 글자로 보이고 자물쇠에 결재 중 까닭을 단다(omf-all-around#451)', () => {
    renderTable(
      [line({ counted: true, countedQty: 20, varianceQty: -5, varianceReasonCode: 'DAMAGED' })],
      {},
      { lockedLineIds: new Set([1]) },
    );

    expect(screen.queryByRole('textbox', { name: ts.countedQtyLabel('LOT-900') })).toBeNull();
    expect(screen.queryByRole('combobox', { name: ts.reasonLabel('LOT-900') })).toBeNull();
    expect(screen.getByText('20 KG')).toBeInTheDocument();
    expect(screen.getByText('파손')).toBeInTheDocument();
    expect(screen.getByLabelText(ts.lockedPendingTip)).toHaveClass('locked-field-icon');
    expect(screen.queryByLabelText(ts.lockedApprovedTip)).toBeNull();
    expect(screen.queryByText('재고 조정이 등록돼 고칠 수 없습니다')).toBeNull();
  });

  it('승인됐으나 반영 전인 조정이 걸린 줄은 반영 전 까닭을 단다', () => {
    renderTable(
      [line({ counted: true, countedQty: 20, varianceQty: -5 })],
      {},
      { lockedLineIds: new Set([1]), approvedLineIds: new Set([1]) },
    );

    expect(screen.getByLabelText(ts.lockedApprovedTip)).toBeInTheDocument();
    expect(screen.queryByLabelText(ts.lockedPendingTip)).toBeNull();
  });
});

describe('CountInputTable — 위치별 보기는 LOT 번호만(사용자 지시 · omf-all-around#454)', () => {
  it('품목이 여럿이어도 품목 머리 줄 없이 LOT 번호만 보이고 첫 열 이름은 「LOT 번호」', () => {
    renderTable(
      [line(), line({ inventoryCountLineId: 2, itemId: 501, lotId: 901 })],
      {},
      { groupAxis: 'item' },
    );

    expect(screen.queryByText('ITEM')).toBeNull();
    expect(screen.queryByText('장부 25 KG')).toBeNull();
    expect(screen.getByText('LOT-900')).toBeInTheDocument();
    expect(screen.getByText('LOT-901')).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: new RegExp(`^${ts.columns.lot}`) }),
    ).toBeInTheDocument();
  });
});
