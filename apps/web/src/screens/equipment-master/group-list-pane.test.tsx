import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { LookupSource } from '../../patterns/lookup-display';
import { defaultGroupFilters } from './code-options';
import { groupItems, makeGroup, plantItems } from './fixtures';
import { GroupListPane } from './group-list-pane';
import { buildGroupRows } from './group-tree';
import type { GroupFilters, LookupEntry } from './types';

const t = messages.equipmentMaster;

const plantEntries: LookupEntry[] = plantItems.map((plant) => ({
  value: String(plant.plantId),
  label: plant.plantName,
  isActive: plant.isActive,
}));
const plants: LookupSource<LookupEntry> = {
  entries: plantEntries,
  isError: false,
  isLoading: false,
};

const ALL_EXPANDED: ReadonlySet<number> = new Set([101]);

const renderPane = (overrides: Partial<Parameters<typeof GroupListPane>[0]> = {}) => {
  const onApplyFilters = vi.fn();
  const onToggleExpand = vi.fn();
  const onSelect = vi.fn();
  const onAddGroup = vi.fn();

  render(
    <GroupListPane
      rows={buildGroupRows(groupItems, ALL_EXPANDED)}
      isLoading={false}
      appliedFilters={defaultGroupFilters}
      onApplyFilters={onApplyFilters}
      plantOptions={plantEntries
        .filter((entry) => entry.isActive)
        .map((entry) => ({ value: entry.value, label: entry.label }))}
      plants={plants}
      expandedIds={ALL_EXPANDED}
      onToggleExpand={onToggleExpand}
      selectedGroupId={null}
      onSelect={onSelect}
      onUnselect={vi.fn()}
      onAddGroup={onAddGroup}
      pageMeta={{ page: 1, size: 20, total: groupItems.length }}
      onChangePage={vi.fn()}
      onChangePageSize={vi.fn()}
      loadError={null}
      {...overrides}
    />,
  );

  return { onApplyFilters, onToggleExpand, onSelect, onAddGroup };
};

const treeCellOf = (code: string): Element | null | undefined =>
  screen.getByRole('button', { name: code }).closest('tr')?.querySelector('.tree-toggle');

