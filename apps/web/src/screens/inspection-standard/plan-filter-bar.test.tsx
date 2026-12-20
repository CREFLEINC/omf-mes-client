import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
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

  it('검사 기준 검색 칸이 없다', () => {
    renderBar();

    expect(screen.queryByLabelText('검사 기준 검색')).not.toBeInTheDocument();
  });

  it('걸려 있는 검색어는 칩으로 보이고 ×로 푼다', async () => {
    const { onApplyFilters, user } = renderBar({ ...DEFAULT_PLAN_FILTERS, q: 'SYN' });

    await user.click(screen.getByRole('button', { name: '검색어 조건 제거' }));

    expect(onApplyFilters).toHaveBeenCalledWith(expect.objectContaining({ q: '' }));
  });

  it('조건 더보기에 미사용 포함 · 미승인 체크가 없다', async () => {
    const { user } = renderBar();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    expect(screen.queryByRole('checkbox', { name: '미사용 포함' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: '미승인' })).not.toBeInTheDocument();
  });

  it('검사 유형 선택칸이 선택지 폭을 확보하는 클래스를 갖는다', () => {
    renderBar();

    expect(
      screen.getByRole('combobox', { name: '검사 유형 선택' }).closest('.field-cell'),
    ).toHaveClass('inspection-standard-type-filter');
  });

  it('초기화는 처음 조건과 달라진 것이 있을 때만 보인다', async () => {
    const { user } = renderBar();

    expect(screen.queryByRole('button', { name: messages.common.reset })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.click(screen.getByRole('combobox', { name: '상태 선택' }));
    await user.click(screen.getByRole('option', { name: '확정' }));

    expect(screen.getByRole('button', { name: messages.common.reset })).toBeInTheDocument();
  });

  it('사용 여부 칩이 「사용」이 아니어도 초기화가 보인다 — 초기화가 그것도 되돌린다', () => {
    renderBar({ ...DEFAULT_PLAN_FILTERS, includeInactive: true });

    expect(screen.getByRole('button', { name: messages.common.reset })).toBeInTheDocument();
  });
});

describe('PlanFilterBar — 조건 더보기(C-6)', () => {
  it('상태는 「조건 더보기」 안에 접혀 있다', async () => {
    const { user } = renderBar();
    const more = screen.getByRole('button', { name: messages.common.filterMore.open });

    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: '상태 선택' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '검사 유형 선택' })).toBeVisible();
    expect(screen.getByLabelText('품목 검색')).toBeVisible();

    await user.click(more);

    expect(screen.getByRole('combobox', { name: '상태 선택' })).toBeVisible();
    expect(screen.getByRole('button', { name: messages.common.filterMore.close })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('보이지 않는 칸(검색어 · 상태)의 조건만 칩이 되고 보이는 칸의 조건은 칩으로 겹쳐 적지 않는다', () => {
    renderBar({
      q: 'SYN',
      inspectionTypeCode: 'IQC',
      itemId: '',
      includeInactive: false,
      inactiveOnly: false,
      versionStatus: 'confirmed',
    });

    expect(screen.getByText('상태: 확정')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '상태 조건 제거' })).toBeInTheDocument();
    expect(screen.getByText('검색어: SYN')).toBeInTheDocument();
    expect(screen.queryByText('검사 유형: IQC')).not.toBeInTheDocument();
  });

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

  it('펼치면 칸에 값이 보이므로 칩을 거둔다', async () => {
    const { user } = renderBar({ ...DEFAULT_PLAN_FILTERS, versionStatus: 'confirmed' });

    expect(screen.getByRole('button', { name: '상태 조건 제거' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));

    expect(screen.queryByRole('button', { name: '상태 조건 제거' })).not.toBeInTheDocument();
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
