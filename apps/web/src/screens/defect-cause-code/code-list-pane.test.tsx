import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { defectCodeAdapter } from './adapters';
import { CodeListPane, type CodeListPaneProps } from './code-list-pane';
import { hierarchyFixtures } from './fixtures';
import { indexById, orderForGrouping } from './hierarchy';
import type { CodeFilters, HierarchyCode } from './types';

const NO_FILTERS: CodeFilters = {
  q: '',
  includeInactive: false,
  inactiveOnly: false,
  dispositionTypeCode: '',
  processId: '',
  page: 1,
  size: 20,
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
    pageMeta: { page: 1, size: 20, total: orderedRows.length },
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

/** 대분류 줄이 묶음 머리다(#209) — 그 코드 글자가 머리 칸(접기 단추 옆)에 있는가. */
const isHeadRow = (code: string): boolean =>
  screen.getByText(code).closest('.defect-cause-tree-head') !== null;

describe('CodeListPane — 2계층 표시', () => {
  it('대분류 줄이 묶음 머리가 되고 하위 코드 수를 함께 낸다(#209)', () => {
    renderPane();

    expect(isHeadRow('DF-10')).toBe(true);
    expect(isHeadRow('DF-20')).toBe(true);
    expect(isHeadRow('DF-90')).toBe(true);
    expect(isHeadRow('DF-11')).toBe(false);
    expect(screen.getAllByText(/하위 코드 \d+건/).length).toBeGreaterThanOrEqual(3);
  });

  it('상세 줄은 선으로 대분류에 잇고, 묶음의 마지막 줄에서 선을 끝낸다', () => {
    renderPane();

    const child = screen.getByText('DF-12').closest('.defect-cause-tree-child');
    expect(child).not.toBeNull();
    expect(child).toHaveAttribute('data-last', 'true');
    expect(screen.getByText('DF-11').closest('.defect-cause-tree-child')).not.toHaveAttribute(
      'data-last',
    );
  });

  it('접기 단추를 누르면 그 대분류의 상세 줄을 숨기고, 다시 누르면 보인다', async () => {
    const { user } = renderPane();

    const [fold] = screen.getAllByRole('button', { name: '하위 코드 접기' });
    await user.click(fold!);
    expect(screen.queryByText('DF-11')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '하위 코드 펼치기' }));
    expect(screen.getByText('DF-11')).toBeInTheDocument();
  });

  it('상위를 찾을 수 없는 코드는 별도 그룹으로 나온다 — 사라지지 않는다', () => {
    renderPane();

    expect(screen.getByText('상위를 찾을 수 없는 코드')).toBeInTheDocument();
    expect(screen.getByText('DF-91')).toBeInTheDocument();
  });

  it('자기참조 행도 대분류로 나오고 그 아래에 상세가 붙는다', () => {
    renderPane();

    expect(screen.getByText('DF-20')).toBeInTheDocument();
    expect(screen.getByText('DF-21')).toBeInTheDocument();
  });

  it('받은 순서대로 행을 그린다 — 대분류 자신이 자기 그룹의 첫 행이다', () => {
    renderPane();

    const codes = [...document.querySelectorAll('.defect-cause-open')].map(
      (element) => element.textContent,
    );

    expect(codes).toEqual(['DF-10', 'DF-11', 'DF-12', 'DF-20', 'DF-21', 'DF-90', 'DF-91']);
  });

  it('사용 여부를 값으로 낸다', () => {
    renderPane();

    expect(screen.getByText('미사용')).toBeInTheDocument();
    // 머리칸 「사용」은 빼고 센다.
    expect(screen.getAllByText('사용').filter((node) => node.closest('th') === null)).toHaveLength(
      6,
    );
  });

  it('줄을 누르면 그 코드를 고르고, 고른 줄을 다시 누르면 고르기를 푼다(2026-12-09)', async () => {
    const { props, user } = renderPane({ selectedId: 1003 });

    await user.click(screen.getByRole('button', { name: 'DF-11' }));
    expect(props.onPick).toHaveBeenCalledWith(1002);

    expect(screen.getByRole('button', { name: 'DF-12' })).toHaveAttribute('aria-current', 'true');
    await user.click(screen.getByRole('button', { name: 'DF-12' }));
    expect(props.onUnpick).toHaveBeenCalled();
  });

  it('머리의 전체 접기 · 펼치기로 모든 대분류를 한 번에 접고 편다(2026-12-09)', async () => {
    const { user } = renderPane();

    expect(screen.getByRole('button', { name: 'DF-11' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '전체 접기' }));
    expect(screen.queryByRole('button', { name: 'DF-11' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'DF-10' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '전체 펼치기' }));
    expect(screen.getByRole('button', { name: 'DF-11' })).toBeInTheDocument();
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
  it('조회 실패에서는 표도 빈 상태도 내지 않는다', () => {
    renderPane({ rows: [], loadError: <p>조회 실패 안내</p> });

    expect(screen.getByText('조회 실패 안내')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('아직 등록된 코드가 없습니다')).not.toBeInTheDocument();
  });

  it('불러오는 동안에는 스켈레톤을 낸다', () => {
    renderPane({ rows: [], isLoading: true });

    expect(screen.getByRole('status', { name: '코드 목록을 불러오는 중' })).toBeInTheDocument();
  });

  it('조건 없이 0건이면 첫 등록을 이끄는 빈 상태를 낸다', () => {
    renderPane({ rows: [] });

    expect(screen.getByText('아직 등록된 코드가 없습니다')).toBeInTheDocument();
    expect(screen.getByText('「대분류 추가」로 첫 대분류를 등록하세요.')).toBeInTheDocument();
    // 대분류 추가는 조회 카드 단추 하나만 둔다 — 빈 안내에 같은 단추를 겹쳐 두지 않는다(omf-all-around#228).
    expect(screen.queryByRole('button', { name: '대분류 추가' })).not.toBeInTheDocument();
  });

  it('조건이 걸린 0건이면 조건을 고치라는 빈 상태를 낸다', async () => {
    const { props, user } = renderPane({
      rows: [],
      appliedFilters: {
        q: 'ZZ',
        includeInactive: false,
        inactiveOnly: false,
        dispositionTypeCode: '',
        processId: '',
        page: 1,
        size: 20,
      },
    });

    expect(screen.getByText('조건에 맞는 결과가 없습니다')).toBeInTheDocument();
    // 빈 안내는 표 밖에 선다(#209) — 좁은 화면에서 넓은 표 가운데에 서서 잘리지 않게.
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(props.onApplyFilters).toHaveBeenCalledWith({
      q: '',
      includeInactive: false,
      inactiveOnly: false,
      dispositionTypeCode: '',
      processId: '',
      page: 1,
      size: 20,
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
      dispositionTypeCode: 'REWORKABLE',
    },
    {
      id: 6002,
      code: 'DF-51',
      name: '긁힘',
      parentId: 6001,
      isActive: true,
      nameVi: 'Xước',
      dispositionTypeCode: null,
    },
  ];

  it('한국어명 · 베트남어명은 싣지 않고, 처분 유형 · 상세 코드의 연결 공정 수를 낸다', () => {
    renderPane({
      rows: rich,
      byId: indexById(rich),
      linkedProcessCountOf: (id) => (id === 6002 ? 2 : 9),
    });

    expect(screen.queryByRole('columnheader', { name: '한국어명' })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: '베트남어명' })).toBeNull();
    expect(screen.queryByText('Ngoại quan')).toBeNull();
    expect(screen.getByRole('columnheader', { name: '처분 유형' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '연결 공정' })).toBeInTheDocument();
    expect(screen.getByText('재작업 가능')).toBeInTheDocument();
    expect(screen.getByText('2곳')).toBeInTheDocument();
    // 대분류 줄은 연결 대상이 아니라 칸을 비운다.
    expect(screen.queryByText('9곳')).toBeNull();
  });
});

describe('CodeListPane — 표 머리 문구 (#209)', () => {
  it('불량코드 표는 불량코드 · 불량명 · 구분 · 사용 여부로 적는다', () => {
    renderPane();

    for (const header of ['불량코드', '불량명', '구분', '사용 유무']) {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
  });
});

describe('CodeListPane — 조회 조건', () => {
  it('조회 조건과 대분류 추가 단추는 목록 칸에 두지 않는다 — 위 조회 카드에 선다(#209)', () => {
    renderPane();

    expect(screen.queryByRole('button', { name: '조회' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '대분류 추가' })).not.toBeInTheDocument();
  });
});

describe('CodeListPane — 사용된 기록 (#360)', () => {
  const rowOf = (code: string): HTMLElement => {
    const row = screen.getByText(code).closest('tr');
    if (row === null) throw new Error(`${code} 줄이 없습니다.`);
    return row;
  };

  it('사용된 기록을 건수로, 받지 못한 줄은 「—」로 낸다', () => {
    renderPane({ referenceCountOf: (id) => (id === 1002 ? 3 : null) });

    expect(within(rowOf('DF-11')).getByText('3건')).toBeInTheDocument();
    expect(within(rowOf('DF-12')).queryByText(/건$/)).not.toBeInTheDocument();
  });

  it('줄 끝 동작 단추(수정 · 사용 중지 · 하위 코드 추가)는 목록에 없다 — 상세 위로 옮겼다(2026-12-09)', () => {
    renderPane();

    for (const name of ['수정', '사용 중지', '재사용', '하위 코드 추가']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });
});

describe('CodeListPane — 행이 하나뿐인 목록', () => {
  const single: HierarchyCode[] = [
    { id: 5001, code: 'DF-01', name: '단독', parentId: null, isActive: true },
  ];

  it('그룹이 하나여도 머리글과 행이 함께 나온다', () => {
    renderPane({ rows: single, byId: indexById(single) });

    expect(isHeadRow('DF-01')).toBe(true);
    expect(screen.getByText('하위 코드 0건')).toBeInTheDocument();
  });
});
