import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { defaultEquipmentFilters } from './code-options';
import { EquipmentListPane } from './equipment-list-pane';
import { equipmentItems } from './fixtures';
import type { EquipmentFilters } from './types';

const t = messages.equipmentMaster;

const renderPane = (overrides: Partial<Parameters<typeof EquipmentListPane>[0]> = {}) => {
  const onApplyFilters = vi.fn();
  const onAdd = vi.fn();
  const onSelect = vi.fn();
  const typeOptions = [
    { value: 'INJECTION_MOLDING', label: '사출기' },
    { value: 'PRESS', label: '프레스' },
    { value: 'WATER_HEATER', label: '온수기' },
  ];

  render(
    <EquipmentListPane
      items={equipmentItems}
      isLoading={false}
      appliedFilters={defaultEquipmentFilters}
      onApplyFilters={onApplyFilters}
      statusOptions={[]}
      onAdd={onAdd}
      selectedId={null}
      onSelect={onSelect}
      onUnselect={vi.fn()}
      pageMeta={{ page: 1, size: 20, total: equipmentItems.length }}
      onChangePage={vi.fn()}
      onChangePageSize={vi.fn()}
      typeOptions={typeOptions}
      lineOptions={[{ value: '101', label: '프레스라인 A' }]}
      loadError={null}
      {...overrides}
    />,
  );

  return { onApplyFilters, onAdd, onSelect };
};

describe('EquipmentListPane', () => {
  it('생산라인 조건은 모아 두었다가 조회를 누르면 나간다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.click(screen.getByRole('combobox', { name: t.fields.line }));
    await user.click(screen.getByRole('option', { name: '프레스라인 A' }));
    expect(onApplyFilters).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      ...defaultEquipmentFilters,
      productionLineId: '101',
    });
  });

  it('코드 셀을 누르면 그 설비를 고른다', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderPane();

    await user.click(screen.getByRole('button', { name: 'EQ-02' }));

    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ equipmentId: 2002 }));
  });

  it('빈 상태에서 등록으로 갈 수 있다', async () => {
    const user = userEvent.setup();
    const { onAdd } = renderPane({ items: [] });

    const buttons = screen.getAllByRole('button', { name: '설비 추가' });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0] as HTMLElement);

    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('조건을 적용한 결과 0건은 다른 문구를 내고 초기화로 되돌릴 수 있다', async () => {
    const user = userEvent.setup();
    const applied: EquipmentFilters = { ...defaultEquipmentFilters, q: 'ZZZ' };
    const { onApplyFilters } = renderPane({ items: [], appliedFilters: applied });

    expect(screen.getByText(t.empty.equipmentNoMatchTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.equipmentNoneTitle)).toBeNull();

    const resets = screen.getAllByRole('button', { name: messages.common.reset });
    await user.click(resets[1] as HTMLElement);

    expect(onApplyFilters).toHaveBeenCalledWith(defaultEquipmentFilters);
  });

  it('검색어를 치는 동안에는 조건을 적용하지 않는다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.type(screen.getByLabelText(t.equipmentFilters.searchLabel), 'EQ');

    expect(onApplyFilters).not.toHaveBeenCalled();
  });

  it('조회를 누르면 편집한 조건을 적용한다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.type(screen.getByLabelText(t.equipmentFilters.searchLabel), 'EQ');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onApplyFilters).toHaveBeenCalledWith({ ...defaultEquipmentFilters, q: 'EQ' });
  });

  it.each([
    [messages.common.includeInactive, 'includeInactive'],
    [t.equipmentFilters.includeDisposed, 'includeDisposed'],
  ] as const)('%s 는 누른 즉시 적용한다', async (label, field) => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.click(screen.getByRole('checkbox', { name: label }));

    expect(onApplyFilters).toHaveBeenCalledWith({ ...defaultEquipmentFilters, [field]: true });
  });

  it('접힌 체크칸에 걸린 조건만 칩이 되고 × 가 그 조건만 푼다', async () => {
    const user = userEvent.setup();
    const applied: EquipmentFilters = {
      q: 'EQ',
      equipmentTypeCode: 'PRESS',
      productionLineId: '',
      calibrationRequired: false,
      includeInactive: true,
      includeDisposed: true,
    };
    const { onApplyFilters } = renderPane({ appliedFilters: applied });

    expect(screen.getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(2);

    await user.click(
      screen.getByRole('button', { name: t.equipmentFilters.chipRemoveIncludeDisposed }),
    );

    expect(onApplyFilters).toHaveBeenCalledWith({ ...applied, includeDisposed: false });
  });
});
