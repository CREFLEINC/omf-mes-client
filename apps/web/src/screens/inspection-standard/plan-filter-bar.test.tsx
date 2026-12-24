import type { components } from '@omf-mes/api-client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';

import { DEFAULT_PLAN_FILTERS, INSPECTION_TYPE_OPTIONS } from './code-options';
import { PlanFilterBar } from './plan-filter-bar';
import { SHEET_TYPE } from './type-options';
import type { PlanFilters } from './types';

const renderBar = (appliedFilters: PlanFilters = DEFAULT_PLAN_FILTERS) => {
  const onApplyFilters = vi.fn<(next: PlanFilters) => void>();

  renderWithProviders(
    <SessionProvider>
      <PlanFilterBar appliedFilters={appliedFilters} onApplyFilters={onApplyFilters} />
    </SessionProvider>,
  );

  return { onApplyFilters, user: userEvent.setup() };
};

describe('PlanFilterBar — 조건', () => {
  it('검사 유형을 고르면 바로 조회 조건이 적용된다', async () => {
    const { onApplyFilters, user } = renderBar({
      q: 'SYN',
      inspectionTypeCode: '',
      itemId: '',
      includeInactive: false,
      inactiveOnly: false,
      versionStatus: '',
    });

    await user.click(screen.getByRole('combobox', { name: '검사 유형 선택' }));
    await user.click(screen.getByRole('option', { name: 'PQC' }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      hasXrf: false,
      q: 'SYN',
      inspectionTypeCode: 'PQC',
      itemId: '',
      includeInactive: false,
      inactiveOnly: false,
      versionStatus: '',
    });
  });

  it('검사표를 여는 유형(OA 의 PQC)을 고르면 다른 조건을 비운다', async () => {
    const onApplyFilters = vi.fn<(next: PlanFilters) => void>();
    renderWithProviders(
      <SessionProvider>
        <PlanFilterBar
          appliedFilters={{ ...DEFAULT_PLAN_FILTERS, q: 'SYN', versionStatus: 'draft' }}
          onApplyFilters={onApplyFilters}
          sheetTypeCode={SHEET_TYPE}
        />
      </SessionProvider>,
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole('combobox', { name: '검사 유형 선택' }));
    await user.click(screen.getByRole('option', { name: 'PQC' }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      ...DEFAULT_PLAN_FILTERS,
      inspectionTypeCode: 'PQC',
    });
  });

  it('검사표를 여는 유형이 없으면(부품) PQC 는 다른 조건을 그대로 둔다', async () => {
    const onApplyFilters = vi.fn<(next: PlanFilters) => void>();
    renderWithProviders(
      <SessionProvider>
        <PlanFilterBar
          appliedFilters={{ ...DEFAULT_PLAN_FILTERS, q: 'SYN', versionStatus: 'draft' }}
          onApplyFilters={onApplyFilters}
        />
      </SessionProvider>,
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole('combobox', { name: '검사 유형 선택' }));
    expect(screen.queryByRole('option', { name: '제품 검사표 (OA)' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'PQC' }));

    expect(onApplyFilters).toHaveBeenCalledWith(
      expect.objectContaining({ inspectionTypeCode: 'PQC', q: 'SYN', versionStatus: 'draft' }),
    );
  });

  it('걸려 있는 검색어는 칩으로 보이고 ×로 푼다', async () => {
    const { onApplyFilters, user } = renderBar({ ...DEFAULT_PLAN_FILTERS, q: 'SYN' });

    await user.click(screen.getByRole('button', { name: '검색어 조건 제거' }));

    expect(onApplyFilters).toHaveBeenCalledWith(expect.objectContaining({ q: '' }));
  });
});

describe('PlanFilterBar — 조건 더보기(C-6)', () => {
  it('접힌 조건 칩을 제거하면 그 조건만 풀린다', async () => {
    const { onApplyFilters, user } = renderBar({
      q: 'SYN',
      inspectionTypeCode: 'IQC',
      itemId: '',
      includeInactive: true,
      inactiveOnly: false,
      versionStatus: 'draft',
    });

    await user.click(screen.getByRole('button', { name: '상태 조건 제거' }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      q: 'SYN',
      inspectionTypeCode: 'IQC',
      itemId: '',
      includeInactive: true,
      inactiveOnly: false,
      versionStatus: '',
    });
  });
});

describe('PlanFilterBar — 품목 칸의 공장', () => {
  type Plant = components['schemas']['Plant'];
  const plant = (plantId: number, plantCode: string): Plant => ({
    plantId,
    legalEntityId: 1,
    businessUnitId: 1,
    plantCode,
    plantName: plantCode,
    timezoneCode: 'UTC',
    isActive: true,
  });
  const PLANTS = [plant(11, 'PL-PARTS'), plant(12, 'PL-OA')];
  const EMPTY_PAGE = { page: 1, size: 20, total: 0 };

  afterEach(() => globalThis.localStorage.clear());

  it('품목 칸을 펼치면 OA 공장의 품목만 부른다', async () => {
    const urls: URL[] = [];
    const fetch = async (request: Request): Promise<Response> => {
      const url = new URL(request.url);
      urls.push(url);
      if (url.pathname === '/mdm/plants') {
        return jsonResponse({ items: PLANTS, page: { ...EMPTY_PAGE, total: PLANTS.length } });
      }
      if (url.pathname === '/mdm/code-values') {
        return jsonResponse({ items: [{ code: 'PL-OA' }], page: { ...EMPTY_PAGE, total: 1 } });
      }
      return jsonResponse({ items: [], page: EMPTY_PAGE });
    };
    renderWithProviders(
      <SessionProvider>
        <PlanFilterBar appliedFilters={DEFAULT_PLAN_FILTERS} onApplyFilters={vi.fn()} />
      </SessionProvider>,
      { session: { ...SYNTHETIC_SESSION, scopes: [] }, fetch },
    );
    const user = userEvent.setup();

    await waitFor(() => {
      expect(urls.some((url) => url.pathname === '/mdm/code-values')).toBe(true);
    });
    await user.click(screen.getByLabelText('품목 검색'));

    await waitFor(() => {
      expect(urls.filter((url) => url.pathname === '/mdm/items').length).toBeGreaterThan(0);
    });
    for (const url of urls.filter((each) => each.pathname === '/mdm/items')) {
      expect(url.searchParams.get('plantId')).toBe('12');
    }
  });
});
