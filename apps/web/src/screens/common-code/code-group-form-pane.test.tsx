import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CodeGroupFormPane } from './code-group-form-pane';
import type { CodeGroupFormValues } from './types';

const values: CodeGroupFormValues = {
  groupCode: 'SYN-GRP-01',
  groupName: '합성 코드그룹 A',
  description: '합성 설명 A',
};

const renderPane = (overrides: Partial<Parameters<typeof CodeGroupFormPane>[0]> = {}) => {
  const onChange = vi.fn<(patch: Partial<CodeGroupFormValues>) => void>();
  const onSave = vi.fn<() => void>();
  const onCancel = vi.fn<() => void>();
  const onDeactivate = vi.fn<() => void>();

  render(
    <CodeGroupFormPane
      mode="edit"
      values={values}
      onChange={onChange}
      fieldErrors={{}}
      banner={null}
      codeLockReason={null}
      deactivateDisabledReason={null}
      isDirty={false}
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

describe('CodeGroupFormPane — 필드', () => {
  it('값을 고치면 그 항목만 알린다', async () => {
    const { onChange, user } = renderPane();

    await user.type(screen.getByLabelText('그룹명'), 'X');

    expect(onChange).toHaveBeenCalledWith({ groupName: '합성 코드그룹 AX' });
  });
});

describe('CodeGroupFormPane — 액션', () => {
  it('고친 것이 있으면 저장할 수 있다', async () => {
    const { onSave, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('등록 폼은 「그룹 추가」 팝업으로 뜨고 취소가 닫기를 알린다', async () => {
    const { onCancel, user } = renderPane({ mode: 'create' });

    const dialog = screen.getByRole('dialog', { name: '그룹 추가' });
    expect(within(dialog).getByLabelText('그룹코드')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('사용 중지를 누르면 알린다', async () => {
    const { onDeactivate, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '사용 중지' }));

    expect(onDeactivate).toHaveBeenCalledTimes(1);
  });
});
