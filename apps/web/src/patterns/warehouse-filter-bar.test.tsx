import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  defaultWarehouseFilters,
  type WarehouseFilters,
  WarehouseFilterBar,
} from './warehouse-filter-bar';

const lookupFixtures = {
  plants: [
    { value: '11', label: '1공장' },
    { value: '12', label: '2공장' },
  ],
  warehouseTypes: [
    { value: 'MATERIAL', label: '자재' },
    { value: 'PRODUCT', label: '제품' },
    { value: 'GENERAL', label: '일반' },
  ],
};

const renderPane = (overrides: Partial<Parameters<typeof WarehouseFilterBar>[0]> = {}) => {
  const onApplyFilters = vi.fn();

  render(
    <WarehouseFilterBar
      appliedFilters={defaultWarehouseFilters}
      onApplyFilters={onApplyFilters}
      warehouseTypeOptions={lookupFixtures.warehouseTypes}
      plantOptions={lookupFixtures.plants}
      {...overrides}
    />,
  );

  return { onApplyFilters };
};

describe('WarehouseFilterBar', () => {
  it('검색어는 입력이 멈추면 한 번만 적용한다 — 글자마다 부르지 않는다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.type(screen.getByLabelText('창고 검색'), 'WH-0');
    expect(onApplyFilters).not.toHaveBeenCalled();

    await waitFor(() =>
      expect(onApplyFilters).toHaveBeenCalledWith({ ...defaultWarehouseFilters, q: 'WH-0' }),
    );
    expect(onApplyFilters).toHaveBeenCalledTimes(1);
  });

  it('Enter 는 기다리지 않고 바로 적용한다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.type(screen.getByLabelText('창고 검색'), 'WH{Enter}');

    expect(onApplyFilters).toHaveBeenCalledWith({ ...defaultWarehouseFilters, q: 'WH' });
  });

  it('초기화 단추 대신 검색칸의 X 가 검색어만 비우고 바로 다시 조회한다', async () => {
    const user = userEvent.setup();
    const applied: WarehouseFilters = {
      q: 'WH',
      plantId: '12',
      warehouseTypeCode: 'MATERIAL',
      includeInactive: true,
    };
    const { onApplyFilters } = renderPane({ appliedFilters: applied });

    expect(screen.queryByRole('button', { name: '초기화' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '지우기' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ ...applied, q: '' });
  });

  it('미사용 포함은 변경 즉시 적용한다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      ...defaultWarehouseFilters,
      includeInactive: true,
    });
  });

  it('공장은 고르는 즉시 적용한다 — [조회] 없이 plantId 로 onApplyFilters 를 부른다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.click(screen.getByRole('combobox', { name: '공장' }));
    await user.click(screen.getByRole('option', { name: '2공장' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ ...defaultWarehouseFilters, plantId: '12' });
  });
});
