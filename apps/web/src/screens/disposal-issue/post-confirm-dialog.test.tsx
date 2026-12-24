import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PostConfirmDialog, type PostSummary } from './post-confirm-dialog';

const t = messages.disposalIssue;

const SUMMARY: PostSummary = {
  goodsIssueNo: 'GI-2026-950001',
  lineCount: 2,
  totalQtyText: '45 SAMPLE-UOM-EA',
  reason: { kind: 'known', firstLine: '불량 판정분 폐기 — 합성 사유 첫 줄' },
  isJudgePending: false,
  hasPostedLine: false,
};

const renderDialog = (overrides: Partial<PostSummary> = {}) => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();

  render(
    <PostConfirmDialog
      summary={{ ...SUMMARY, ...overrides }}
      onConfirm={onConfirm}
      onClose={onClose}
    />,
  );

  return { onConfirm, onClose, user: userEvent.setup() };
};

describe('PostConfirmDialog — 스치는 클릭으로 닫히지 않는다', () => {
  it('바닥 버튼 둘로만 나간다', async () => {
    const { onConfirm, onClose, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: t.actions.keepReviewing }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: t.actions.confirmPost }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
