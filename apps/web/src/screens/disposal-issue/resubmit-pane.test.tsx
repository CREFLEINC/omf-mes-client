import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ResubmitPane, type ResubmitPaneProps } from './resubmit-pane';

const t = messages.disposalIssue;

const renderPane = (overrides: Partial<ResubmitPaneProps> = {}) =>
  render(
    <ResubmitPane
      submission="notSubmitted"
      isApproved={false}
      isRejected={false}
      reason=""
      blockReason={null}
      isLocked={false}
      onChangeReason={vi.fn()}
      onOpenConfirm={vi.fn()}
      {...overrides}
    />,
  );

describe('ResubmitPane — 미상신 전표', () => {
  it('막히지 않았으면 버튼을 눌러 확인 창을 연다', async () => {
    const onOpenConfirm = vi.fn();
    const user = userEvent.setup();

    renderPane({ reason: '사유', onOpenConfirm });
    await user.click(screen.getByRole('button', { name: t.actions.resubmit }));

    expect(onOpenConfirm).toHaveBeenCalledTimes(1);
  });
});
