import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ExecuteCancelPane, type ExecuteCancelPaneProps } from './execute-cancel-pane';

const t = messages.documentProgress;

const renderPane = (overrides: Partial<ExecuteCancelPaneProps> = {}) => {
  const props: ExecuteCancelPaneProps = {
    hasCancelRequest: true,
    isApproved: true,
    lock: { kind: 'ready' },
    isSaving: false,
    isLocked: false,
    banner: null,
    result: null,
    onOpenConfirm: vi.fn(),
    statusName: (code) => code,
    ...overrides,
  };

  return { ...render(<ExecuteCancelPane {...props} />), props };
};

const executeButton = (): HTMLElement =>
  screen.getByRole('button', { name: t.executeCancel.label });

describe('ExecuteCancelPane — 잠금 토큰이 버튼을 연다', () => {
  it('토큰이 오면 열린다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane();

    expect(executeButton()).toBeEnabled();
    await user.click(executeButton());

    expect(props.onOpenConfirm).toHaveBeenCalledTimes(1);
  });
});
