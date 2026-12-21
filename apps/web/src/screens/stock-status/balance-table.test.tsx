import type { Column, SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { BalanceTable, buildBalanceColumns, type BalanceTableProps } from './balance-table';
import { balance, itemViewFixtures, locationViewFixtures, lotViewFixtures } from './fixtures';
import type { BalanceView } from './types';
import type { ReferenceSource } from './lookups';
import { VIEW_AXES, type ViewAxis } from './view-axis';

vi.mock('../../patterns/item-text');

const t = messages.stockStatus;

const WIDE_TABLE_MIN_PX = 928;

const CODE_NAME_COLUMN_PX = 200;

const toPx = (width: string | undefined): number =>
  width === undefined ? 0 : Number.parseInt(width, 10);

const widthOf = (columns: Column<BalanceView>[], key: string): number =>
  toPx(columns.find((column) => column.key === key)?.width);

const totalWidthOf = (columns: Column<BalanceView>[]): number =>
  columns.reduce((sum, column) => sum + toPx(column.width), 0);

const source = (values: [number, string][], overrides: Partial<ReferenceSource> = {}) =>
  ({
    entries: values.map(([id, label]) => ({ value: String(id), label, isActive: true })),
    isError: false,
    isLoading: false,
    ...overrides,
  }) satisfies ReferenceSource;

const UOMS = source([[9501, 'SAMPLE-EA']]);
const PARTNERS = source([[9601, 'SAMPLE-PTR-01 · 합성 거래처 가']]);

const LOOKUPS = {
  uomLookup: UOMS,
  partnerLookup: PARTNERS,
};

const renderTable = (overrides: Partial<BalanceTableProps> = {}) => {
  const onSortChange = vi.fn<(next: SortState | null) => void>();
  const onFirstPage = vi.fn<() => void>();
  const onRetryReferences = vi.fn<() => void>();
  const onToggleSelect = vi.fn<(lotId: number) => void>();

  render(
    <BalanceTable
      view="item"
      rows={itemViewFixtures}
      isLoading={false}
      hasQuery
      isBeyondLast={false}
      sortKey={null}
      selectedLotId={null}
      onSortChange={onSortChange}
      onFirstPage={onFirstPage}
      onToggleSelect={onToggleSelect}
      onRetryReferences={onRetryReferences}
      {...LOOKUPS}
      {...overrides}
    />,
  );

  return { onSortChange, onFirstPage, onRetryReferences, onToggleSelect, user: userEvent.setup() };
};

const table = (): HTMLElement => screen.getByRole('table');

const nameOf = (cell: HTMLElement): string =>
  (cell.textContent ?? '').replace('drag_indicator', '');

const headerNames = (): string[] => within(table()).getAllByRole('columnheader').map(nameOf);

const sortableHeaderNames = (): string[] =>
  within(table())
    .getAllByRole('columnheader')
    .filter((cell) => cell.hasAttribute('aria-sort'))
    .map(nameOf);

const sortedHeaderNames = (): string[] =>
  within(table())
    .getAllByRole('columnheader')
    .filter((cell) => {
      const direction = cell.getAttribute('aria-sort');

      return direction !== null && direction !== 'none';
    })
    .map(nameOf);

const SELECTION = { selectedLotId: null, onToggleSelect: (): void => undefined };

describe('buildBalanceColumns — 보기마다의 열 구성', () => {
  it('품목별은 열두 열, 위치별은 열세 열, LOT별은 열네 열이다', () => {
    expect(buildBalanceColumns({ view: 'item', ...LOOKUPS, ...SELECTION })).toHaveLength(12);
    expect(buildBalanceColumns({ view: 'location', ...LOOKUPS, ...SELECTION })).toHaveLength(13);
    expect(buildBalanceColumns({ view: 'lot', ...LOOKUPS, ...SELECTION })).toHaveLength(14);
  });

  it('모든 열이 폭을 지정한다 — 미지정 열은 잔여분을 받아 선언과 실렌더가 어긋난다', () => {
    for (const view of VIEW_AXES) {
      const unspecified = buildBalanceColumns({ view, ...LOOKUPS, ...SELECTION }).filter(
        (column) => column.width === undefined,
      );

      expect(unspecified).toEqual([]);
    }
  });

  it('축 열이 「코드 · 이름」을 담는 폭 이상이다', () => {
    const axisKeys: Record<ViewAxis, string[][]> = {
      item: [['itemCode', 'itemName']],
      lot: [['itemCode', 'itemName']],
      location: [['locationCode'], ['itemCode', 'itemName']],
    };

    for (const view of VIEW_AXES) {
      const columns = buildBalanceColumns({ view, ...LOOKUPS, ...SELECTION });

      for (const keys of axisKeys[view]) {
        const width = keys.reduce((sum, key) => sum + widthOf(columns, key), 0);

        expect(width).toBeGreaterThanOrEqual(CODE_NAME_COLUMN_PX);
      }
    }
  });

  it('열 폭 합이 세 보기 모두 표 하한 이상이다', () => {
    for (const view of VIEW_AXES) {
      const columns = buildBalanceColumns({ view, ...LOOKUPS, ...SELECTION });

      expect(totalWidthOf(columns)).toBeGreaterThanOrEqual(WIDE_TABLE_MIN_PX);
    }
  });
});

describe('BalanceTable — 정렬 가능한 열', () => {
  it('품목별에서는 품목·보유·가용·최근 거래에만 정렬 버튼이 붙는다', () => {
    renderTable({ view: 'item' });

    expect(sortableHeaderNames()).toEqual([
      t.table.itemCode,
      t.table.onHandQty,
      t.table.availableQty,
      t.table.lastTransactionAt,
    ]);
  });

  it('LOT별에서는 품목·LOT·보유·가용·최근 거래에만 붙는다', () => {
    renderTable({ view: 'lot', rows: lotViewFixtures });

    expect(sortableHeaderNames()).toEqual([
      t.table.itemCode,
      t.table.lot,
      t.table.onHandQty,
      t.table.availableQty,
      t.table.lastTransactionAt,
    ]);
  });

  it('위치별에서는 위치·품목·보유·가용·최근 거래에만 붙는다', () => {
    renderTable({ view: 'location', rows: locationViewFixtures });

    expect(sortableHeaderNames()).toEqual([
      t.table.location,
      t.table.itemCode,
      t.table.onHandQty,
      t.table.availableQty,
      t.table.lastTransactionAt,
    ]);
  });

  it('단위·상태·소유 열은 표에 있으나 정렬되지 않는다', () => {
    renderTable({ view: 'item' });

    const notSortable = [
      t.table.uom,
      t.table.qualityStatus,
      t.table.inventoryStatus,
      t.table.ownership,
    ];

    for (const name of notSortable) {
      expect(headerNames()).toContain(name);
      expect(sortableHeaderNames()).not.toContain(name);
    }
  });

  it.each([
    ['onHandQty,asc', 'ascending'],
    ['onHandQty,desc', 'descending'],
  ] as const)('정렬 %s 이 머리글에 %s 로 표기된다', (sortKey, ariaSort) => {
    renderTable({ view: 'item', sortKey });

    const header = within(table())
      .getAllByRole('columnheader')
      .find((cell) => nameOf(cell) === t.table.onHandQty);

    expect(header).toHaveAttribute('aria-sort', ariaSort);
  });

  it('머리글을 누르면 다음 상태를 상위에 알린다', async () => {
    const { onSortChange, user } = renderTable({ view: 'item' });

    await user.click(screen.getByRole('button', { name: t.table.onHandQty }));

    expect(onSortChange).toHaveBeenCalledTimes(1);
  });

  it('조회하지 않은 표는 정렬 표시를 내지 않는다', () => {
    renderTable({ view: 'item', rows: [], hasQuery: false, sortKey: 'onHandQty,asc' });

    expect(sortedHeaderNames()).toEqual([]);
  });

  it('조회한 표는 같은 정렬을 표시한다', () => {
    renderTable({ view: 'item', rows: [], hasQuery: true, sortKey: 'onHandQty,asc' });

    expect(sortedHeaderNames()).toEqual([t.table.onHandQty]);
  });
});

describe('BalanceTable — 1단 그룹 헤더', () => {
  it('품목별에는 그룹 헤더가 없다', () => {
    renderTable({ view: 'item' });

    expect(screen.queryByText(t.groupHeader.item('SAMPLE-ITEM-01 · 합성 품목 가'))).toBeNull();
  });

  it('LOT별은 품목 머리 줄 없이 줄마다 품목을 보인다', () => {
    renderTable({ view: 'lot', rows: lotViewFixtures });

    expect(screen.queryAllByText(/^품목: /)).toHaveLength(0);
    expect(screen.getAllByText('SAMPLE-ITEM-01').length).toBeGreaterThan(0);
  });

  it('위치별은 위치 머리 줄이 없다', () => {
    renderTable({ view: 'location', rows: locationViewFixtures });

    expect(screen.queryAllByText(/^위치: /)).toHaveLength(0);
  });

  it('한 보기에 그룹 축이 하나뿐이다 — 품목과 위치가 함께 묶이지 않는다', () => {
    renderTable({ view: 'location', rows: locationViewFixtures });

    expect(screen.queryAllByText(/^품목: /)).toHaveLength(0);
  });
});

describe('BalanceTable — 응답 값 표기(omf-all-around#379)', () => {
  it('품목별 — 품목코드 · 품목명 칸이 응답의 값이다', () => {
    renderTable({ view: 'item' });

    for (const text of ['SAMPLE-ITEM-01', '합성 품목 가', 'SAMPLE-ITEM-02', '합성 품목 나']) {
      expect(within(table()).getAllByText(text)).not.toHaveLength(0);
    }
    expect(table()).not.toHaveTextContent(t.values.unknown);
  });

  it('LOT별 — 품목 칸과 LOT 칸이 응답의 값이다', () => {
    renderTable({ view: 'lot', rows: lotViewFixtures });

    expect(within(table()).getAllByText('SAMPLE-ITEM-02')).not.toHaveLength(0);
    expect(within(table()).getByText('SAMPLE-LOT-0001')).toBeInTheDocument();
    expect(within(table()).getByText('SAMPLE-LOT-0002')).toBeInTheDocument();
  });

  it('위치별 — 위치 칸이 응답의 「위치명 (위치코드)」다', () => {
    renderTable({ view: 'location', rows: locationViewFixtures });

    expect(within(table()).getAllByText('합성 위치 나 (SAMPLE-LOC-02)')).not.toHaveLength(0);
    expect(table()).not.toHaveTextContent(t.values.unknown);
  });

  it('위치 목록에 별칭이 있으면 위치 칸 · 그룹 머리가 별칭이다', () => {
    const row = locationViewFixtures[0] as BalanceView;
    renderTable({
      view: 'location',
      rows: [row],
      locationLookup: source([
        [row.locationId as number, `${String(row.locationCode)} · 포장 대기 선반`],
      ]),
    });

    expect(
      within(table()).getAllByText(`${String(row.locationCode)} · 포장 대기 선반`),
    ).not.toHaveLength(0);
    expect(table()).not.toHaveTextContent(String(row.locationName));
  });

  it('위치 목록이 아직 안 왔거나 그 위치가 없으면 응답의 위치명이다', () => {
    const row = locationViewFixtures[0] as BalanceView;
    renderTable({ view: 'location', rows: [row], locationLookup: source([], { isLoading: true }) });
    expect(
      within(table()).getAllByText(`${String(row.locationName)} (${String(row.locationCode)})`),
    ).not.toHaveLength(0);
  });

  it('위치명이 비어 오면 위치코드만 보인다', () => {
    renderTable({
      view: 'location',
      rows: [
        balance({
          groupBy: 'LOCATION',
          locationId: 9201,
          locationCode: 'LOC-X',
          locationName: null,
        }),
      ],
    });

    expect(within(table()).getAllByText('LOC-X')).not.toHaveLength(0);
  });

  it('위치가 비어 오는 줄의 위치 칸은 대시다', () => {
    renderTable({
      view: 'location',
      rows: [balance({ groupBy: 'LOCATION', locationId: null, locationCode: null })],
    });

    expect(within(table()).getAllByText(t.values.empty)).not.toHaveLength(0);
    expect(table()).not.toHaveTextContent(t.values.unknown);
  });

  it('참조를 못 푸는 상태에서도 표에 내부 번호가 보이지 않는다', () => {
    renderTable({
      view: 'lot',
      rows: lotViewFixtures,
      uomLookup: source([], { isError: true }),
      partnerLookup: source([], { isError: true }),
    });

    expect(within(table()).getAllByText(t.values.referenceFailed)).not.toHaveLength(0);

    const text = table().textContent ?? '';

    for (const id of ['9301', '9302', '9401', '9402', '9403', '9501', '9601']) {
      expect(text).not.toContain(id);
    }
  });

  it('단위 참조가 아직 오지 않았으면 「알 수 없음」이 아니라 로딩 표기다', () => {
    renderTable({ view: 'item', uomLookup: source([], { isLoading: true }) });

    expect(table()).toHaveTextContent(t.values.referenceLoading);
    expect(table()).not.toHaveTextContent(t.values.unknown);
  });

  it('단위 참조가 실패하면 이 구획이 사유와 다시 시도를 낸다', async () => {
    const { onRetryReferences, user } = renderTable({
      view: 'item',
      uomLookup: source([], { isError: true }),
    });

    expect(screen.getByText(t.reasons.listReferencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });
});

describe('BalanceTable — null이 뜻을 갖는 자리', () => {
  it('LOT이 없는 줄은 「(LOT 무관)」이다', () => {
    renderTable({ view: 'lot', rows: [balance({ groupBy: 'LOT', lotId: null })] });

    expect(within(table()).getByText(t.values.noLot)).toBeInTheDocument();
    expect(within(table()).queryByText(t.values.unknown)).not.toBeInTheDocument();
  });

  it('소유처가 없는 줄은 소유 구분 라벨만 보인다', () => {
    renderTable({ view: 'item', rows: [balance({ ownerPartnerId: null, inTransitQty: 6 })] });

    expect(within(table()).getByText('SAMPLE_OWN_A')).toBeInTheDocument();
    expect(within(table()).queryByText(t.values.ownedBySelf)).not.toBeInTheDocument();
    expect(within(table()).getAllByText(t.values.empty)).toHaveLength(1);
  });

  it('소유처가 있는 줄은 거래처 이름으로 보인다', () => {
    renderTable({ view: 'item', rows: [balance({ ownerPartnerId: 9601 })] });

    expect(within(table()).getByText('SAMPLE-PTR-01 · 합성 거래처 가')).toBeInTheDocument();
    expect(within(table()).queryByText(t.values.ownedBySelf)).not.toBeInTheDocument();
  });
});

describe('BalanceTable — 수량 표시', () => {
  it('가용 수량을 서버가 준 값 그대로 그린다', () => {
    renderTable({ view: 'item', rows: [balance()] });

    expect(within(table()).getByText('77')).toBeInTheDocument();
    expect(within(table()).queryByText('85')).not.toBeInTheDocument();
  });

  it('이동 중 수량은 보류 다음 칸에 따로 보이고 없으면 비운다', () => {
    renderTable({
      view: 'item',
      rows: [
        balance({ itemId: 9301, inTransitQty: 12 }),
        balance({ itemId: 9302, inTransitQty: 0 }),
      ],
    });

    const headers = headerNames();
    expect(headers.indexOf(t.table.inTransitQty)).toBe(headers.indexOf(t.table.blockedQty) + 1);
    const [first, second] = within(table()).getAllByRole('row').slice(1);
    const transitIndex = headers.indexOf(t.table.inTransitQty);
    expect(within(first as HTMLElement).getAllByRole('cell')[transitIndex]).toHaveTextContent('12');
    expect(within(second as HTMLElement).getAllByRole('cell')[transitIndex]).toHaveTextContent(
      t.values.empty,
    );
  });

  it('보유가 음수인 줄에 표식이 붙는다', () => {
    renderTable({ view: 'item', rows: [balance({ onHandQty: -4 })] });

    expect(screen.getByText(t.values.negativeOnHand)).toBeInTheDocument();
  });

  it('보유가 0 이상인 줄에는 표식이 붙지 않는다', () => {
    renderTable({ view: 'item', rows: [balance({ onHandQty: 0 })] });

    expect(screen.queryByText(t.values.negativeOnHand)).not.toBeInTheDocument();
  });

  it('보류 LOT이 있으면 몇 건인지 밝힌다', () => {
    renderTable({ view: 'item', rows: [balance({ heldLotCount: 2 })] });

    expect(screen.getByText(t.values.heldLotCount(2))).toBeInTheDocument();
  });

  it('보류 LOT이 0이거나 없으면 밝히지 않는다', () => {
    renderTable({ view: 'item', rows: [balance({ heldLotCount: 0 })] });

    expect(screen.queryByText(t.values.heldLotCount(0))).not.toBeInTheDocument();

    renderTable({ view: 'item', rows: [balance({ heldLotCount: null })] });

    expect(screen.queryByText(/보류 LOT/)).not.toBeInTheDocument();
  });

  it('최근 거래가 없으면 대시로 둔다', () => {
    renderTable({ view: 'item', rows: [balance({ lastTransactionAt: null })] });

    expect(within(table()).getAllByText(t.values.empty)).not.toHaveLength(0);
  });

  it('최근 거래를 「yyyy-MM-dd HH:mm」으로 줄여 낸다', () => {
    const contractValue = '2026-08-06T09:12:00+09:00';

    renderTable({ view: 'item', rows: [balance({ lastTransactionAt: contractValue })] });

    expect(within(table()).getByText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)).toBeInTheDocument();
    expect(table()).not.toHaveTextContent(contractValue);
  });

  it('합계 행을 만들지 않는다', () => {
    renderTable({ view: 'item' });

    expect(table().querySelector('tfoot')).toBeNull();
  });
});

describe('BalanceTable — 상태 배지', () => {
  it('서버가 준 코드를 그대로 낸다', () => {
    renderTable({
      view: 'item',
      rows: [balance({ qualityStatusCode: 'SAMPLE_Q_A', inventoryStatusCode: 'SAMPLE_I_A' })],
    });

    expect(within(table()).getByText('SAMPLE_Q_A')).toBeInTheDocument();
    expect(within(table()).getByText('SAMPLE_I_A')).toBeInTheDocument();
  });

  it('코드 목록의 이름이 있으면 이름으로 낸다', () => {
    const names: Record<string, string> = {
      SAMPLE_Q_A: '합성 품질 가',
      SAMPLE_I_A: '합성 재고 가',
      SAMPLE_O_A: '합성 소유 가',
    };
    const nameOf = (code: string): string => names[code] ?? code;
    renderTable({
      view: 'item',
      rows: [
        balance({
          qualityStatusCode: 'SAMPLE_Q_A',
          inventoryStatusCode: 'SAMPLE_I_A',
          ownershipTypeCode: 'SAMPLE_O_A',
        }),
      ],
      codeNames: { quality: nameOf, inventory: nameOf, ownership: nameOf, lotType: nameOf },
    });

    expect(within(table()).getByText('합성 품질 가')).toBeInTheDocument();
    expect(within(table()).getByText('합성 재고 가')).toBeInTheDocument();
    expect(within(table()).getByText('합성 소유 가')).toBeInTheDocument();
    expect(within(table()).queryByText('SAMPLE_Q_A')).toBeNull();
  });

  it('코드가 달라도 배지 변형이 같다', () => {
    renderTable({
      view: 'item',
      rows: [
        balance({ qualityStatusCode: 'SAMPLE_Q_A' }),
        balance({ itemId: 9302, qualityStatusCode: 'SAMPLE_Q_B' }),
      ],
    });

    const first = screen.getByText('SAMPLE_Q_A').className;
    const second = screen.getByText('SAMPLE_Q_B').className;

    expect(first).toBe(second);
  });

  it('코드가 없으면 배지 대신 대시를 둔다', () => {
    renderTable({
      view: 'item',
      rows: [balance({ qualityStatusCode: null, inventoryStatusCode: null })],
    });

    expect(within(table()).getAllByText(t.values.empty)).not.toHaveLength(0);
  });
});

describe('BalanceTable — 비어 있는 상태 세 갈래', () => {
  it('창고를 고르기 전에는 「아직 조회하지 않았다」만 낸다', () => {
    renderTable({ rows: [], hasQuery: false });

    expect(screen.getByText(t.empty.notQueriedTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.beyondLastTitle)).not.toBeInTheDocument();
  });

  it('조회했는데 0건이면 「결과 없음」만 낸다', () => {
    renderTable({ rows: [], hasQuery: true });

    expect(screen.getByText(t.empty.noResultTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.notQueriedTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.beyondLastTitle)).not.toBeInTheDocument();
  });

  it('쪽 밖이면 첫 쪽으로 가는 안내만 낸다', async () => {
    const { onFirstPage, user } = renderTable({ rows: [], hasQuery: true, isBeyondLast: true });

    expect(screen.getByText(t.empty.beyondLastTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.notQueriedTitle)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    expect(onFirstPage).toHaveBeenCalledTimes(1);
  });

  it('불러오는 중에는 빈 상태 문구를 내지 않는다', () => {
    renderTable({ rows: [], isLoading: true });

    expect(screen.getByRole('status', { name: t.loading.balances })).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.notQueriedTitle)).not.toBeInTheDocument();
  });
});

describe('BalanceTable — 배치', () => {
  it('표를 공용 목록표 상자로 감싼다', () => {
    const { container } = render(
      <BalanceTable
        view="item"
        rows={itemViewFixtures}
        isLoading={false}
        hasQuery
        isBeyondLast={false}
        sortKey={null}
        selectedLotId={null}
        onSortChange={() => undefined}
        onFirstPage={() => undefined}
        onToggleSelect={() => undefined}
        onRetryReferences={() => undefined}
        {...LOOKUPS}
      />,
    );

    expect(container.querySelector('.list-table')).not.toBeNull();
  });
});

describe('BalanceTable — LOT 고르기', () => {
  it('LOT별에도 상세 열이 없다 — 줄 아무 곳이나 누르면 그 LOT 을 고른다', async () => {
    const { onToggleSelect, user } = renderTable({ view: 'lot', rows: lotViewFixtures });

    expect(headerNames()).not.toContain(t.table.select);

    const row = screen
      .getByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0002') })
      .closest('tr');
    const lastCell = row?.cells[row.cells.length - 1];
    if (lastCell === undefined) throw new Error('행이 없다');
    await user.click(lastCell);

    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(onToggleSelect).toHaveBeenCalledWith(9402);
  });

  it('품목별에는 상세 열이 없다', () => {
    renderTable({ view: 'item' });

    expect(headerNames()).not.toContain(t.table.select);
  });

  it('위치별에는 상세 열이 없다', () => {
    renderTable({ view: 'location', rows: locationViewFixtures });

    expect(headerNames()).not.toContain(t.table.select);
  });

  it('고르기 버튼의 접근 이름이 LOT 이름이다', () => {
    renderTable({ view: 'lot', rows: lotViewFixtures });

    expect(
      screen.getByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0001') }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: t.actions.selectRow(t.values.unknown) }),
    ).toBeInTheDocument();
  });

  it('고른 줄은 해제 이름이 된다', () => {
    renderTable({ view: 'lot', rows: lotViewFixtures, selectedLotId: 9401 });

    expect(
      screen.getByRole('button', { name: t.actions.deselectRow('SAMPLE-LOT-0001') }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0002') }),
    ).toBeInTheDocument();
  });

  it('버튼을 누르면 그 LOT 번호를 상위에 알린다', async () => {
    const { onToggleSelect, user } = renderTable({ view: 'lot', rows: lotViewFixtures });

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0002') }));

    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(onToggleSelect).toHaveBeenCalledWith(9402);
  });

  it('상세 열에 정렬 버튼이 붙지 않는다', () => {
    renderTable({ view: 'lot', rows: lotViewFixtures });

    expect(sortableHeaderNames()).not.toContain(t.table.select);
  });
});

describe('BalanceTable — 잘린 품목명 · 위치 전체 보기(omf-all-around#405)', () => {
  const hoverCut = (text: string): void => {
    const box = screen.getAllByText(text)[0]!;
    Object.defineProperty(box, 'clientWidth', { configurable: true, value: 60 });
    Object.defineProperty(box, 'scrollWidth', { configurable: true, value: 240 });
    fireEvent.mouseEnter(box);
    act(() => {
      vi.advanceTimersByTime(300);
    });
  };

  it('품목명이 잘렸으면 마우스를 올려 전체 이름을 본다', () => {
    vi.useFakeTimers();
    try {
      renderTable();
      const name = itemViewFixtures[0]!.itemName!;
      hoverCut(name);
      expect(screen.getByRole('tooltip')).toHaveTextContent(name);
    } finally {
      vi.useRealTimers();
    }
  });

  it('위치가 잘렸으면 마우스를 올려 「이름 (코드)」 전체를 본다', () => {
    vi.useFakeTimers();
    try {
      renderTable({ view: 'location', rows: locationViewFixtures });
      const cell = document.querySelector('tbody tr:not([data-group-header]) td .cut-hint-text');
      const label = cell?.textContent ?? '';
      expect(label).not.toBe('');
      hoverCut(label);
      expect(screen.getByRole('tooltip')).toHaveTextContent(label);
    } finally {
      vi.useRealTimers();
    }
  });

  it('다 보이면 띄우지 않는다', () => {
    vi.useFakeTimers();
    try {
      renderTable();
      const box = screen.getAllByText(itemViewFixtures[0]!.itemName!)[0]!;
      fireEvent.mouseEnter(box);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