describe('GroupListPane', () => {
  it('설비 그룹을 계층 순서로 렌더한다', () => {
    renderPane();

    const codeCells = screen
      .getAllByRole('button')
      .filter((node) => node.classList.contains('row-pick'))
      .map((node) => node.getAttribute('aria-label'));

    expect(codeCells).toEqual(['GRP-A', 'GRP-A-01', 'GRP-A-02', 'GRP-B']);
  });

  it('라인마다 이어진 품목 수를 보인다', () => {
    renderPane({
      rows: buildGroupRows([makeGroup(401, 'OP2', { itemCount: 4 })], new Set()),
    });

    const row = screen.getByRole('button', { name: 'OP2' }).closest('tr');
    expect(screen.getByRole('columnheader', { name: t.fields.itemCount })).toBeInTheDocument();
    expect(row).toHaveTextContent('4');
  });

  it('하위 그룹은 깊이만큼 들여쓴다', () => {
    renderPane();

    const child = treeCellOf('GRP-A-01');
    const root = treeCellOf('GRP-A');

    expect(root).toHaveAttribute('data-depth', '0');
    expect(child).toHaveAttribute('data-depth', '1');
    expect(root).toHaveStyle({ paddingLeft: '0px' });
    expect(child).toHaveStyle({ paddingLeft: '20px' });
  });

  it('하위가 있는 그룹에만 접기 버튼이 붙는다', () => {
    renderPane();

    expect(screen.getByRole('button', { name: t.groupTable.collapse })).toBeInTheDocument();
    const leafRow = treeCellOf('GRP-B');
    expect(leafRow).not.toBeNull();
    expect(
      within(leafRow as HTMLElement).queryByRole('button', { name: t.groupTable.expand }),
    ).toBeNull();
  });

  it('접기 버튼을 누르면 그 그룹 식별자로 onToggleExpand를 부른다', async () => {
    const user = userEvent.setup();
    const { onToggleExpand } = renderPane();

    await user.click(screen.getByRole('button', { name: t.groupTable.collapse }));

    expect(onToggleExpand).toHaveBeenCalledWith(101);
  });

  it('접힌 그룹의 버튼 이름은 「펼치기」다', () => {
    renderPane({ expandedIds: new Set(), rows: buildGroupRows(groupItems, new Set()) });

    expect(screen.getByRole('button', { name: t.groupTable.expand })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.groupTable.collapse })).toBeNull();
  });

  it('코드 셀을 누르면 해당 그룹 식별자로 onSelect를 부른다', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderPane();

    await user.click(screen.getByText('GRP-A-01'));

    expect(onSelect).toHaveBeenCalledWith(111);
  });

  it('고르기 단추를 누르면 해당 그룹 식별자로 onSelect를 부른다', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderPane();

    await user.click(screen.getByRole('button', { name: 'GRP-A-01' }));

    expect(onSelect).toHaveBeenCalledWith(111);
  });

  it('접기 단추는 줄을 고르지 않는다', async () => {
    const user = userEvent.setup();
    const { onSelect, onToggleExpand } = renderPane();

    await user.click(screen.getByRole('button', { name: t.groupTable.collapse }));

    expect(onToggleExpand).toHaveBeenCalledWith(101);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('선택된 그룹의 코드 셀에 aria-current가 붙는다', () => {
    renderPane({ selectedGroupId: 111 });

    expect(screen.getByRole('button', { name: 'GRP-A-01' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('button', { name: 'GRP-A' })).not.toHaveAttribute('aria-current');
  });

  it('그룹유형 열에 계약 값의 표시명을 보인다', () => {
    renderPane({
      rows: buildGroupRows([makeGroup(301, 'GRP-T', { groupTypeCode: 'WORK_AREA' })], new Set()),
    });

    expect(screen.getByRole('columnheader', { name: t.fields.groupType })).toBeInTheDocument();
    expect(screen.getByText(t.groupTypes.WORK_AREA)).toBeInTheDocument();
  });

  it('공장 이름을 푼다', () => {
    renderPane();

    expect(screen.getAllByText('제1공장')).not.toHaveLength(0);
    expect(screen.getByText('제2공장')).toBeInTheDocument();
  });

  it('로딩 중에는 표 대신 스켈레톤을 낸다', () => {
    renderPane({ isLoading: true, rows: [] });

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: t.loading.groups })).toBeInTheDocument();
  });

  it('조회 실패 표시가 있으면 표도 빈 상태도 내지 않는다', () => {
    renderPane({ rows: [], loadError: <p>조회에 실패했습니다</p> });

    expect(screen.getByText('조회에 실패했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.groupNoneTitle)).toBeNull();
  });

  it('결과가 없어도 필터 바는 감추지 않는다', () => {
    renderPane({ rows: [] });

    expect(screen.getByLabelText(t.filters.searchLabel)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: messages.common.search })).toBeInTheDocument();
  });

  it('기본 조건에서 결과 0건이면 「아직 등록된 것이 없다」와 등록 액션을 낸다', async () => {
    const user = userEvent.setup();
    const { onAddGroup } = renderPane({ rows: [] });

    expect(screen.getByText(t.empty.groupNoneTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.groupNoMatchTitle)).toBeNull();

    await user.click(screen.getByRole('button', { name: t.actions.addGroup }));

    expect(onAddGroup).toHaveBeenCalledTimes(1);
  });

  it('조건을 적용한 결과 0건은 다른 문구를 내고 초기화로 되돌릴 수 있다', async () => {
    const user = userEvent.setup();
    const applied: GroupFilters = { ...defaultGroupFilters, q: 'ZZZ' };
    const { onApplyFilters } = renderPane({ rows: [], appliedFilters: applied });

    expect(screen.getByText(t.empty.groupNoMatchTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.groupNoneTitle)).toBeNull();

    const emptyReset = screen.getAllByRole('button', { name: messages.common.reset });
    expect(emptyReset).toHaveLength(2);
    await user.click(emptyReset[1] as HTMLElement);

    expect(onApplyFilters).toHaveBeenCalledWith(defaultGroupFilters);
  });

  it('검색어를 치는 동안에는 조건을 적용하지 않는다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.type(screen.getByLabelText(t.filters.searchLabel), 'GRP');

    expect(onApplyFilters).not.toHaveBeenCalled();
  });

  it('조회를 누르면 편집한 조건을 적용한다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.type(screen.getByLabelText(t.filters.searchLabel), 'GRP');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onApplyFilters).toHaveBeenCalledWith({ ...defaultGroupFilters, q: 'GRP' });
  });

  it('미사용 포함은 누른 즉시 적용한다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.click(screen.getByRole('checkbox', { name: messages.common.includeInactive }));

    expect(onApplyFilters).toHaveBeenCalledWith({ ...defaultGroupFilters, includeInactive: true });
  });

  it('조건 칩을 세우지 않는다 — 걸린 조건은 칸이 말한다', () => {
    const applied: GroupFilters = { q: 'GRP', plantId: '12', includeInactive: true };
    renderPane({ appliedFilters: applied });

    expect(screen.queryByRole('button', { name: /조건 제거$/ })).toBeNull();
    expect(screen.getByLabelText(t.filters.searchLabel)).toHaveValue('GRP');
    expect(screen.getByRole('checkbox', { name: messages.common.includeInactive })).toBeChecked();
  });

  it('초기화는 처음 값과 달라진 것이 있을 때만 보인다', async () => {
    const user = userEvent.setup();
    renderPane();

    expect(screen.queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.type(screen.getByLabelText(t.filters.searchLabel), 'G');

    expect(screen.getByRole('button', { name: messages.common.reset })).toBeVisible();
  });

  it('초기화는 조건을 기본값으로 되돌린다', async () => {
    const user = userEvent.setup();
    const applied: GroupFilters = { q: 'GRP', plantId: '11', includeInactive: true };
    const { onApplyFilters } = renderPane({ appliedFilters: applied });

    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    expect(onApplyFilters).toHaveBeenCalledWith(defaultGroupFilters);
  });

  it('목록에 담당 부서 열을 두지 않는다', () => {
    renderPane({
      rows: buildGroupRows(
        [{ ...makeGroup(101, 'GRP-A'), departmentName: '생산1팀' } as never],
        ALL_EXPANDED,
      ),
    });

    expect(screen.queryByRole('columnheader', { name: t.fields.department })).toBeNull();
    expect(screen.queryByRole('cell', { name: '생산1팀' })).toBeNull();
  });
});
