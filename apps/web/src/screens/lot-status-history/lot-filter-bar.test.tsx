import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { EMPTY_LOT_FILTERS, type LotFilters } from './filters';
import { LotFilterBar, type LotFilterBarProps } from './lot-filter-bar';

const TYPES = [
  { value: 'SAMPLE_MATERIAL', label: '합성 자재' },
  { value: 'SAMPLE_PRODUCT', label: '합성 제품' },
  { value: 'WIP', label: '합성 반제품' },
];
const STATUSES = [
  { value: 'SAMPLE_NORMAL', label: '합성 정상' },
  { value: 'SAMPLE_DEFECTIVE', label: '합성 불량' },
];
const WAREHOUSES = [
  { value: '101', label: 'SAMPLE-WH-01 · 합성 창고 가' },
  { value: '109', label: 'SAMPLE-WH-09 · 합성 창고 나' },
];
const locationWarehouseIds: string[] = [];

const itemSearchQueries: URLSearchParams[] = [];

const locationFetch = createStubFetch([
  {
    match: (request) => new URL(request.url).pathname === '/mdm/items',
    respond: (request) => {
      itemSearchQueries.push(new URL(request.url).searchParams);
      return jsonResponse({
        items: [
          {
            itemId: 103,
            itemCode: 'SAMPLE-ITEM-01',
            itemName: '합성 품목',
            itemTypeCode: 'SAMPLE_RAW',
            baseUomId: 1,
            isActive: false,
          },
        ],
        page: { page: 1, size: 20, total: 1 },
      });
    },
  },
  {
    match: (request) => new URL(request.url).pathname === '/mdm/items/103',
    respond: () =>
      jsonResponse({
        item: { itemId: 103, itemCode: 'SAMPLE-ITEM-01', itemName: '합성 품목', isActive: true },
      }),
  },
  {
    match: (request) => new URL(request.url).pathname === '/mdm/code-values',
    respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
  },
  {
    match: (request) => new URL(request.url).pathname === '/mdm/locations',
    respond: (request) => {
      locationWarehouseIds.push(new URL(request.url).searchParams.get('warehouseId') ?? '');
      return jsonResponse({
        items: [
          {
            locationId: 102,
            locationCode: 'SAMPLE-LOC-01',
            locationName: '합성 위치',
            isActive: true,
          },
          {
            locationId: 108,
            locationCode: 'SAMPLE-LOC-08',
            locationName: '합성 중지 위치',
            isActive: false,
          },
        ],
        page: { page: 1, size: 50, total: 2 },
      });
    },
  },
]);

const filters = (overrides: Partial<LotFilters> = {}): LotFilters => ({
  ...EMPTY_LOT_FILTERS,
  ...overrides,
});

const props = (overrides: Partial<LotFilterBarProps> = {}): LotFilterBarProps => ({
  appliedFilters: EMPTY_LOT_FILTERS,
  lotTypeOptions: TYPES,
  statusOptions: STATUSES,
  warehouseOptions: WAREHOUSES,
  onSearch: vi.fn(),
  onReset: vi.fn(),
  ...overrides,
});

const renderBar = (overrides: Partial<LotFilterBarProps> = {}) => {
  const current = props(overrides);
  const view = renderWithProviders(<LotFilterBar {...current} />, { fetch: locationFetch });
  return { ...view, ...current, user: userEvent.setup() };
};

const AppliedProbe = ({ initial }: { initial: LotFilters }) => {
  const [applied, setApplied] = useState(initial);
  return (
    <>
      <LotFilterBar {...props({ appliedFilters: applied })} />
      <button type="button" onClick={() => setApplied({ ...applied })}>
        같은 적용
      </button>
      <button
        type="button"
        onClick={() => setApplied(filters({ lotType: 'SAMPLE_PRODUCT', q: '적용값' }))}
      >
        다른 적용
      </button>
    </>
  );
};

const pickWarehouse = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
  await user.click(screen.getByLabelText('창고 검색'));
  await screen.findByRole('searchbox', { name: messages.common.selectSearch });
  await user.keyboard(code);
  await user.click(await screen.findByRole('option', { name: new RegExp(`^${code} · `) }));
};

