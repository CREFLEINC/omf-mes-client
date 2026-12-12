import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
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

describe('PostConfirmDialog — 무엇을 처리하는가', () => {
  it('전표 번호·줄 수·합계 수량·사유 첫 줄과 두 사실을 보인다', () => {
    renderDialog();

    expect(screen.getByText('GI-2026-950001')).toBeVisible();
    expect(screen.getByText(t.dialog.lineCount(2))).toBeVisible();
    expect(screen.getByText('45 SAMPLE-UOM-EA')).toBeVisible();
    expect(screen.getByText('불량 판정분 폐기 — 합성 사유 첫 줄')).toBeVisible();
    expect(screen.getByText(t.dialog.postDeducts)).toBeVisible();
    expect(screen.getByText(t.dialog.postNoUndo)).toBeVisible();
  });

  it('합계를 낼 수 없으면 그 사실이 보인다', () => {
    renderDialog({ totalQtyText: t.dialog.mixedUom });

    expect(screen.getByText(t.dialog.mixedUom)).toBeVisible();
  });

  it('업무 번호는 보이고 내부 번호는 없다', () => {
    renderDialog();

    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByText('GI-2026-950001')).toBeVisible();
    expect(dialog.textContent ?? '').not.toContain('9501');
  });
});

describe('PostConfirmDialog — 화면이 확인하지 못한 것', () => {
  it('승인 판정을 못 했어도 그 사정을 적지 않는다', () => {
    renderDialog({ isJudgePending: true });

    expect(screen.queryByText(/판정하지 못/)).not.toBeInTheDocument();
  });

  it('결재 진행을 못 읽었으면 그 사실이 보이고 사유 첫 줄이 없다', () => {
    renderDialog({ reason: { kind: 'unread' } });

    expect(screen.getByText(t.dialog.postProgressUnread)).toBeVisible();
    expect(screen.queryByText(t.dialog.postReasonFirstLine)).not.toBeInTheDocument();
  });

  it('결재 진행을 읽었으면 그 문장이 없고 사유 첫 줄이 선다', () => {
    renderDialog();

    expect(screen.queryByText(t.dialog.postProgressUnread)).not.toBeInTheDocument();
    expect(screen.getByText(t.dialog.postReasonFirstLine)).toBeVisible();
  });

  it('이미 전기된 줄이 있으면 그 사실이 보인다', () => {
    renderDialog({ hasPostedLine: true });

    expect(screen.getByText(t.dialog.postAlreadyPosted)).toBeVisible();
  });

  it('전기된 줄이 없으면 그 문장이 없다', () => {
    renderDialog({ hasPostedLine: false });

    expect(screen.queryByText(t.dialog.postAlreadyPosted)).not.toBeInTheDocument();
  });
});

describe('PostConfirmDialog — 스치는 클릭으로 닫히지 않는다', () => {
  it('닫기 손잡이가 없다', () => {
    renderDialog();

    expect(screen.queryByRole('button', { name: '닫기' })).not.toBeInTheDocument();
  });

  it('바닥 버튼 둘로만 나간다', async () => {
    const { onConfirm, onClose, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: t.actions.keepReviewing }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: t.actions.confirmPost }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('창 안에 선택칸이 없다', () => {
    renderDialog();

    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
  });
});
