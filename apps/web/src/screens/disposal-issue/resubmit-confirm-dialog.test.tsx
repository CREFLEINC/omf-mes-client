import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  ResubmitConfirmDialog,
  type ResubmitConfirmDialogProps,
  type ResubmitSummary,
} from './resubmit-confirm-dialog';

const t = messages.disposalIssue;

const SUMMARY: ResubmitSummary = {
  goodsIssueNo: 'GI-2026-950002',
  lineCount: 2,
  totalQtyText: '45 SAMPLE-UOM-EA',
  reason: '불량 판정분 폐기\n둘째 줄',
  reasonFirstLine: '불량 판정분 폐기',
};

const renderDialog = (overrides: Partial<ResubmitConfirmDialogProps> = {}) =>
  render(
    <ResubmitConfirmDialog
      summary={SUMMARY}
      onConfirm={vi.fn()}
      onClose={vi.fn()}
      {...overrides}
    />,
  );

describe('ResubmitConfirmDialog', () => {
  it('상신을 누르면 알리고, 계속 작성을 누르면 닫는다', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();

    renderDialog({ onConfirm, onClose });
    await user.click(screen.getByRole('button', { name: t.actions.confirmSubmit }));

    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: t.actions.keepEditing }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
