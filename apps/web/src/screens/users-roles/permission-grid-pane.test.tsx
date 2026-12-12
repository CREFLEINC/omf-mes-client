import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { PermissionGroup } from './permission-catalog';
import { PermissionGridPane, type PermissionGridPaneProps } from './permission-grid-pane';

const GROUPS: PermissionGroup[] = [
  {
    key: '01',
    label: '자재·창고',
    columns: [
      { code: 'SYN-PERM-01', label: '합성 권한 하나', isGranted: true, isUnlisted: false },
      { code: 'SYN-PERM-02', label: '합성 권한 둘', isGranted: false, isUnlisted: false },
    ],
  },
  {
    key: '06',
    label: '기준정보',
    columns: [{ code: 'SYN-PERM-03', label: '합성 권한 셋', isGranted: false, isUnlisted: false }],
  },
];

const renderPane = (overrides: Partial<PermissionGridPaneProps> = {}) => {
  render(
    <PermissionGridPane
      roleLabel="SYN-ROLE-01"
      groups={GROUPS}
      isLoading={false}
      loadError={null}
      banner={null}
      unlistedNotice={null}
      isDirty={false}
      isSaving={false}
      onToggle={() => undefined}
      onSetGroup={() => undefined}
      onSelectAll={() => undefined}
      onClearAll={() => undefined}
      onSave={() => undefined}
      onCancel={() => undefined}
      {...overrides}
    />,
  );

  return { user: userEvent.setup() };
};

const pane = (): HTMLElement => screen.getByRole('region', { name: '기능 권한' });

const permissionBox = (name: string): HTMLElement =>
  within(pane()).getByRole('checkbox', { name: new RegExp(`· ${name} ·`) });

describe('PermissionGridPane 표', () => {
  it('권한이 행으로 서고 이름과 코드를 함께 보인다', () => {
    renderPane();

    const rows = within(pane()).getAllByRole('row');
    const text = rows.map((row) => row.textContent ?? '');

    expect(
      text.some((line) => line.includes('합성 권한 하나') && line.includes('SYN-PERM-01')),
    ).toBe(true);
    expect(text.some((line) => line.includes('합성 권한 셋') && line.includes('SYN-PERM-03'))).toBe(
      true,
    );
  });

  it('열 머리가 부여·권한·코드다', () => {
    renderPane();

    expect(
      within(pane())
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['권한 부여', '기능명', '사용처']);
  });

  it('묶음 이름이 머리행으로 선다', () => {
    renderPane();

    expect(within(pane()).getByText('자재·창고')).toBeInTheDocument();
    expect(within(pane()).getByText('기준정보')).toBeInTheDocument();
  });

  it('확인칸마다 어느 역할의 어느 권한인지가 이름으로 붙는다', () => {
    renderPane();

    expect(
      within(pane())
        .getAllByRole('checkbox')
        .map((box) => box.getAttribute('aria-label'))
        .filter((name) => !(name ?? '').includes('묶음 전체')),
    ).toEqual([
      'SYN-ROLE-01 · 합성 권한 하나 · 부여됨',
      'SYN-ROLE-01 · 합성 권한 둘 · 부여되지 않음',
      'SYN-ROLE-01 · 합성 권한 셋 · 부여되지 않음',
    ]);
  });

  it('이름 없는 확인칸이 하나도 없다', () => {
    renderPane();

    for (const box of within(pane()).getAllByRole('checkbox')) {
      expect(box.getAttribute('aria-label')).toBeTruthy();
    }
  });

  it('부여된 권한의 확인칸만 켜져 있다', () => {
    renderPane();

    expect(permissionBox('합성 권한 하나')).toBeChecked();
    expect(permissionBox('합성 권한 둘')).not.toBeChecked();
  });

  it('확인칸을 누르면 그 행의 코드로 알린다', async () => {
    const onToggle = vi.fn();
    const { user } = renderPane({ onToggle });

    await user.click(permissionBox('합성 권한 둘'));

    expect(onToggle).toHaveBeenCalledWith('SYN-PERM-02');
  });

  it('저장 중에는 확인칸이 잠긴다', () => {
    renderPane({ isSaving: true, isDirty: true });

    for (const box of within(pane()).getAllByRole('checkbox')) {
      expect(box).toBeDisabled();
    }
  });

  it('표가 자기 스크롤 상자 안에 선다', () => {
    renderPane();

    const table = within(pane()).getByRole('table');

    expect(table.closest('.permission-table-scroll')).not.toBeNull();
  });
});

