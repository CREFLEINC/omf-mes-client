import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { defaultWarehouseFilters } from './code-options';
import { lookupFixtures, plantFixtures, warehouseFixtures } from './fixtures';
import type { LookupSources } from './types';
import { WarehouseListPane } from './warehouse-list-pane';

const plantSource: LookupSources['plants'] = {
  entries: plantFixtures.map((plant) => ({
    value: String(plant.plantId),
    label: plant.plantName,
    isActive: plant.isActive,
  })),
  isError: false,
  isLoading: false,
};

const renderPane = (overrides: Partial<Parameters<typeof WarehouseListPane>[0]> = {}) => {
  const onApplyFilters = vi.fn();
  const onSelect = vi.fn();

  render(
    <WarehouseListPane
      items={warehouseFixtures}
      isLoading={false}
      appliedFilters={defaultWarehouseFilters}
      onApplyFilters={onApplyFilters}
      selectedWarehouseId={null}
      onSelect={onSelect}
      loadError={null}
      warehouseTypeOptions={lookupFixtures.warehouseTypes}
      plants={plantSource}
      {...overrides}
    />,
  );

  return { onApplyFilters, onSelect };
};

describe('WarehouseListPane', () => {
  it('코드 셀을 누르면 해당 warehouseId로 onSelect를 부른다', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderPane();

    await user.click(screen.getByRole('button', { name: 'WH-02' }));

    expect(onSelect).toHaveBeenCalledWith(1002);
  });

  it('창고명 칸을 눌러도 그 줄의 warehouseId로 onSelect를 부른다', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderPane();

    await user.click(screen.getByText('1공장 자재창고'));

    expect(onSelect).toHaveBeenCalledWith(1001);
  });
});
