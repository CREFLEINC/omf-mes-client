import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CodeValueFormPane } from './code-value-form-pane';
import type { CodeValueFormValues } from './code-value-types';

const values: CodeValueFormValues = {
  code: 'SYN-CV-01',
  codeName: '합성 코드값 A',
  displayOrder: '10',
  effectiveFrom: '2026-07-01',
  effectiveTo: '2026-12-31',
};

const renderPane = (overrides: Partial<Parameters<typeof CodeValueFormPane>[0]> = {}) => {
  const onChange = vi.fn<(patch: Partial<CodeValueFormValues>) => void>();
  const onSave = vi.fn<() => void>();
  const onCancel = vi.fn<() => void>();

  render(
    <CodeValueFormPane
      mode="edit"
      values={values}
      onChange={onChange}
      fieldErrors={{}}
      banner={null}
      codeLockReason={null}
      isDirty={false}
      isSaving={false}
      onSave={onSave}
      onCancel={onCancel}
      {...overrides}
    />,
  );

  return { onChange, onSave, onCancel, user: userEvent.setup() };
};

describe('CodeValueFormPane — 필드', () => {
  it('값을 고치면 그 항목만 알린다', async () => {
    const { onChange, user } = renderPane();

    await user.type(screen.getByLabelText('코드명'), 'X');

    expect(onChange).toHaveBeenCalledWith({ codeName: '합성 코드값 AX' });
  });
});

describe('CodeValueFormPane — 액션', () => {
  it('고친 것이 없으면 저장이 막히고, 취소는 읽기 전용으로 돌아가는 길이라 눌린다', async () => {
    const { onCancel, user } = renderPane();

    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('고친 것이 있으면 저장할 수 있다', async () => {
    const { onSave, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
