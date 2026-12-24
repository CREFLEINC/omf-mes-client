import { ToastProvider } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  DeactivateConfirmDialog,
  type DeactivateConfirmDialogProps,
} from './deactivate-confirm-dialog';

const t = messages.equipmentMaster.deactivate;

const renderDialog = (overrides: Partial<DeactivateConfirmDialogProps> = {}) => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();

  render(
    <ToastProvider>
      <DeactivateConfirmDialog
        title={t.title}
        target={{ caption: t.caption, name: '프레스 구역', meta: 'GRP-A' }}
        question={t.question}
        confirmLabel={t.confirm}
        impactNote={t.membersNone}
        reversibilityNote={t.notReversibleHere}
        isSaving={false}
        banner={null}
        onConfirm={onConfirm}
        onClose={onClose}
        {...overrides}
      />
    </ToastProvider>,
  );

  return { onConfirm, onClose };
};

describe('DeactivateConfirmDialog', () => {
  it('스크림을 눌러도 닫히지 않는다', () => {
    const { onClose } = renderDialog();

    fireEvent.click(screen.getByRole('dialog'));

    expect(onClose).not.toHaveBeenCalled();
  });

  it('사용 중지를 누르면 파기가 아니라 실행을 부른다', async () => {
    const user = userEvent.setup();
    const { onConfirm, onClose } = renderDialog();

    await user.click(screen.getByRole('button', { name: t.confirm }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});
