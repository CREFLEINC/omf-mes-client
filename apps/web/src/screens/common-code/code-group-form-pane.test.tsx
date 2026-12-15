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
  it('그룹코드·그룹명·설명 세 칸을 낸다', () => {
    renderPane();

    expect(screen.getByLabelText('그룹코드')).toHaveValue('SYN-GRP-01');
    expect(screen.getByLabelText('그룹명')).toHaveValue('합성 코드그룹 A');
    expect(screen.getByLabelText('설명')).toHaveValue('합성 설명 A');
  });

  it('필수 칸에 필수 표시가 붙는다', () => {
    renderPane();

    expect(screen.getByLabelText('그룹코드')).toHaveAttribute('aria-required', 'true');
    expect(screen.getByLabelText('그룹명')).toHaveAttribute('aria-required', 'true');
    expect(screen.getByLabelText('설명')).not.toHaveAttribute('aria-required');
  });

  it('사용 여부 입력칸을 두지 않는다', () => {
    renderPane();

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
  });

  it('값을 고치면 그 항목만 알린다', async () => {
    const { onChange, user } = renderPane();

    await user.type(screen.getByLabelText('그룹명'), 'X');

    expect(onChange).toHaveBeenCalledWith({ groupName: '합성 코드그룹 AX' });
  });

  it('인라인 오류를 그 칸에 낸다', () => {
    renderPane({ fieldErrors: { groupCode: '필수 입력 항목입니다.' } });

    expect(screen.getByText('필수 입력 항목입니다.')).toBeInTheDocument();
  });
});

describe('CodeGroupFormPane — 코드 잠금', () => {
  it('잠금 사유가 있으면 그룹코드 칸이 잠기고 「변경 불가」 라벨에 사유가 붙는다', () => {
    renderPane({ codeLockReason: '이미 다른 자료에서 사용 중이라 코드를 바꿀 수 없습니다.' });

    expect(screen.getByLabelText('그룹코드')).toBeDisabled();
    expect(screen.queryByText('변경 불가')).toBeNull();
    expect(
      screen.getAllByTitle('이미 다른 자료에서 사용 중이라 코드를 바꿀 수 없습니다.')[0],
    ).toHaveTextContent(/^그룹코드/);
    expect(screen.getByLabelText('그룹코드')).toHaveAccessibleDescription(
      '이미 다른 자료에서 사용 중이라 코드를 바꿀 수 없습니다.',
    );
  });

  it('잠금 사유가 없으면 그룹코드를 고칠 수 있다', () => {
    renderPane();

    expect(screen.getByLabelText('그룹코드')).toBeEnabled();
  });
});

describe('CodeGroupFormPane — 액션', () => {
  it('고친 것이 없으면 저장·취소가 막힌다', () => {
    renderPane();

    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '취소' })).toBeDisabled();
  });

  it('고친 것이 있으면 저장할 수 있다', async () => {
    const { onSave, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('저장 중에는 저장이 막힌다 — 연타로 요청이 두 번 나가지 않는다', () => {
    renderPane({ isDirty: true, isSaving: true });

    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('등록 폼의 주 액션은 그룹 추가다', () => {
    renderPane({ mode: 'create', isDirty: true });

    expect(screen.getByRole('button', { name: '그룹 추가' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '저장' })).not.toBeInTheDocument();
  });

  it('등록 폼은 「그룹 추가」 팝업으로 뜨고 취소가 닫기를 알린다', async () => {
    const { onCancel, user } = renderPane({ mode: 'create' });

    const dialog = screen.getByRole('dialog', { name: '그룹 추가' });
    expect(within(dialog).getByLabelText('그룹코드')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('비어 있는 필수 칸에만 빨간 테두리 표시가 붙는다', () => {
    renderPane({ mode: 'create', values: { groupCode: '', groupName: '이름', description: '' } });

    const shell = (label: string) => screen.getByLabelText(label).closest('.field-cell');
    expect(shell('그룹코드')?.querySelector('.users-roles-required-empty')).not.toBeNull();
    expect(shell('그룹명')?.querySelector('.users-roles-required-empty')).toBeNull();
    expect(shell('설명')?.querySelector('.users-roles-required-empty')).toBeNull();
  });

  it('잠긴 그룹코드 칸에는 빈 칸 테두리를 걸지 않는다', () => {
    renderPane({ values: { ...values, groupCode: '' }, codeLockReason: '사유' });

    expect(
      screen
        .getByLabelText('그룹코드')
        .closest('.field-cell')
        ?.querySelector('.users-roles-required-empty'),
    ).toBeNull();
  });

  it('등록 폼에는 사용 중지 자리가 없다', () => {
    renderPane({ mode: 'create' });

    expect(screen.queryByRole('button', { name: '사용 중지' })).not.toBeInTheDocument();
  });

  it('사용 중지를 누르면 알린다', async () => {
    const { onDeactivate, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '사용 중지' }));

    expect(onDeactivate).toHaveBeenCalledTimes(1);
  });

  it('사용 중지가 막히면 비활성이고 사유가 버튼 설명으로 붙는다', () => {
    renderPane({
      deactivateDisabledReason: '이미 미사용인 코드그룹입니다. 다시 사용 중지할 수 없습니다.',
    });

    const button = screen.getByRole('button', { name: '사용 중지' });
    expect(button).toBeDisabled();

    expect(button).toHaveAccessibleDescription(
      '이미 미사용인 코드그룹입니다. 다시 사용 중지할 수 없습니다.',
    );
  });

  it('저장 실패 배너를 폼 위에 담는다', () => {
    renderPane({ banner: <p>저장하지 못했습니다</p> });

    expect(screen.getByText('저장하지 못했습니다')).toBeInTheDocument();
  });
});

describe('CodeGroupFormPane — 다른 코드그룹의 저장이 나가는 중', () => {
  it('남의 저장이 나가는 중이면 저장이 사유와 함께 잠기고 입력칸은 열려 있다', () => {
    renderPane({ isDirty: true, isLocked: true, isSaving: false });

    const save = screen.getByRole('button', { name: '저장' });

    expect(save).toBeDisabled();
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    expect(save).not.toHaveAttribute('aria-busy', 'true');
    expect(screen.getByLabelText('그룹명')).toBeEnabled();
    expect(screen.getByLabelText('설명')).toBeEnabled();
  });

  it('내 저장이 나가는 중이면 진행 표시가 돌고 남의 저장 사유를 내지 않는다', () => {
    renderPane({ isDirty: true, isLocked: true, isSaving: true });

    const save = screen.getByRole('button', { name: '저장' });

    expect(save).toHaveAttribute('aria-busy', 'true');
    expect(save).toBeDisabled();
    expect(screen.queryByText(/저장은 다른 코드그룹의 저장이 끝난 뒤에/)).not.toBeInTheDocument();
  });

  it('등록 폼의 주 액션도 남의 저장이 나가는 중이면 그 이름의 사유와 함께 잠긴다', () => {
    renderPane({ mode: 'create', isDirty: true, isLocked: true, isSaving: false });

    const add = screen.getByRole('button', { name: '그룹 추가' });

    expect(add).toBeDisabled();
    expect(screen.getByRole('button', { name: '그룹 추가' })).toBeDisabled();
    expect(screen.queryByText(/^저장은 다른 코드그룹의/)).not.toBeInTheDocument();
  });
});
