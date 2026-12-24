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
};

const CHILD: HierarchyCode = {
  id: 1002,
  code: 'DF-11',
  name: '스크래치',
  parentId: 1001,
  isActive: true,
  nameKo: '스크래치',
  nameVi: 'Xước mặt',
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
    expect(within(section).getByText('2개')).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'DF-11' }));

    expect(props.onPickChild).toHaveBeenCalledWith(1002);
  });

  it('사용 중인 대분류에만 하위 코드 추가가 선다', async () => {
    const { props, user } = renderPane({ code: CATEGORY, parent: null, children: [] });

    expect(screen.getByText('아직 등록된 하위 코드가 없습니다.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '하위 코드 추가' }));
    expect(props.onAddChild).toHaveBeenCalled();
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
    expect(within(section).getByText('2개')).toBeInTheDocument();
    expect(within(section).getByText('INJECTION')).toBeInTheDocument();
    expect(within(section).queryByRole('checkbox')).toBeNull();
    await user.click(within(section).getByRole('button', { name: '공정 연결 탭에서 변경' }));

    expect(props.onGoMapping).toHaveBeenCalled();
  });
});
