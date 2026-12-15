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
  it('네 칸을 낸다 — 사용 여부 입력칸을 두지 않는다', () => {
    renderPane();

    expect(screen.getByLabelText('부서코드')).toBeInTheDocument();
    expect(screen.getByLabelText('부서명')).toBeInTheDocument();
    expect(screen.getByLabelText('상위 부서')).toBeInTheDocument();
    expect(screen.getByLabelText('사업부')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('값을 고치면 그 칸만 알린다', async () => {
    const { onChange, user } = renderPane();

    await user.type(screen.getByLabelText('부서명'), 'X');

    expect(onChange).toHaveBeenCalledWith({ departmentName: '합성 부서 AX' });
  });

  it('인라인 오류가 그 칸에 붙는다', () => {
    renderPane({ fieldErrors: { departmentCode: '필수 입력 항목입니다.' } });

    expect(screen.getByText('필수 입력 항목입니다.')).toBeInTheDocument();
  });
});

describe('DepartmentFormPane — 코드 잠금', () => {
  it('잠금 사유가 있으면 부서코드 칸이 잠기고 「변경 불가」 라벨에 사유가 붙는다', () => {
    renderPane({ codeLockReason: '이 코드는 다른 자료가 참조 중이라 고칠 수 없습니다.' });

    expect(screen.getByLabelText('부서코드')).toBeDisabled();
    expect(screen.queryByText('변경 불가')).toBeNull();
    expect(
      screen.getAllByTitle('이 코드는 다른 자료가 참조 중이라 고칠 수 없습니다.')[0],
    ).toHaveTextContent(/^부서코드/);
    expect(screen.getByLabelText('부서코드')).toHaveAccessibleDescription(
      '이 코드는 다른 자료가 참조 중이라 고칠 수 없습니다.',
    );
  });

  it('코드가 잠겨도 부서명과 상위 부서는 편집할 수 있다', () => {
    renderPane({ codeLockReason: '고칠 수 없습니다.' });

    expect(screen.getByLabelText('부서명')).toBeEnabled();
    expect(screen.getByLabelText('상위 부서')).toBeEnabled();
  });
});

describe('DepartmentFormPane — 상위 부서', () => {
  it('상위로 고를 부서가 없으면 선택칸이 비활성이고 사유가 붙는다', () => {
    renderPane({
      parentOptions: [],
      parentDisabledReason: '상위 부서는 고를 수 있는 다른 부서가 없어 지정할 수 없습니다.',
    });

    expect(screen.getByLabelText('상위 부서')).toBeDisabled();
    expect(
      screen.getByText('상위 부서는 고를 수 있는 다른 부서가 없어 지정할 수 없습니다.'),
    ).toBeInTheDocument();
  });

  it('등록 팝업에서는 비활성 사유 문장을 내지 않는다(#360)', () => {
    renderPane({
      mode: 'create',
      parentOptions: [],
      parentDisabledReason: '상위 부서는 고를 수 있는 다른 부서가 없어 지정할 수 없습니다.',
    });

    expect(screen.getByLabelText('상위 부서')).toBeDisabled();
    expect(
      screen.queryByText('상위 부서는 고를 수 있는 다른 부서가 없어 지정할 수 없습니다.'),
    ).toBeNull();
  });

  it('상위 부서를 비우는 선택지가 있다', async () => {
    const { user } = renderPane();

    await user.click(screen.getByLabelText('상위 부서'));

    expect(screen.getByRole('option', { name: '없음 (최상위 부서)' })).toBeInTheDocument();
  });
});

describe('DepartmentFormPane — 액션', () => {
  it('등록 폼에는 사용 중지 자리를 두지 않는다', () => {
    renderPane({ mode: 'create' });

    expect(screen.queryByRole('button', { name: '사용 중지' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '부서 추가' })).toBeInTheDocument();
  });

  it('수정 폼의 사용 중지를 누르면 알린다', async () => {
    const { onDeactivate, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '사용 중지' }));

    expect(onDeactivate).toHaveBeenCalledTimes(1);
  });

  it('사용 중지 사유가 있으면 비활성이고 사유가 붙는다', () => {
    renderPane({
      deactivateDisabledReason: '이미 미사용인 부서입니다. 다시 사용 중지할 수 없습니다.',
    });

    const button = screen.getByRole('button', { name: '사용 중지' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(
      '이미 미사용인 부서입니다. 다시 사용 중지할 수 없습니다.',
    );
  });

  it('고친 것이 없으면 저장을 누를 수 없다', () => {
    renderPane({ isDirty: false });

    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('등록의 취소는 고친 것이 없어도 눌린다', () => {
    renderPane({ mode: 'create', isDirty: false });

    expect(screen.getByRole('button', { name: '취소' })).toBeEnabled();
  });

  it('수정의 취소는 고친 것이 있을 때만 눌린다', () => {
    renderPane({ isDirty: false });

    expect(screen.getByRole('button', { name: '취소' })).toBeDisabled();
  });

  it('저장 중에는 저장을 다시 누를 수 없다', () => {
    renderPane({ isSaving: true });

    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
  });
});

describe('DepartmentFormPane — 다른 부서의 저장이 나가는 중', () => {
  it('남의 저장이 나가는 중이면 저장이 사유와 함께 잠기고 입력칸은 열려 있다', () => {
    renderPane({ isDirty: true, isLocked: true, isSaving: false });

    const save = screen.getByRole('button', { name: '저장' });

    expect(save).toBeDisabled();
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    expect(save).not.toHaveAttribute('aria-busy', 'true');
    expect(screen.getByLabelText('부서명')).toBeEnabled();
    expect(screen.getByLabelText('상위 부서')).toBeEnabled();
  });

  it('내 저장이 나가는 중이면 진행 표시가 돌고 남의 저장 사유를 내지 않는다', () => {
    renderPane({ isDirty: true, isLocked: true, isSaving: true });

    const save = screen.getByRole('button', { name: '저장' });

    expect(save).toHaveAttribute('aria-busy', 'true');
    expect(save).toBeDisabled();
    expect(screen.queryByText(/저장은 다른 부서의 저장이 끝난 뒤에/)).not.toBeInTheDocument();
  });

  it('등록 폼의 주 액션도 남의 저장이 나가는 중이면 그 이름의 사유와 함께 잠긴다', () => {
    renderPane({ mode: 'create', isDirty: true, isLocked: true, isSaving: false });

    const add = screen.getByRole('button', { name: '부서 추가' });

    expect(add).toBeDisabled();
    expect(screen.getByRole('button', { name: '부서 추가' })).toBeDisabled();
    expect(screen.queryByText(/^저장은 다른 부서의/)).not.toBeInTheDocument();
  });
});
