import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { RoleChoice } from './role-assign-draft';
import { RoleAssignPane, type RoleAssignPaneProps } from './role-assign-pane';

const CHOICES: RoleChoice[] = [
  { roleId: 5001, label: '합성 역할 A', code: 'SYN-ROLE-01', isSelected: true, isLocked: false },
  { roleId: 5002, label: '합성 역할 B', code: 'SYN-ROLE-02', isSelected: false, isLocked: false },
  {
    roleId: 5003,
    label: '합성 역할 C (미사용)',
    code: 'SYN-ROLE-03',
    isSelected: true,
    isLocked: true,
  },
];

const renderPane = (overrides: Partial<RoleAssignPaneProps> = {}) => {
  const props: RoleAssignPaneProps = {
    choices: CHOICES,
    isLoading: false,
    optionsNotice: null,
    loadError: null,
    banner: null,
    isDirty: false,
    isSaving: false,
    onToggle: vi.fn(),
    onSave: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };

  render(<RoleAssignPane {...props} />);

  return { props, user: userEvent.setup() };
};

const checkbox = (name: string): HTMLElement => screen.getByRole('checkbox', { name });

describe('RoleAssignPane', () => {
  it('확인칸을 누르면 그 역할 번호가 올라간다', async () => {
    const { props, user } = renderPane();

    await user.click(checkbox('합성 역할 B'));

    expect(props.onToggle).toHaveBeenCalledWith(5002);
  });

  it('고친 것이 있으면 저장과 취소를 누를 수 있다', async () => {
    const { props, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));
    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(props.onSave).toHaveBeenCalledTimes(1);
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });
});
