import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { Editability } from '../../patterns/master';
import { RoleFormPane, type RoleFormPaneProps } from './role-form-pane';
import type { RoleFormValues } from './types';

const VALUES: RoleFormValues = {
  roleCode: 'SYN-ROLE-01',
  roleName: '합성 역할 A',
  description: '합성 역할 A 설명',
};

const EDITABLE: Editability = { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 };

const renderPane = (overrides: Partial<RoleFormPaneProps> = {}) => {
  const onChange = vi.fn<(patch: Partial<RoleFormValues>) => void>();
  const onSave = vi.fn<() => void>();
  const onCancel = vi.fn<() => void>();
  const onDeactivate = vi.fn<() => void>();

  render(
    <RoleFormPane
      mode="edit"
      values={VALUES}
      onChange={onChange}
      fieldErrors={{}}
      banner={null}
      editability={EDITABLE}
      deactivateDisabledReason={null}
      isDirty={false}
      isSaving={false}
      onSave={onSave}
      onCancel={onCancel}
      onDeactivate={onDeactivate}
      {...overrides}
    />,
  );

  return { onChange, onSave, onCancel, onDeactivate, user: userEvent.setup() };
};

describe('RoleFormPane 입력칸', () => {
  it('고치면 그 칸만 상위에 올라간다', async () => {
    const { onChange, user } = renderPane();

    await user.type(screen.getByLabelText(/역할명/), 'X');

    expect(onChange).toHaveBeenCalledWith({ roleName: '합성 역할 AX' });
  });
});

describe('RoleFormPane 액션', () => {
  it('고친 것이 있으면 저장을 누를 수 있다', async () => {
    const { onSave, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('등록에서는 고친 것이 없어도 취소를 누를 수 있다', async () => {
    const { onCancel, user } = renderPane({ mode: 'create', editability: null });

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('수정에서 사용 중지를 누르면 상위에 알린다', async () => {
    const { onDeactivate, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '사용 중지' }));

    expect(onDeactivate).toHaveBeenCalledTimes(1);
  });
});
