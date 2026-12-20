import { AlertBanner } from '@crefle/web-ui';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { locationFixtures } from './fixtures';
import { LocationPane } from './location-pane';
import { buildLocationRows } from '../../patterns/location-tree';

const expandedIds = new Set([2001, 2002]);
const rows = buildLocationRows(locationFixtures, expandedIds);

const renderPane = (overrides: Partial<Parameters<typeof LocationPane>[0]> = {}) => {
  const onToggleExpand = vi.fn();
  const onSelectionChange = vi.fn();
  const onFilterTextChange = vi.fn();
  const onAddChild = vi.fn();
  const onEdit = vi.fn();
  const onCollapseAll = vi.fn();
  const onExpandAll = vi.fn();
  const onPrintLabels = vi.fn();

  render(
    <LocationPane
      rows={rows}
      isLoading={false}
      expandedIds={expandedIds}
      onToggleExpand={onToggleExpand}
      onCollapseAll={onCollapseAll}
      onExpandAll={onExpandAll}
      selectedIds={[]}
      onSelectionChange={onSelectionChange}
      filterText=""
      onFilterTextChange={onFilterTextChange}
      canAddRoot
      addRootDisabledReason="Location을 추가할 수 없습니다."
      canAddChild={false}
      onAddChild={onAddChild}
      canPrintLabels={false}
      isPrintingLabels={false}
      onPrintLabels={onPrintLabels}
      onEdit={onEdit}
      actionBanner={null}
      loadError={null}
      {...overrides}
    />,
  );

  return {
    onToggleExpand,
    onSelectionChange,
    onFilterTextChange,
    onAddChild,
    onEdit,
    onCollapseAll,
    onExpandAll,
    onPrintLabels,
  };
};

