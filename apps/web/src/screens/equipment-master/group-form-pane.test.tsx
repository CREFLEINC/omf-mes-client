import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { GroupFormPane, type GroupFormPaneProps } from './group-form-pane';
import type { GroupFormValues } from './types';

const t = messages.equipmentMaster;

const values: GroupFormValues = {
  plantId: '11',
  groupCode: 'GRP-A',
  groupName: '프레스 구역',
  nameVi: '',
  groupTypeCode: 'LINE',
  parentGroupId: '',
  defaultFgLocationId: '',
  departmentId: '',
};

const renderPane = (overrides: Partial<GroupFormPaneProps> = {}) => {
  const onChange = vi.fn();
  const onSave = vi.fn();
  const onCancel = vi.fn();
  const onDeactivate = vi.fn();

  render(
    <GroupFormPane
      mode="edit"
      values={values}
      onChange={onChange}
      fieldErrors={{}}
      banner={null}
      codeLockReason={null}
      plantOptions={[{ value: '11', label: '제1공장' }]}
      parentOptions={[{ value: '', label: t.form.parentNone }]}
      locationOptions={{
        defaultFgLocationId: [],
      }}
      departmentOptions={[
        { value: '', label: t.form.departmentNone },
        { value: '7', label: 'D-PRD1 · 생산1팀' },
      ]}
      isActive
      isDirty={false}
      isSaving={false}
      onSave={onSave}
      onCancel={onCancel}
      onDeactivate={onDeactivate}
      {...overrides}
    />,
  );

  return { onChange, onSave, onCancel, onDeactivate };
};

describe('GroupFormPane', () => {
  it('고친 것이 있으면 저장·취소가 열린다', async () => {
    const user = userEvent.setup();
    const { onSave, onCancel } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: messages.common.save }));
    await user.click(screen.getByRole('button', { name: messages.common.cancel }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('입력을 고치면 그 칸만 담아 알린다', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPane();

    await user.type(screen.getByRole('textbox', { name: /생산라인 이름/ }), '!');

    expect(onChange).toHaveBeenCalledWith({ groupName: '프레스 구역!' });
  });

  it('사용 중지를 누르면 그 뜻을 화면에 알린다', async () => {
    const user = userEvent.setup();
    const { onDeactivate } = renderPane({ mode: 'edit', isActive: true });

    await user.click(screen.getByRole('button', { name: messages.common.deactivate }));

    expect(onDeactivate).toHaveBeenCalledTimes(1);
  });

  it('담당 부서를 고르면 그 칸만 바꾸고, 지정 없음을 고르면 비운다', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPane({ values: { ...values, departmentId: '7' } });

    await user.click(screen.getByRole('combobox', { name: t.fields.department }));
    await user.click(screen.getByRole('option', { name: t.form.departmentNone }));

    expect(onChange).toHaveBeenCalledWith({ departmentId: '' });
  });
});
