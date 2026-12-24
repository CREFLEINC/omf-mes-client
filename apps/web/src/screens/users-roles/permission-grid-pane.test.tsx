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
  it('확인칸을 누르면 그 행의 코드로 알린다', async () => {
    const onToggle = vi.fn();
    const { user } = renderPane({ onToggle });

    await user.click(permissionBox('합성 권한 둘'));

    expect(onToggle).toHaveBeenCalledWith('SYN-PERM-02');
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
});

describe('PermissionGridPane 저장', () => {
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
});

describe('PermissionGridPane 업무 묶음', () => {
  it('묶음 확인칸은 일부 부여면 반쯤 표시이고 누르면 그 묶음을 모두 켠다', async () => {
    const onSetGroup = vi.fn<(codes: readonly string[], grant: boolean) => void>();
    const { user } = renderPane({ onSetGroup });

    const box = within(pane()).getByRole('checkbox', { name: /자재·창고 · 그룹 전체/ });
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
