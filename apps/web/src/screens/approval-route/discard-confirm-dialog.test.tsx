import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DiscardConfirmDialog } from './discard-confirm-dialog';

const t = messages.approvalRoute;

describe('DiscardConfirmDialog', () => {
  it('다른 화면과 같은 문구이고 닫기(X) 단추가 없다', () => {
    render(<DiscardConfirmDialog onConfirm={vi.fn()} onClose={vi.fn()} />);

    expect(t.dialog.discardTitle).toBe(messages.usersRoles.discard.title);
    expect(t.dialog.discardBody).toBe(messages.usersRoles.discard.body);
    expect(t.actions.keepEditing).toBe(messages.usersRoles.discard.keep);
    expect(t.actions.discardDraft).toBe(messages.usersRoles.discard.confirm);
    expect(screen.queryByRole('button', { name: '닫기' })).toBeNull();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      t.actions.keepEditing,
      t.actions.discardDraft,
    ]);
  });

  it('파기를 누르면 확인이 올라간다', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(<DiscardConfirmDialog onConfirm={onConfirm} onClose={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: t.actions.discardDraft }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('계속 편집을 누르면 닫기만 한다', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(<DiscardConfirmDialog onConfirm={onConfirm} onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: t.actions.keepEditing }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('스크림을 누르면 닫힌다', () => {
    const onClose = vi.fn();

    render(<DiscardConfirmDialog onConfirm={vi.fn()} onClose={onClose} />);
    fireEvent.click(screen.getByRole('dialog'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
