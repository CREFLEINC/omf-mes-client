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
  it('필수 칸에 필수 표시를 붙인다', () => {
    renderPane();

    expect(screen.getByRole('textbox', { name: /생산라인 코드/ })).toHaveAttribute('aria-required');
    expect(screen.getByRole('textbox', { name: /생산라인 이름/ })).toHaveAttribute('aria-required');
    expect(screen.getByRole('combobox', { name: t.fields.groupType })).toHaveAttribute(
      'aria-required',
    );
  });

  it('상위그룹은 필수가 아니다', () => {
    renderPane();

    expect(screen.getByRole('combobox', { name: t.fields.parentGroup })).not.toHaveAttribute(
      'aria-required',
    );
  });

  it('공장은 등록에서만 필수 표시를 붙인다', () => {
    renderPane({ mode: 'create' });

    expect(screen.getByRole('combobox', { name: t.fields.plant })).toHaveAttribute('aria-required');
  });

  it('수정에서는 공장을 잠그고 안내문은 두지 않는다(2026-12-06)', () => {
    renderPane({ mode: 'edit' });

    expect(screen.getByRole('combobox', { name: t.fields.plant })).toBeDisabled();
    expect(screen.queryByText(/공장을 바꿀 수 없습니다/)).not.toBeInTheDocument();
  });

  it('코드 잠금 사유가 있으면 코드 칸을 잠그고 그 사유를 보인다', () => {
    renderPane({ codeLockReason: '이미 3건에서 사용 중입니다.' });

    expect(screen.getByRole('textbox', { name: /생산라인 코드/ })).toBeDisabled();
    expect(screen.queryByText('변경 불가')).toBeNull();
    expect(screen.getByRole('textbox', { name: /생산라인 코드/ })).toHaveAccessibleDescription(
      '이미 3건에서 사용 중입니다.',
    );
  });

  it('잠금 사유가 없으면 코드 칸이 열려 있다', () => {
    renderPane({ codeLockReason: null });

    expect(screen.getByRole('textbox', { name: /생산라인 코드/ })).toBeEnabled();
  });

  it('그룹유형에 값 목록 준비 중 안내를 붙이지 않는다', () => {
    renderPane();

    expect(screen.queryByText(messages.pendingCode.note)).not.toBeInTheDocument();
  });

  it('수정에서는 상위그룹 라벨 옆 ⓘ 에 제외 사유를 둔다', () => {
    renderPane({ mode: 'edit' });

    expect(
      screen.getByRole('button', { name: t.actionReasons.parentExcludesSelfAndDescendants }),
    ).toBeInTheDocument();
  });

  it('등록에서는 제외 사유를 붙이지 않는다', () => {
    renderPane({ mode: 'create' });

    expect(
      screen.queryByRole('button', { name: t.actionReasons.parentExcludesSelfAndDescendants }),
    ).toBeNull();
  });

  it('고친 것이 없으면 저장·취소를 누를 수 없다', () => {
    renderPane({ isDirty: false });

    expect(screen.getByRole('button', { name: messages.common.save })).toBeDisabled();
    expect(screen.getByRole('button', { name: messages.common.cancel })).toBeDisabled();
  });

  it('고친 것이 있으면 저장·취소가 열린다', async () => {
    const user = userEvent.setup();
    const { onSave, onCancel } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: messages.common.save }));
    await user.click(screen.getByRole('button', { name: messages.common.cancel }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('저장 중에는 저장을 다시 누를 수 없다', () => {
    renderPane({ isDirty: true, isSaving: true });

    expect(screen.getByRole('button', { name: messages.common.save })).toBeDisabled();
  });

  it('입력을 고치면 그 칸만 담아 알린다', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPane();

    await user.type(screen.getByRole('textbox', { name: /생산라인 이름/ }), '!');

    expect(onChange).toHaveBeenCalledWith({ groupName: '프레스 구역!' });
  });

  it('사용 여부는 값으로도 폼 컨트롤로도 보이지 않는다', () => {
    renderPane({ mode: 'edit', isActive: true });

    expect(screen.queryByText(messages.common.usage.active)).toBeNull();
    expect(screen.queryByRole('switch', { name: t.fields.isActive })).toBeNull();
  });

  it('사용 중지 버튼은 사용 중인 그룹의 수정에서만 선다', () => {
    renderPane({ mode: 'edit', isActive: true });

    expect(screen.getByRole('button', { name: messages.common.deactivate })).toBeInTheDocument();
  });

  it('이미 중지된 그룹에는 사용 중지 버튼을 두지 않는다', () => {
    renderPane({ mode: 'edit', isActive: false });

    expect(screen.queryByRole('button', { name: messages.common.deactivate })).toBeNull();
  });

  it('등록 폼에는 사용 중지 버튼을 두지 않는다', () => {
    renderPane({ mode: 'create', isActive: true });

    expect(screen.queryByRole('button', { name: messages.common.deactivate })).toBeNull();
  });

  it('사용 중지를 누르면 그 뜻을 화면에 알린다', async () => {
    const user = userEvent.setup();
    const { onDeactivate } = renderPane({ mode: 'edit', isActive: true });

    await user.click(screen.getByRole('button', { name: messages.common.deactivate }));

    expect(onDeactivate).toHaveBeenCalledTimes(1);
  });

  it('고친 것이 있으면 사용 중지를 잠그고 사유를 컨트롤 설명으로 잇는다', () => {
    renderPane({ mode: 'edit', isActive: true, isDirty: true });

    const button = screen.getByRole('button', { name: messages.common.deactivate });
    expect(button).toBeDisabled();

    const describedBy = button.getAttribute('aria-describedby');
    expect(describedBy).not.toBeNull();
    expect(document.getElementById(describedBy ?? '')).toHaveTextContent(
      t.actionReasons.deactivateNeedsCleanForm,
    );
  });

  it('고친 것이 없으면 사용 중지가 열려 있고 사유를 내지 않는다', () => {
    renderPane({ mode: 'edit', isActive: true, isDirty: false });

    expect(screen.getByRole('button', { name: messages.common.deactivate })).toBeEnabled();
    expect(screen.queryByText(t.actionReasons.deactivateNeedsCleanForm)).toBeNull();
  });

  it('생산품 입고 위치를 표시하고 기본 WIP 위치를 표시하지 않는다', () => {
    renderPane();
    expect(screen.getByRole('combobox', { name: t.fields.defaultFgLocation })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: '기본 WIP 위치' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: t.fields.defaultScrapLocation }),
    ).not.toBeInTheDocument();
  });

  it('담당 부서를 그룹유형 다음에 선택칸으로 두고 도움말을 ⓘ 로 붙인다', () => {
    renderPane();

    const department = screen.getByRole('combobox', { name: t.fields.department });
    expect(department).not.toHaveAttribute('aria-required');
    expect(screen.getByRole('button', { name: t.form.departmentHelp })).toBeInTheDocument();
    expect(screen.queryByText(t.form.departmentHelp)).toBeNull();
    const order = screen.getAllByRole('combobox');
    expect(order.indexOf(department)).toBe(
      order.indexOf(screen.getByRole('combobox', { name: t.fields.groupType })) + 1,
    );
  });

  it('담당 부서를 고르면 그 칸만 바꾸고, 지정 없음을 고르면 비운다', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPane({ values: { ...values, departmentId: '7' } });

    await user.click(screen.getByRole('combobox', { name: t.fields.department }));
    await user.click(screen.getByRole('option', { name: t.form.departmentNone }));

    expect(onChange).toHaveBeenCalledWith({ departmentId: '' });
  });
});
