import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { headerText } from '../../test/header-text';
import { defectCodeAdapter } from './adapters';
import { CodeListPane, type CodeListPaneProps } from './code-list-pane';
import { hierarchyFixtures } from './fixtures';
import { indexById, orderForGrouping } from './hierarchy';
import type { CodeFilters, HierarchyCode } from './types';

const NO_FILTERS: CodeFilters = {
  q: '',
  includeInactive: false,
  inactiveOnly: false,
  processId: '',
  page: 1,
  size: 50,
};

const byId = indexById(hierarchyFixtures);
const orderedRows = orderForGrouping(hierarchyFixtures, byId);

const renderPane = (overrides: Partial<CodeListPaneProps> = {}) => {
  const props: CodeListPaneProps = {
    adapter: defectCodeAdapter,
    rows: orderedRows,
    byId,
    isLoading: false,
    appliedFilters: NO_FILTERS,
    onApplyFilters: vi.fn(),
    pageMeta: { page: 1, size: 50, total: orderedRows.length },
    onChangePage: vi.fn(),
    onChangePageSize: vi.fn(),
    loadError: null,
    referenceCountOf: () => null,
    linkedProcessCountOf: () => null,
    selectedId: null,
    onPick: vi.fn(),
    onUnpick: vi.fn(),
    ...overrides,
  };

  render(<CodeListPane {...props} />);

  return { props, user: userEvent.setup() };
};

describe('CodeListPane — 2계층 표시', () => {
  it('줄을 누르면 그 코드를 고르고, 고른 줄을 다시 누르면 고르기를 푼다(2026-12-09)', async () => {
    const { props, user } = renderPane({ selectedId: 1003 });

    await user.click(screen.getByRole('button', { name: 'DF-11' }));
    expect(props.onPick).toHaveBeenCalledWith(1002);

    expect(screen.getByRole('button', { name: 'DF-12' })).toHaveAttribute('aria-current', 'true');
    await user.click(screen.getByRole('button', { name: 'DF-12' }));
    expect(props.onUnpick).toHaveBeenCalled();
  });

  it('코드 칸을 눌러도 그 줄을 고른다', async () => {
    const { props, user } = renderPane();

    await user.click(screen.getByText('DF-12'));

    expect(props.onPick).toHaveBeenCalledWith(1003);
  });

  it('대분류 줄도 고를 수 있다 — 접기 단추는 고르지 않는다', async () => {
    const { props, user } = renderPane();

    await user.click(screen.getByRole('button', { name: 'DF-10' }));
    expect(props.onPick).toHaveBeenCalledWith(1001);

    const [fold] = screen.getAllByRole('button', { name: '하위 코드 접기' });
    await user.click(fold!);
    expect(props.onPick).toHaveBeenCalledTimes(1);
  });
});

describe('CodeListPane — 상태별 표시', () => {
  it('조건이 걸린 0건이면 조건을 고치라는 빈 상태를 낸다', async () => {
    const { props, user } = renderPane({
      rows: [],
      appliedFilters: {
        q: 'ZZ',
        includeInactive: false,
        inactiveOnly: false,
        processId: '',
        page: 1,
        size: 50,
      },
    });

    expect(screen.getByText('조건에 맞는 결과가 없습니다')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(props.onApplyFilters).toHaveBeenCalledWith({
      q: '',
      includeInactive: false,
      inactiveOnly: false,
      processId: '',
      page: 1,
      size: 100,
    });
  });
});

describe('CodeListPane — 표에 싣는 값 (2026-12-09)', () => {
  const rich: HierarchyCode[] = [
    {
      id: 6001,
      code: 'DF-50',
      name: '외관',
      parentId: null,
      isActive: true,
      nameKo: '외관 한글',
      nameVi: 'Ngoại quan',
    },
    {
      id: 6002,
      code: 'DF-51',
      name: '긁힘',
      parentId: 6001,
      isActive: true,
      nameVi: 'Xước',
    },
  ];

  it('베트남어명은 불량명 뒤 제 칸에 내고(한국어명 · 처분 유형은 싣지 않는다), 상세 코드의 연결 공정 수를 낸다', () => {
    renderPane({
      rows: rich,
      byId: indexById(rich),
      linkedProcessCountOf: (id) => (id === 6002 ? 2 : 9),
    });

    expect(screen.queryByRole('columnheader', { name: '한국어명' })).toBeNull();
    const headers = screen.getAllByRole('columnheader').map(headerText);
    expect(headers.indexOf('베트남어명')).toBe(headers.indexOf('불량명') + 1);
    expect(screen.getByText('Ngoại quan')).toBeInTheDocument();
    expect(screen.getByText('Xước')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '처분 유형' })).toBeNull();
    expect(screen.getByRole('columnheader', { name: '연결 공정' })).toBeInTheDocument();
    expect(screen.getByText('2개')).toBeInTheDocument();
    expect(screen.queryByText('9개')).toBeNull();
  });
});