describe('PermissionGridPane 전체 선택·해제', () => {
  it('전체 선택을 누르면 알린다', async () => {
    const onSelectAll = vi.fn();
    const { user } = renderPane({ onSelectAll });

    await user.click(within(pane()).getByRole('button', { name: '모든 권한 선택' }));

    expect(onSelectAll).toHaveBeenCalledTimes(1);
  });

  it('전체 해제를 누르면 알린다', async () => {
    const onClearAll = vi.fn();
    const { user } = renderPane({ onClearAll });

    await user.click(within(pane()).getByRole('button', { name: '모든 권한 해제' }));

    expect(onClearAll).toHaveBeenCalledTimes(1);
  });

  it('전체 선택·해제가 표보다 앞에 선다', () => {
    renderPane();

    const bulk = within(pane()).getByRole('button', { name: '모든 권한 선택' });
    const table = within(pane()).getByRole('table');

    expect(bulk.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('저장 중에는 잠긴다', () => {
    renderPane({ isSaving: true, isDirty: true });

    expect(within(pane()).getByRole('button', { name: '모든 권한 선택' })).toBeDisabled();
    expect(within(pane()).getByRole('button', { name: '모든 권한 해제' })).toBeDisabled();
  });

  it('표가 서지 않으면 버튼도 두지 않는다', () => {
    renderPane({ groups: [] });

    expect(within(pane()).queryByRole('button', { name: '모든 권한 선택' })).toBeNull();
  });
});

describe('PermissionGridPane 저장', () => {
  it('고친 것이 없으면 저장이 비활성이고 사유가 보인다', () => {
    renderPane({ isDirty: false });

    expect(within(pane()).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(
      within(pane()).getByText('저장은 변경된 내용이 있을 때 누를 수 있습니다.'),
    ).toBeInTheDocument();
  });

  it('고친 것이 있으면 저장을 누를 수 있다', async () => {
    const onSave = vi.fn();
    const { user } = renderPane({ isDirty: true, onSave });

    await user.click(within(pane()).getByRole('button', { name: '저장' }));

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('취소는 고친 것이 있을 때만 눌린다', async () => {
    const onCancel = vi.fn();
    const { user } = renderPane({ isDirty: true, onCancel });

    await user.click(within(pane()).getByRole('button', { name: '취소' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('저장 중에는 취소도 잠긴다 — 되돌린 값이 응답에 덮인다', () => {
    renderPane({ isDirty: true, isSaving: true });

    expect(within(pane()).getByRole('button', { name: '취소' })).toBeDisabled();
  });

  it('취소·저장이 표 뒤의 액션 줄에 함께 선다', () => {
    renderPane({ isDirty: true });

    const actions = within(pane()).getByRole('button', { name: '저장' }).closest('.form-actions');

    expect(actions).not.toBeNull();
    expect(actions?.querySelector('button')?.textContent).toContain('취소');
  });

  it('저장 실패 배너를 맨 위에 그대로 낸다', () => {
    renderPane({ banner: <p>합성 저장 실패</p> });

    expect(within(pane()).getByText('합성 저장 실패')).toBeInTheDocument();
  });
});

describe('PermissionGridPane 안내', () => {
  it('목록에 없는 권한 안내를 넘기면 그대로 낸다', () => {
    renderPane({ unlistedNotice: <p>합성 미등재 안내</p> });

    expect(within(pane()).getByText('합성 미등재 안내')).toBeInTheDocument();
  });
});

describe('PermissionGridPane 빈 상태와 실패', () => {
  it('행이 하나도 없으면 표 머리줄 아래 빈 상태가 나온다', () => {
    renderPane({ groups: [] });

    expect(within(pane()).getByText('부여할 수 있는 기능 권한이 없습니다')).toBeInTheDocument();
    expect(within(within(pane()).getByRole('table')).getAllByRole('row')).toHaveLength(2);
  });

  it('조회 실패에는 표도 빈 상태도 내지 않는다', () => {
    renderPane({ loadError: <p>합성 조회 실패</p> });

    expect(within(pane()).getByText('합성 조회 실패')).toBeInTheDocument();
    expect(within(pane()).queryByRole('table')).toBeNull();
    expect(within(pane()).queryByText('부여할 수 있는 기능 권한이 없습니다')).toBeNull();
    expect(within(pane()).queryByRole('button', { name: '모든 권한 선택' })).toBeNull();
  });

  it('불러오는 중에는 표 대신 진행 표시가 나온다', () => {
    renderPane({ isLoading: true });

    expect(within(pane()).getByRole('status', { name: '기능 권한을 불러오는 중' })).toBeTruthy();
    expect(within(pane()).queryByRole('table')).toBeNull();
  });
});

describe('PermissionGridPane 업무 묶음', () => {
  it('권한 코드 대신 쓰는 곳(WEB · POP · PDA)이 보인다', () => {
    renderPane({
      groups: [
        {
          key: '01',
          label: '자재·창고',
          columns: [
            { code: 'M-01-01', label: '입하 등록', isGranted: false, isUnlisted: false },
            { code: 'P-01-01', label: '라벨 발행', isGranted: false, isUnlisted: false },
            { code: 'W-01-01', label: '수입검사', isGranted: false, isUnlisted: false },
          ],
        },
      ],
    });

    expect(within(pane()).getByText('PDA')).toBeInTheDocument();
    expect(within(pane()).getByText('POP')).toBeInTheDocument();
    expect(within(pane()).getByText('WEB')).toBeInTheDocument();
    expect(within(pane()).queryByText('M-01-01')).toBeNull();
  });

  it('묶음 머리는 처음에 접혀 있고 누르면 펼쳐진다', async () => {
    const { user } = renderPane();

    const head = within(pane()).getByRole('button', { name: /자재·창고/ });
    expect(head).toHaveAttribute('aria-expanded', 'false');
    expect(within(head).getByLabelText('2개 중 1개 부여')).toHaveTextContent('1 / 2');

    await user.click(head);
    expect(head).toHaveAttribute('aria-expanded', 'true');
    expect(within(pane()).getByRole('button', { name: /기준정보/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('묶음 확인칸은 일부 부여면 반쯤 표시이고 누르면 그 묶음을 모두 켠다', async () => {
    const onSetGroup = vi.fn<(codes: readonly string[], grant: boolean) => void>();
    const { user } = renderPane({ onSetGroup });

    const box = within(pane()).getByRole('checkbox', { name: /자재·창고 · 묶음 전체/ });
    expect(box).toHaveProperty('indeterminate', true);

    await user.click(box);
    expect(onSetGroup).toHaveBeenCalledWith(['SYN-PERM-01', 'SYN-PERM-02'], true);
  });

  it('접혀 있어도 모든 권한 선택은 모든 묶음에 적용된다', async () => {
    const onSelectAll = vi.fn<() => void>();
    const { user } = renderPane({ onSelectAll });

    await user.click(within(pane()).getByRole('button', { name: '모든 권한 선택' }));

    expect(onSelectAll).toHaveBeenCalledTimes(1);
  });
});
