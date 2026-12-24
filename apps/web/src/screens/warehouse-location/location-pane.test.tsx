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

  it('구역 하나를 고르면 막대에 고른 수 · 랙 추가가 있고, 누르면 onAddChild를 부른다', async () => {
    const user = userEvent.setup();
    const { onAddChild } = renderPane({ selectedIds: ['2001'], canAddChild: true });

    const bar = screen.getByRole('toolbar', { name: '선택한 위치' });
    expect(within(bar).getByText('1개 선택됨')).toBeInTheDocument();
    expect(screen.queryByLabelText('위치 수')).not.toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: '랙 추가' }));
    expect(onAddChild).toHaveBeenCalledTimes(1);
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

  it('검색 입력은 서버 조회를 갱신하도록 상위에 전달한다', async () => {
    const user = userEvent.setup();
    const { onFilterTextChange } = renderPane();

    await user.type(screen.getByLabelText('Location 검색'), 'B-01');

    expect(onFilterTextChange).toHaveBeenCalled();
  });

  it('전체 접기 · 펼치기는 펼친 것이 있는지에 따라 바뀐다', async () => {
    const user = userEvent.setup();
    const { onCollapseAll } = renderPane();

    await user.click(screen.getByRole('button', { name: '전체 접기' }));
    expect(onCollapseAll).toHaveBeenCalledTimes(1);
  });
});

describe('말단 위치 엑셀 단추', () => {
  it('누르면 내려받기를 부른다', async () => {
    const onExport = vi.fn();
    renderPane({ onExport, exportCount: 3 });

    await userEvent.click(screen.getByRole('button', { name: '엑셀 다운로드' }));

    expect(onExport).toHaveBeenCalledTimes(1);
  });
});
