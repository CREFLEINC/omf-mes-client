import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { defectCodeAdapter } from './adapters';
import { CodeFormPane, type CodeFormPaneProps } from './code-form-pane';

const PARENT_OPTIONS = [
  { value: '1001', label: 'DF-10 · 외관' },
  { value: '1004', label: 'DF-20 · 치수' },
];

const renderPane = (overrides: Partial<CodeFormPaneProps> = {}) => {
  const props: CodeFormPaneProps = {
    adapter: defectCodeAdapter,
    mode: 'create',
    title: '불량코드 대분류 추가',
    values: { code: '', name: '', nameKo: '', nameVi: '', parentId: '' },
    onChange: vi.fn(),
    fieldErrors: {},
    banner: null,
    codeLockReason: null,
    parentOptions: PARENT_OPTIONS,
    parentLockReason: null,
    isDirty: false,
    isSaving: false,
    onSave: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };

  render(<CodeFormPane {...props} />);

  return { props, user: userEvent.setup() };
};

describe('CodeFormPane — 입력칸', () => {
  it('코드·명칭·상위 대분류를 입력할 수 있다', async () => {
    const { props, user } = renderPane();

    await user.type(screen.getByLabelText('불량코드'), 'D');
    await user.type(screen.getByLabelText('불량명'), '가');

    expect(props.onChange).toHaveBeenCalledWith({ code: 'D' });
    expect(props.onChange).toHaveBeenCalledWith({ name: '가' });
    expect(screen.getByRole('combobox', { name: '상위 대분류' })).toBeInTheDocument();
  });

  it('상위 선택지 맨 앞에 대분류로 두는 선택지가 있다', async () => {
    const { props, user } = renderPane({
      values: { code: 'A', name: '가', nameKo: '', nameVi: '', parentId: '1001' },
    });

    await user.click(screen.getByRole('combobox', { name: '상위 대분류' }));
    await user.click(screen.getByRole('option', { name: '없음 (대분류)' }));

    expect(props.onChange).toHaveBeenCalledWith({ parentId: '' });
  });

  it('상위를 고르면 그 값이 올라간다', async () => {
    const { props, user } = renderPane();

    await user.click(screen.getByRole('combobox', { name: '상위 대분류' }));
    await user.click(screen.getByRole('option', { name: 'DF-20 · 치수' }));

    expect(props.onChange).toHaveBeenCalledWith({ parentId: '1004' });
  });
});

describe('CodeFormPane — 저장·취소', () => {
  it('고친 것이 있으면 저장할 수 있다', async () => {
    const { props, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(props.onSave).toHaveBeenCalled();
  });

  it('취소하면 고친 값을 버리고 창을 닫는다', async () => {
    const { props, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(props.onCancel).toHaveBeenCalled();
  });
});
