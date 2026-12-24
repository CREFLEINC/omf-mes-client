import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { LookupSource } from '../../patterns/lookup-display';
import { defaultGroupFilters } from './code-options';
import { groupItems, plantItems } from './fixtures';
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

describe('GroupListPane', () => {
  it('접기 버튼을 누르면 그 그룹 식별자로 onToggleExpand를 부른다', async () => {
    const user = userEvent.setup();
    const { onToggleExpand } = renderPane();

    await user.click(screen.getByRole('button', { name: t.groupTable.collapse }));

    expect(onToggleExpand).toHaveBeenCalledWith(101);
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

  it('초기화는 조건을 기본값으로 되돌린다', async () => {
    const user = userEvent.setup();
    const applied: GroupFilters = { q: 'GRP', plantId: '11', includeInactive: true };
    const { onApplyFilters } = renderPane({ appliedFilters: applied });

    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    expect(onApplyFilters).toHaveBeenCalledWith(defaultGroupFilters);
  });
});