const choose = async (user: ReturnType<typeof userEvent.setup>, label: string, option: string) => {
  await user.click(screen.getByLabelText(label));
  await user.click(await screen.findByRole('option', { name: option }));
};

describe('LOT 현재 조회 조건', () => {
  it('LOT 번호를 넣고 Enter(스캐너)를 치면 바로 조회한다', async () => {
    const { onSearch, user } = renderBar();

    expect(screen.getByLabelText('LOT 스캔')).toHaveAttribute(
      'placeholder',
      'LOT 바코드를 스캔하거나 번호를 입력하세요',
    );
    expect(screen.queryByRole('button', { name: '검색' })).toBeNull();
    await user.type(screen.getByLabelText('LOT 스캔'), 'SAMPLE-LOT-001{Enter}');

    expect(onSearch).toHaveBeenCalledWith(expect.objectContaining({ q: 'SAMPLE-LOT-001' }));
  });

  it('LOT 유형을 고르지 않아도 「전체」로 조회한다', async () => {
    const { onSearch, user } = renderBar();

    expect(screen.getByLabelText('LOT 유형')).toHaveTextContent('전체');
    await user.click(screen.getByRole('button', { name: '조회' }));
    expect(onSearch).toHaveBeenCalledWith(expect.objectContaining({ lotType: 'ALL' }));
  });

  it('상태를 고르면 그 상태로 조회하고, 처음에는 「전체」다(omf-all-around#512)', async () => {
    const { onSearch, user } = renderBar();

    const status = screen.getByLabelText('상태');
    expect(status).toHaveTextContent('전체');
    expect(
      status.compareDocumentPosition(screen.getByLabelText('LOT 유형')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await choose(user, '상태', '합성 불량');
    expect(onSearch).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onSearch).toHaveBeenCalledWith(expect.objectContaining({ status: 'SAMPLE_DEFECTIVE' }));
  });

  it('상태를 「전체」로 되돌리면 상태 없이 조회한다(omf-all-around#512)', async () => {
    const { onSearch, user } = renderBar({
      appliedFilters: filters({ lotType: 'ALL', status: 'SAMPLE_DEFECTIVE' }),
    });

    expect(screen.getByLabelText('상태')).toHaveTextContent('합성 불량');
    await choose(user, '상태', '전체');
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onSearch).toHaveBeenCalledWith(expect.objectContaining({ status: '' }));
  });

  it('초안을 모아 조회할 때 적용값과 기존 정렬·현재 상태를 함께 넘긴다', async () => {
    const { onSearch, user } = renderBar({
      appliedFilters: filters({ sort: 'lotNoAsc', status: 'SAMPLE_NORMAL' }),
    });

    await choose(user, 'LOT 유형', '합성 자재');
    itemSearchQueries.length = 0;
    await user.click(screen.getByLabelText('품목 검색'));
    await screen.findByRole('searchbox', { name: messages.common.selectSearch });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: /^SAMPLE-ITEM-01 · / }));
    expect(itemSearchQueries[0]?.get('includeInactive')).toBe('true');
    await waitFor(() =>
      expect(screen.getByLabelText('품목 검색')).toHaveTextContent('SAMPLE-ITEM-01 · 합성 품목'),
    );
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await pickWarehouse(user, 'SAMPLE-WH-01');
    await choose(user, '위치 검색', '합성 위치 (SAMPLE-LOC-01)');
    await user.type(screen.getByLabelText('LOT 스캔'), 'SAMPLE-LOT-001');
    expect(onSearch).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onSearch).toHaveBeenCalledOnce();
    expect(onSearch).toHaveBeenCalledWith(
      filters({
        lotType: 'SAMPLE_MATERIAL',
        item: '103',
        status: 'SAMPLE_NORMAL',
        warehouse: '101',
        location: '102',
        q: 'SAMPLE-LOT-001',
        sort: 'lotNoAsc',
      }),
    );
  });

  it('창고 · 위치는 「조건 더보기」에 접혀 들어오고, 품목은 늘 보인다', async () => {
    const { user } = renderBar({ appliedFilters: filters({ warehouse: '101' }) });
    const more = screen.getByRole('button', { name: messages.common.filterMore.open });

    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('창고 검색')).not.toBeVisible();
    expect(screen.getByLabelText('품목 검색')).toBeVisible();

    await user.click(more);

    expect(screen.getByRole('button', { name: messages.common.filterMore.close })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByLabelText('창고 검색')).toBeVisible();
  });

  it('접힌 칸에 걸린 조건은 칩으로, 칸 없는 입하 LOT 거르기는 펼쳐도 칩으로 남는다', async () => {
    const { user } = renderBar({
      appliedFilters: filters({ warehouse: '101', item: '101', inboundLot: '9901:IL-X' }),
    });
    const inboundLotChip = messages.lotStatusHistory.lotFilter.inboundLotChip('IL-X');

    expect(screen.getByText('창고: SAMPLE-WH-01 · 합성 창고 가')).toBeInTheDocument();
    expect(screen.queryByText(/^품목: /)).toBeNull();
    expect(screen.getByText(inboundLotChip)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));

    expect(screen.queryByText('창고: SAMPLE-WH-01 · 합성 창고 가')).toBeNull();
    expect(screen.getByText(inboundLotChip)).toBeInTheDocument();
  });

  it('창고 칩의 × 는 창고와 그 창고의 위치를 함께 풀어 조회한다', async () => {
    const applied = filters({ lotType: 'SAMPLE_MATERIAL', warehouse: '101', location: '102' });
    const { onSearch, user } = renderBar({ appliedFilters: applied });

    await user.click(
      screen.getByRole('button', { name: messages.common.filterMore.remove('창고') }),
    );

    expect(onSearch).toHaveBeenCalledWith({ ...applied, warehouse: '', location: '' });
  });

  it('선택 목록을 칸 폭에 맞춘다', async () => {
    const { user } = renderBar();
    const trigger = screen.getByLabelText('LOT 유형');
    await user.click(trigger);
    const listbox = await screen.findByRole('listbox');

    await waitFor(() => expect(listbox).toHaveClass('lot-status-fit-listbox'));
    const width = `${String(trigger.getBoundingClientRect().width)}px`;
    expect(listbox.style.width).toBe(width);
    expect(listbox.style.maxWidth).toBe(width);
  });

  it('창고를 고르기 전에는 위치를 잠그고 칸 안에 까닭을 둔다', async () => {
    const { user } = renderBar();
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    const location = screen.getByLabelText(/^위치/);

    expect(location).toBeDisabled();
    expect(location).toHaveTextContent('창고를 먼저 선택하세요');
    await pickWarehouse(user, 'SAMPLE-WH-01');
    expect(screen.getByLabelText(/^위치/)).toBeEnabled();
    expect(screen.getByLabelText(/^위치/)).not.toHaveTextContent('창고를 먼저 선택하세요');
  });

  it('사용 중지된 위치는 고를 수 없다', async () => {
    const { user } = renderBar({ appliedFilters: filters({ warehouse: '101' }) });

    await user.click(screen.getByRole('button', { name: /^조건 더보기/ }));
    await user.click(screen.getByLabelText('위치 검색'));

    expect(await screen.findByRole('option', { name: /SAMPLE-LOC-01/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /SAMPLE-LOC-08/ })).toBeNull();
  });

  it('이미 적용된 위치가 사용 중지됐으면 표시를 붙여 남긴다', async () => {
    const { user } = renderBar({
      appliedFilters: filters({ warehouse: '101', location: '108' }),
    });

    await user.click(screen.getByRole('button', { name: /^조건 더보기/ }));

    await waitFor(() =>
      expect(screen.getByLabelText('위치 검색')).toHaveTextContent(
        `합성 중지 위치 (SAMPLE-LOC-08)${messages.common.reference.inactiveSuffix}`,
      ),
    );
  });

  it('창고를 바꾸면 앞 창고의 위치 초안을 제거한다', async () => {
    locationWarehouseIds.length = 0;
    const { onSearch, user } = renderBar({
      appliedFilters: filters({ lotType: 'SAMPLE_MATERIAL', warehouse: '101', location: '102' }),
    });

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await pickWarehouse(user, 'SAMPLE-WH-09');
    await waitFor(() => expect(locationWarehouseIds).toContain('109'));
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onSearch).toHaveBeenCalledWith(
      expect.objectContaining({ warehouse: '109', location: '' }),
    );
  });

  it('같은 값의 새 적용 객체가 내려와도 작성 중인 LOT 번호를 지우지 않는다', async () => {
    const applied = filters({ lotType: 'SAMPLE_MATERIAL' });
    renderWithProviders(<AppliedProbe initial={applied} />, { fetch: locationFetch });
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('LOT 스캔'), '작성 중');
    await user.click(screen.getByRole('button', { name: '같은 적용' }));

    expect(screen.getByLabelText('LOT 스캔')).toHaveValue('작성 중');
  });

  it('적용값이 실제로 바뀌면 초안도 그 값으로 되돌린다', async () => {
    renderWithProviders(<AppliedProbe initial={filters({ lotType: 'SAMPLE_MATERIAL' })} />, {
      fetch: locationFetch,
    });
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('LOT 스캔'), '작성 중');
    await user.click(screen.getByRole('button', { name: '다른 적용' }));

    expect(screen.getByLabelText('LOT 스캔')).toHaveValue('적용값');
  });

  it('초기화는 처음 값에서는 없고, 바꾼 것이 생기면 나타나 누르면 상위에 한 번 알린다(C-6)', async () => {
    const { onReset, user } = renderBar();

    expect(screen.queryByRole('button', { name: '초기화' })).toBeNull();

    await user.type(screen.getByLabelText('LOT 스캔'), 'L');
    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onReset).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('LOT 스캔')).toHaveValue('');
  });

  it('「전체」로 한 번 조회한 것만으로는 「초기화」가 서지 않는다 — 유형 「전체」는 처음 값과 같다', () => {
    renderBar({ appliedFilters: filters({ lotType: 'ALL' }) });

    expect(screen.queryByRole('button', { name: '초기화' })).toBeNull();
  });
});