describe('LocationPane', () => {
  it('계층을 들여쓰기 depth와 함께 렌더한다', () => {
    renderPane();

    expect(screen.getByRole('button', { name: 'A-01' }).closest('.tree-toggle')).toHaveAttribute(
      'data-depth',
      '0',
    );
    expect(screen.getByRole('button', { name: 'A-01-01' }).closest('.tree-toggle')).toHaveAttribute(
      'data-depth',
      '1',
    );
    expect(
      screen.getByRole('button', { name: 'A-01-01-01' }).closest('.tree-toggle'),
    ).toHaveAttribute('data-depth', '2');
    expect(screen.getByRole('button', { name: 'B-01' }).closest('.tree-toggle')).toHaveAttribute(
      'data-depth',
      '0',
    );
  });

  it('단계는 서버 값을 이름으로, 비어 오면 줄표로 보인다', () => {
    const [zone, rack] = locationFixtures;
    if (zone === undefined || rack === undefined) throw new Error('fixture');
    const leveled = [
      { ...zone, locationLevelCode: 'ZONE' as const },
      { ...rack, locationLevelCode: null },
    ];
    renderPane({ rows: buildLocationRows(leveled, expandedIds) });

    expect(screen.getByRole('cell', { name: '구역' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '—' })).toBeInTheDocument();
  });

  it('서버가 만든 위치의 단계 칸은 역할 이름(창고 전체 · 적치 대기)이다', () => {
    const [zone] = locationFixtures;
    if (zone === undefined) throw new Error('fixture');
    const system = [
      {
        ...zone,
        locationId: 2901,
        locationCode: 'SYS-WHOLE',
        locationLevelCode: 'ZONE' as const,
        systemRoleCode: 'WAREHOUSE_WHOLE' as const,
      },
      {
        ...zone,
        locationId: 2902,
        locationCode: 'SYS-STAGING',
        locationLevelCode: 'ZONE' as const,
        systemRoleCode: 'PUTAWAY_STAGING' as const,
      },
    ];
    renderPane({ rows: buildLocationRows(system, new Set()) });

    expect(screen.getByRole('cell', { name: '창고 전체' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '적치 대기' })).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: '구역' })).not.toBeInTheDocument();
  });

  it('접기·펴기 버튼에 상태에 맞는 접근성 이름이 있다', () => {
    renderPane();

    expect(screen.getAllByRole('button', { name: '하위 접기' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: '하위 펼치기' })).not.toBeInTheDocument();
  });

  it('접힌 노드의 토글은 펼치기 이름을 낸다', () => {
    const collapsedRows = buildLocationRows(locationFixtures, new Set());
    renderPane({ rows: collapsedRows, expandedIds: new Set() });

    expect(screen.getAllByRole('button', { name: '하위 펼치기' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: '하위 접기' })).not.toBeInTheDocument();
  });

  it('접기 버튼을 누르면 해당 locationId로 onToggleExpand를 부른다', async () => {
    const user = userEvent.setup();
    const collapsedRows = buildLocationRows(locationFixtures, new Set());
    const { onToggleExpand } = renderPane({ rows: collapsedRows, expandedIds: new Set() });

    await user.click(screen.getByRole('button', { name: '하위 펼치기' }));

    expect(onToggleExpand).toHaveBeenCalledWith(2001);
  });

  it('코드 셀을 누르면 그 Location으로 onEdit을 부른다', async () => {
    const user = userEvent.setup();
    const { onEdit } = renderPane();

    await user.click(screen.getByRole('button', { name: 'A-01-01' }));

    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ locationId: 2002 }));
  });

  it('고른 것이 없으면 선택 막대 대신 위치 수 줄이 있고 랙 추가 · 라벨 출력 단추가 없다', () => {
    renderPane({ selectedIds: [], countText: '전체 6 · 구역 2' });

    expect(screen.queryByRole('toolbar', { name: '선택한 위치' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('위치 수')).toHaveTextContent('전체 6 · 구역 2');
    expect(screen.queryByRole('button', { name: '랙 추가' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '라벨 출력' })).not.toBeInTheDocument();
  });

  it('구역 하나를 고르면 막대에 고른 수 · 랙 추가가 있고, 누르면 onAddChild를 부른다', async () => {
    const user = userEvent.setup();
    const { onAddChild } = renderPane({ selectedIds: ['2001'], canAddChild: true });

    const bar = screen.getByRole('toolbar', { name: '선택한 위치' });
    expect(within(bar).getByText('1개 선택됨')).toBeInTheDocument();
    expect(screen.queryByLabelText('위치 수')).not.toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: '랙 추가' }));
    expect(onAddChild).toHaveBeenCalledTimes(1);
  });

  it('구역이 아니거나 여럿을 고르면 랙 추가가 막대에 없다', () => {
    renderPane({ selectedIds: ['2001', '2004'], canAddChild: false });

    const bar = screen.getByRole('toolbar', { name: '선택한 위치' });
    expect(within(bar).getByText('2개 선택됨')).toBeInTheDocument();
    expect(within(bar).queryByRole('button', { name: '랙 추가' })).not.toBeInTheDocument();
  });

  it('낼 라벨이 있으면 막대의 라벨 출력이 onPrintLabels를 부르고, 선택 해제는 고른 것을 비운다', async () => {
    const user = userEvent.setup();
    const { onPrintLabels, onSelectionChange } = renderPane({
      selectedIds: ['2004'],
      canPrintLabels: true,
    });

    const bar = screen.getByRole('toolbar', { name: '선택한 위치' });
    await user.click(within(bar).getByRole('button', { name: '라벨 출력' }));
    expect(onPrintLabels).toHaveBeenCalledTimes(1);
    await user.click(within(bar).getByRole('button', { name: '선택 해제' }));
    expect(onSelectionChange).toHaveBeenCalledWith([]);
  });

  it('낼 라벨이 없으면 막대에 라벨 출력이 없다', () => {
    renderPane({ selectedIds: ['2001'], canPrintLabels: false });

    expect(
      within(screen.getByRole('toolbar', { name: '선택한 위치' })).queryByRole('button', {
        name: '라벨 출력',
      }),
    ).not.toBeInTheDocument();
  });

  it('라벨 이미지 생성 단추와 선택 안내가 없다 — 라벨은 위치를 눌러 연 창에서 본다', () => {
    renderPane();

    expect(screen.queryByRole('button', { name: '라벨 이미지 생성' })).not.toBeInTheDocument();
    expect(screen.queryByText('Location을 하나 이상 선택해 주세요.')).not.toBeInTheDocument();
  });

  it('검색 입력은 서버 조회를 갱신하도록 상위에 전달한다', async () => {
    const user = userEvent.setup();
    const { onFilterTextChange } = renderPane();

    await user.type(screen.getByLabelText('Location 검색'), 'B-01');

    expect(onFilterTextChange).toHaveBeenCalled();
  });

  it('검색칸은 제목 없이 접근명만 둔다', () => {
    renderPane();

    expect(screen.getByRole('searchbox', { name: 'Location 검색' })).toBeInTheDocument();
    expect(screen.queryByText('Location 검색')).not.toBeInTheDocument();
  });

  it('전체 접기 · 펼치기는 펼친 것이 있는지에 따라 바뀐다', async () => {
    const user = userEvent.setup();
    const { onCollapseAll } = renderPane();

    await user.click(screen.getByRole('button', { name: '전체 접기' }));
    expect(onCollapseAll).toHaveBeenCalledTimes(1);
  });

  it('로딩 중에는 표 대신 스켈레톤을 낸다', () => {
    renderPane({ isLoading: true, rows: [] });

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Location을 불러오는 중' })).toBeInTheDocument();
  });

  it('등록된 것이 없을 때와 조건에 안 맞을 때의 빈 상태 문구가 다르다', () => {
    renderPane({ rows: [] });
    expect(screen.getByText('등록된 Location이 없습니다')).toBeInTheDocument();

    renderPane({ rows: [], filterText: '없는코드' });
    expect(screen.getByText('조건에 맞는 Location이 없습니다')).toBeInTheDocument();
  });

  it('loadError가 있으면 표와 빈 상태 대신 그것을 낸다', () => {
    renderPane({
      rows: [],
      loadError: <AlertBanner variant="error" title="목록을 불러오지 못했습니다" />,
    });

    expect(screen.getByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('등록된 Location이 없습니다')).not.toBeInTheDocument();
  });

  it('loadError가 있어도 추가 단추는 남는다', () => {
    renderPane({
      rows: [],
      loadError: <AlertBanner variant="error" title="실패" />,
      canBulkCreate: true,
    });

    expect(screen.getByRole('button', { name: /Location 추가/u })).toBeInTheDocument();
  });

  it('등록할 수 있으면 빈 상태가 [Location 추가]를 안내한다', () => {
    renderPane({ rows: [] });

    expect(screen.getByText('Location 추가를 눌러 등록해 주세요.')).toBeInTheDocument();
  });

  it('추가가 막혀 있으면 빈 상태가 추가를 권하지 않고 사유를 보인다', () => {
    const reason = 'Location 계층을 불러온 뒤 추가할 수 있습니다.';
    renderPane({ rows: [], canAddRoot: false, addRootDisabledReason: reason, canBulkCreate: true });

    expect(screen.queryByText('Location 추가를 눌러 등록해 주세요.')).not.toBeInTheDocument();
    expect(screen.getAllByText(reason).length).toBeGreaterThan(0);
  });

  describe('쪽 나눔(성능 점검 상-4)', () => {
    const many = Array.from({ length: 150 }, (_, index) => ({
      ...locationFixtures[0]!,
      locationId: 9000 + index,
      locationCode: `Z-${String(index).padStart(3, '0')}`,
      parentLocationId: null,
      isLeaf: true,
    }));
    const manyRows = buildLocationRows(many, new Set());
    const shownCodes = () =>
      screen.queryAllByRole('button', { name: /^Z-\d{3}$/ }).map((button) => button.textContent);

    it('100줄씩 그리고 다음 쪽에서 나머지를 그린다', async () => {
      const user = userEvent.setup();
      renderPane({ rows: manyRows, expandedIds: new Set() });

      expect(shownCodes()).toHaveLength(100);
      await user.click(screen.getByRole('button', { name: '다음' }));
      expect(shownCodes()).toHaveLength(50);
      expect(shownCodes()[0]).toBe('Z-100');
    });

    it('머리 체크는 이 쪽 줄만 더하고, 다른 쪽에서 고른 줄은 남긴다', async () => {
      const user = userEvent.setup();
      const { onSelectionChange } = renderPane({
        rows: manyRows,
        expandedIds: new Set(),
        selectedIds: ['9000'],
      });

      await user.click(screen.getByRole('button', { name: '다음' }));
      await user.click(screen.getByRole('checkbox', { name: '전체 선택' }));

      const next = onSelectionChange.mock.calls.at(-1)?.[0] as string[];
      expect(next).toHaveLength(51);
      expect(next).toContain('9000');
      expect(next).toContain('9149');
    });

    it('줄이 100줄 이하면 쪽 이동을 두지 않는다', () => {
      renderPane();

      expect(screen.queryByRole('button', { name: '다음' })).toBeNull();
    });
  });
});

describe('말단 위치 엑셀 단추', () => {
  it('누르면 내려받기를 부른다', async () => {
    const onExport = vi.fn();
    renderPane({ onExport, exportCount: 3 });

    await userEvent.click(screen.getByRole('button', { name: '엑셀 다운로드' }));

    expect(onExport).toHaveBeenCalledTimes(1);
  });

  it('말단 위치가 없으면 막고 까닭을 알린다', () => {
    renderPane({ onExport: vi.fn(), exportCount: 0 });

    const button = screen.getByRole('button', { name: '엑셀 다운로드' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('내려받을 적치 위치가 없습니다');
  });

  it('내려받기를 넘기지 않으면 단추를 두지 않는다', () => {
    renderPane();

    expect(screen.queryByRole('button', { name: '엑셀 다운로드' })).not.toBeInTheDocument();
  });
});
