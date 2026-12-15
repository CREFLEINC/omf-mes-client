import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import {
  areaOf,
  homeAreas,
  isAreaForWarehouse,
  splitByWarehouse,
  visibleScreens,
} from './home-menu';
import { HomeAreaScreen } from './shell-home';

const warehouseState = vi.hoisted(() => ({
  current: { name: '자재창고', typeCode: 'MATERIAL' } as { name: string; typeCode?: string },
}));

vi.mock('./work-counts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./work-counts')>()),
  useWorkCounts: () => ({ putaway: 0, shipmentPicking: 2, productionIssue: 0 }),
  useTerminalWarehouse: () => warehouseState.current,
}));

const pathsOf = (screens: readonly { to: string }[]) => screens.map((each) => each.to);

describe('창고 유형에 맞는 작업만 펼친다', () => {
  const warehouseArea = areaOf('warehouse')!;

  it('자재창고면 창고 업무에서 반납 입고 · 생산창고 입고를 접는다', () => {
    const { main, other } = splitByWarehouse(
      visibleScreens(warehouseArea, { typeCode: 'MATERIAL' }),
      'MATERIAL',
    );

    expect(pathsOf(main)).toContain('/putaway');
    expect(pathsOf(main)).toContain('/material-picking');
    expect(pathsOf(main)).toContain('/stock-transfer');
    expect(pathsOf(other)).toEqual(['/material-return', '/shopfloor-receipt']);
  });

  it('생산창고면 적치 · 자재 출고를 접고 반납 입고 · 생산창고 입고 · 생산창고 출고를 펼친다', () => {
    const { main, other } = splitByWarehouse(
      visibleScreens(warehouseArea, { typeCode: 'PRODUCTION' }),
      'PRODUCTION',
    );

    expect(pathsOf(main)).toEqual(
      expect.arrayContaining(['/material-return', '/production-issue', '/shopfloor-receipt']),
    );
    expect(pathsOf(other)).toEqual(['/putaway', '/putaway-history', '/material-picking']);
  });

  it('창고 유형을 모르면 아무것도 접지 않는다', () => {
    const screens = visibleScreens(warehouseArea, undefined);

    expect(splitByWarehouse(screens, undefined)).toEqual({ main: screens, other: [] });
  });

  it('업무 묶음은 맞는 작업이 하나라도 있으면 펼치고, 없으면 접는다', () => {
    const shown = (typeCode: string) =>
      homeAreas.filter((area) => isAreaForWarehouse(area, { typeCode })).map((area) => area.id);

    expect(shown('MATERIAL')).toEqual(['inbound', 'warehouse']);
    expect(shown('PRODUCT')).toEqual(['inbound', 'warehouse', 'shipping']);
    expect(shown('PRODUCTION')).toEqual(['warehouse']);
  });

  it('업무 화면은 맞는 작업 뒤에 「다른 작업 n개」를 두고, 누르면 접힌 작업이 나온다', async () => {
    const user = userEvent.setup();
    warehouseState.current = { name: '자재창고', typeCode: 'MATERIAL' };
    render(
      <MemoryRouter initialEntries={['/screens/warehouse']}>
        <Routes>
          <Route path="/screens/:area" element={<HomeAreaScreen />} />
        </Routes>
      </MemoryRouter>,
    );

    const list = screen.getByRole('navigation', { name: '창고' });
    expect(within(list).queryByRole('link', { name: /^반납 입고/ })).toBeNull();
    const more = within(list).getByRole('button', { name: '다른 작업 2개' });
    expect(more).toHaveAttribute('aria-expanded', 'false');

    await user.click(more);

    expect(within(list).getByRole('link', { name: /^반납 입고/ })).toHaveAttribute(
      'href',
      '/material-return',
    );
    expect(within(list).getByRole('button', { name: '접기' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });
});