describe('LOT 현재 조회 조건 — 반제품 남은 수량(피처 018)', () => {
  const WIP_ONLY = messages.lotStatusHistory.lotFilter.wipRemainingOnly;

  it('US1-2 유형 반제품이면 체크가 켠 채로 보이고, 끄고 조회하면 wipRemainingOnly=false 를 넘긴다', async () => {
    const { onSearch, user } = renderBar({ appliedFilters: filters({ lotType: 'WIP' }) });

    const box = screen.getByRole('checkbox', { name: WIP_ONLY });
    expect(box).toBeChecked();
    await user.click(box);
    await user.click(
      screen.getByRole('button', { name: messages.lotStatusHistory.actions.search }),
    );

    expect(onSearch).toHaveBeenCalledWith(
      expect.objectContaining({ lotType: 'WIP', wipRemainingOnly: false }),
    );
  });

  it('US1-3 유형 전체 · 자재 · 제품이면 체크가 보이지 않는다', async () => {
    const { user } = renderBar();

    expect(screen.queryByRole('checkbox', { name: WIP_ONLY })).toBeNull();
    await choose(user, 'LOT 유형', '합성 자재');
    expect(screen.queryByRole('checkbox', { name: WIP_ONLY })).toBeNull();
    await choose(user, 'LOT 유형', '합성 반제품');
    expect(screen.getByRole('checkbox', { name: WIP_ONLY })).toBeChecked();
  });

  it('주소에서 끈 채로 들어오면 체크가 꺼져 있다', () => {
    renderBar({ appliedFilters: filters({ lotType: 'WIP', wipRemainingOnly: false }) });

    expect(screen.getByRole('checkbox', { name: WIP_ONLY })).not.toBeChecked();
  });
});
