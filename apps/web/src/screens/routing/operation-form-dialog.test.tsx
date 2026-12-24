import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createOperationDraft } from './operation-order';
import { OperationFormDialog, type OperationFormDialogProps } from './operation-form-dialog';

const PROCESS_OPTIONS = [
  { value: '9001', label: '사출' },
  { value: '9002', label: '조립' },
];

const renderDialog = (overrides: Partial<OperationFormDialogProps> = {}) => {
  const props: OperationFormDialogProps = {
    open: true,
    mode: 'create',
    values: { ...createOperationDraft(), processId: '9001', operationName: '1차 사출' },
    onChange: vi.fn(),
    fieldErrors: {},
    processOptions: PROCESS_OPTIONS,
    isSubmitting: false,
    onClose: vi.fn(),
    onSubmit: vi.fn(),
    ...overrides,
  };

  render(<OperationFormDialog {...props} />);

  return { props, user: userEvent.setup() };
};

describe('OperationFormDialog', () => {
  it('확인칸을 누르면 그 항목만 바꾼 패치를 올린다', async () => {
    const { props, user } = renderDialog();

    await user.click(screen.getByRole('checkbox', { name: '금형 필수' }));

    expect(props.onChange).toHaveBeenCalledWith({ moldRequired: true });
  });

  it('외주 공정 확인칸을 누르면 그 값을 올린다', async () => {
    const { props, user } = renderDialog();

    const outsourced = screen.getByRole('checkbox', { name: '외주 공정' });
    expect(outsourced).toBeEnabled();
    await user.click(outsourced);
    expect(props.onChange).toHaveBeenCalledWith({ isOutsourced: true });
  });

  it('확인을 누르면 제출을 올리고 취소는 닫기를 올린다', async () => {
    const { props, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: '확인' }));
    expect(props.onSubmit).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});
