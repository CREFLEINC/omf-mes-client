import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DiscardConfirmDialog } from './discard-confirm-dialog';

const t = messages.approvalRoute;

describe('DiscardConfirmDialog', () => {
  it('무엇을 잃는지 묻는다', () => {
    render(<DiscardConfirmDialog onConfirm={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByRole('dialog', { name: t.dialog.discardTitle })).toBeInTheDocument();
    expect(screen.getByText(t.dialog.discardBody)).toBeInTheDocument();
  });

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

  it('두 버튼이 각각 무엇을 하는지 이름으로 밝힌다', () => {
    render(<DiscardConfirmDialog onConfirm={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByRole('button', { name: t.actions.discardDraft })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.keepEditing })).toBeInTheDocument();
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

  it('선택칸이 없다', () => {
    render(<DiscardConfirmDialog onConfirm={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByText(t.dialog.discardBody)).toBeInTheDocument();
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
  });
});
