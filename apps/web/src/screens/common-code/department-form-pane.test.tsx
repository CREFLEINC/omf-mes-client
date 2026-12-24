import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DepartmentFormPane } from './department-form-pane';
import type { DepartmentFormValues } from './types';

const values: DepartmentFormValues = {
  departmentCode: 'SYN-DEPT-01',
  departmentName: '합성 부서 A',
  parentDepartmentId: '',
  businessUnitId: '',
};

const renderPane = (overrides: Partial<Parameters<typeof DepartmentFormPane>[0]> = {}) => {
  const onChange = vi.fn<(patch: Partial<DepartmentFormValues>) => void>();
  const onSave = vi.fn<() => void>();
  const onCancel = vi.fn<() => void>();
  const onDeactivate = vi.fn<() => void>();

  render(
    <DepartmentFormPane
      mode="edit"
      values={values}
      onChange={onChange}
      fieldErrors={{}}
      banner={null}
      codeLockReason={null}
      deactivateDisabledReason={null}
      parentOptions={[{ value: '3002', label: 'SYN-DEPT-02 · 합성 부서 B' }]}
      parentDisabledReason={null}
      businessUnitOptions={[{ value: '4001', label: 'SYN-BU-01 · 합성 사업부 A' }]}
      isDirty
      isLocked={false}
      isSaving={false}
      onSave={onSave}
      onCancel={onCancel}
      onDeactivate={onDeactivate}
      {...overrides}
    />,
  );

  return { onChange, onSave, onCancel, onDeactivate, user: userEvent.setup() };
};

describe('DepartmentFormPane — 입력칸', () => {
  it('값을 고치면 그 칸만 알린다', async () => {
    const { onChange, user } = renderPane();

    await user.type(screen.getByLabelText('부서명'), 'X');

    expect(onChange).toHaveBeenCalledWith({ departmentName: '합성 부서 AX' });
  });
});

describe('DepartmentFormPane — 액션', () => {
  it('수정 폼의 사용 중지를 누르면 알린다', async () => {
    const { onDeactivate, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '사용 중지' }));

    expect(onDeactivate).toHaveBeenCalledTimes(1);
  });
});
