import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { defectCodeAdapter } from './adapters';
import { CodeDetailPane, type CodeDetailPaneProps } from './code-detail-pane';
import type { HierarchyCode } from './types';

const CATEGORY: HierarchyCode = {
  id: 1001,
  code: 'DF-10',
  name: '외관',
  parentId: null,
  isActive: true,
  nameKo: '외관',
  nameVi: null,
  dispositionTypeCode: null,
};

const CHILD: HierarchyCode = {
  id: 1002,
  code: 'DF-11',
  name: '스크래치',
  parentId: 1001,
  isActive: true,
  nameKo: '스크래치',
  nameVi: 'Xước mặt',
  dispositionTypeCode: 'SCRAP',
};

const renderPane = (overrides: Partial<CodeDetailPaneProps> = {}) => {
  const props: CodeDetailPaneProps = {
    adapter: defectCodeAdapter,
    code: CHILD,
    parent: CATEGORY,
    children: [],
    referenceCountOf: (id) => (id === 1002 ? 7 : null),
    linkedProcessCountOf: () => null,
    linkedProcesses: [],
    actionsReady: true,
    onEdit: vi.fn(),
    onToggleActive: vi.fn(),
    onAddChild: vi.fn(),
    onPickChild: vi.fn(),
    onGoMapping: vi.fn(),
    ...overrides,
  };

  render(<CodeDetailPane {...props} />);

  return { props, user: userEvent.setup() };
};

describe('CodeDetailPane — 격자 표 (2026-12-09)', () => {
  it('상세 코드는 코드 · 구분 · 사용 유무 · 이름 · 상위 대분류 · 처분 유형 · 한국어명 · 베트남어명 · 사용된 기록을 낸다', () => {
    renderPane();

    const grid = screen.getByLabelText('불량코드 상세');
    for (const label of [
      '불량코드',
      '구분',
      '사용 유무',
      '불량명',
      '상위 대분류',
      '처분 유형',
      '한국어명',
      '베트남어명',
      '사용된 기록',
    ]) {
      expect(within(grid).getByText(label)).toBeInTheDocument();
    }
    expect(within(grid).getByText('DF-10 · 외관')).toBeInTheDocument();
    expect(within(grid).getByText('폐기')).toBeInTheDocument();
    expect(within(grid).getByText('Xước mặt')).toBeInTheDocument();
    expect(within(grid).getByText('7건')).toBeInTheDocument();
  });

  it('대분류는 상위 대분류 대신 하위 코드 수를 낸다', () => {
    renderPane({ code: CATEGORY, parent: null, children: [CHILD] });

    const grid = screen.getByLabelText('불량코드 상세');
    expect(within(grid).queryByText('상위 대분류')).toBeNull();
    expect(within(grid).getByText('하위 코드')).toBeInTheDocument();
    expect(within(grid).getByText('1건')).toBeInTheDocument();
  });
});

describe('CodeDetailPane — 동작 단추 (줄 끝에서 옮김 · 2026-12-09)', () => {
  it('사용 중지 · 수정은 아이콘이 붙고 누르면 부른다', async () => {
    const { props, user } = renderPane();

    for (const [name, icon] of [
      ['사용 중지', 'block'],
      ['수정', 'edit'],
    ] as const) {
      const button = screen.getByRole('button', { name });
      const glyph = button.querySelector<HTMLElement>('[aria-hidden="true"]');
      expect(glyph).toHaveTextContent(icon);
      await user.click(button);
    }

    expect(props.onToggleActive).toHaveBeenCalledTimes(1);
    expect(props.onEdit).toHaveBeenCalledTimes(1);
  });

  it('미사용 코드는 사용 중지 자리에 재사용을 낸다', () => {
    renderPane({ code: { ...CHILD, isActive: false } });

    expect(screen.queryByRole('button', { name: '사용 중지' })).toBeNull();
    expect(screen.getByRole('button', { name: '재사용' })).toBeInTheDocument();
  });

  it('상세(잠금 토큰)를 받기 전에는 누를 수 없다', () => {
    renderPane({ actionsReady: false });

    expect(screen.getByRole('button', { name: '사용 중지' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '수정' })).toBeDisabled();
  });
});

describe('CodeDetailPane — 대분류의 하위 코드 표', () => {
  it('하위 코드를 표로 내고, 줄을 누르면 그 코드를 고른다', async () => {
    const { props, user } = renderPane({
      code: CATEGORY,
      parent: null,
      children: [CHILD],
      linkedProcessCountOf: () => 2,
    });

    const section = screen.getByRole('region', { name: '하위 코드' });
    expect(within(section).getByText('Xước mặt')).toBeInTheDocument();
    expect(within(section).getByText('2곳')).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'DF-11' }));

    expect(props.onPickChild).toHaveBeenCalledWith(1002);
  });

  it('사용 중인 대분류에만 하위 코드 추가가 선다', async () => {
    const { props, user } = renderPane({ code: CATEGORY, parent: null, children: [] });

    expect(screen.getByText('아직 등록된 하위 코드가 없습니다.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '하위 코드 추가' }));
    expect(props.onAddChild).toHaveBeenCalled();
  });

  it('미사용 대분류에는 하위 코드 추가가 없다(#209)', () => {
    renderPane({ code: { ...CATEGORY, isActive: false }, parent: null });

    expect(screen.queryByRole('button', { name: '하위 코드 추가' })).toBeNull();
  });
});

describe('CodeDetailPane — 상세 코드의 연결 공정 (읽기만)', () => {
  it('연결 공정을 표로 내고, 바꾸기는 공정 연결 탭으로 보낸다', async () => {
    const { props, user } = renderPane({
      linkedProcesses: [
        { processId: 1, processName: '사출', processCode: 'INJECTION' },
        { processId: 3, processName: '조립', processCode: 'OA-ASSY' },
      ],
    });

    const section = screen.getByRole('region', { name: '연결 공정' });
    expect(within(section).getByText('2곳')).toBeInTheDocument();
    expect(within(section).getByText('INJECTION')).toBeInTheDocument();
    expect(within(section).queryByRole('checkbox')).toBeNull();
    await user.click(within(section).getByRole('button', { name: '공정 연결 탭에서 바꾸기' }));

    expect(props.onGoMapping).toHaveBeenCalled();
  });

  it('연결이 없으면 그렇게 알린다', () => {
    renderPane({ linkedProcesses: [] });

    expect(screen.getByText('연결된 공정이 없습니다.')).toBeInTheDocument();
  });
});
